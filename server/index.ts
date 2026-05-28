import "./env";
import cors from "cors";
import express from "express";
import http from "http";
import { Job, QueueEvents } from "bullmq";
import { Server } from "socket.io";
import { buildStructuredPrompt, generateQuestionPaper } from "../lib/generator";
import mongoose from "mongoose";
import { PDFParse } from "pdf-parse";
import type { AssignmentForm, AssignmentRecord, QuestionPaper, UploadedFilePayload } from "../types/assessment";
import { connectMongo, AssignmentModel } from "./db";
import { renderQuestionPaperPdfBase64 } from "./pdf";
import { createGenerationQueue, createRedisConnection } from "./queue";
import type { GenerationJob, GenerationResult } from "./types";

type AssignmentSubmission = AssignmentForm & {
  uploadedFile?: UploadedFilePayload;
};

type AssignmentJobStatus = "queued" | "processing" | "completed" | "failed" | "canceled";

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: process.env.CLIENT_ORIGIN || "http://localhost:3000" }
});
const queue = createGenerationQueue();
const queueEventsConnection = createRedisConnection();
const queueReadyPromise = queue ? queue.waitUntilReady().then(() => true).catch(() => false) : null;
const memoryAssignments = new Map<string, AssignmentRecord>();
let mongoReady = false;

app.use(cors({ origin: process.env.CLIENT_ORIGIN || "http://localhost:3000" }));
app.use(express.json({ limit: "25mb" }));

io.on("connection", (socket) => {
  socket.emit("job:update", { status: "idle", progress: 0 });
});

if (queue && queueEventsConnection) {
  const queueEvents = new QueueEvents("question-generation", { connection: queueEventsConnection });

  queueEvents.on("progress", ({ data, jobId }) => {
    const progress = typeof data === "number" ? data : Number(data);
    io.emit("job:update", { status: "processing", progress, jobId });
  });

  queueEvents.on("completed", async ({ jobId, returnvalue }) => {
    const job = await Job.fromId<GenerationJob, GenerationResult, "generate-paper">(queue, jobId);
    const generated = typeof returnvalue === "string" ? (JSON.parse(returnvalue) as GenerationResult) : (returnvalue as unknown as GenerationResult);
    const assignmentId = job?.data.assignmentId;

    if (assignmentId && mongoReady) {
      await AssignmentModel.findByIdAndUpdate(assignmentId, { status: "completed", result: generated.result, pdfBase64: generated.pdfBase64 });
    } else if (assignmentId) {
      const existing = memoryAssignments.get(assignmentId);
      if (existing) memoryAssignments.set(assignmentId, { ...existing, status: "completed", result: generated.result, pdfBase64: generated.pdfBase64 });
    }

    io.emit("job:update", { status: "completed", progress: 100, assignmentId, result: generated.result });
  });

  queueEvents.on("failed", async ({ jobId, failedReason }) => {
    const job = await Job.fromId<GenerationJob, QuestionPaper, "generate-paper">(queue, jobId);
    const assignmentId = job?.data.assignmentId;

    if (assignmentId && mongoReady) {
      await AssignmentModel.findByIdAndUpdate(assignmentId, { status: "failed" });
    } else if (assignmentId) {
      const existing = memoryAssignments.get(assignmentId);
      if (existing) memoryAssignments.set(assignmentId, { ...existing, status: "failed" });
    }

    io.emit("job:update", { status: "failed", progress: 100, assignmentId, error: failedReason });
  });
}

app.get("/health", async (_request, response) => {
  const redisConfigured = Boolean(process.env.REDIS_URL);
  const queueConfigured = Boolean(queue);
  let workerAlive = false;

  try {
    if (queueEventsConnection && redisConfigured) {
      // heartbeat key written by worker
      const hbKey = process.env.WORKER_HEARTBEAT_KEY || "veda:worker:heartbeat";
      const raw = await (queueEventsConnection as any).get(hbKey).catch(() => null);
      if (raw) {
        const ts = Number(raw);
        if (!Number.isNaN(ts)) {
          const maxAgeMs = Number(process.env.WORKER_HEARTBEAT_MAX_AGE_MS || "30000");
          workerAlive = Date.now() - ts < maxAgeMs;
        } else {
          // if value is non-numeric, treat presence as alive
          workerAlive = true;
        }
      }
    }
  } catch (err) {
    // ignore heartbeat read errors
  }

  response.json({ ok: true, mongo: mongoReady, redis: redisConfigured, bullmq: queueConfigured, workerAlive });
});

app.get("/api/assignments", async (_request, response) => {
  const ownerUid = getOwnerUid(_request);

  if (mongoReady) {
    const query = ownerUid ? { ownerUid } : { ownerUid: { $exists: false } };
    const records = await AssignmentModel.find(query).sort({ createdAt: -1 }).lean();
    response.json(records);
    return;
  }

  response.json(
    Array.from(memoryAssignments.values())
      .filter((record) => (ownerUid ? record.ownerUid === ownerUid : !record.ownerUid))
      .sort((left, right) => {
      const leftTime = new Date((left as { createdAt?: string | Date }).createdAt || 0).getTime();
      const rightTime = new Date((right as { createdAt?: string | Date }).createdAt || 0).getTime();
      return rightTime - leftTime;
      })
  );
});

app.post("/api/assignments", async (request, response) => {
  const ownerUid = getOwnerUid(request);
  let form: AssignmentForm;

  try {
    form = await resolveSubmission(request.body as AssignmentSubmission);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : "Unable to process uploaded file" });
    return;
  }

  const validation = validateForm(form);
  if (validation) {
    response.status(400).json({ error: validation });
    return;
  }

  const structuredPrompt = buildStructuredPrompt(form);
  const created = await saveAssignment(form, ownerUid);
  const assignmentId = String(created._id || crypto.randomUUID());

  io.emit("job:update", { status: "queued", progress: 12, assignmentId });

  void enqueueGenerationJob(assignmentId, form);

  response.status(202).json({ assignmentId, status: "queued", structuredPrompt });
});

app.post("/api/assignments/:id/regenerate", async (request, response) => {
  const ownerUid = getOwnerUid(request);
  const existing = await loadAssignment(request.params.id, ownerUid);
  if (!existing) {
    response.status(404).json({ error: "Assignment not found" });
    return;
  }

  const assignmentId = String(existing._id || request.params.id);
  const form = toAssignmentForm(existing);

  await updateAssignmentStatus(assignmentId, { status: "queued", result: undefined });
  io.emit("job:update", { status: "queued", progress: 12, assignmentId });

  void enqueueGenerationJob(assignmentId, form);

  response.status(202).json({ assignmentId, status: "queued" });
});

app.post("/api/assignments/:id/cancel", async (request, response) => {
  const ownerUid = getOwnerUid(request);
  const existing = await loadAssignment(request.params.id, ownerUid);
  if (!existing) {
    response.status(404).json({ error: "Assignment not found" });
    return;
  }

  const assignmentId = String(existing._id || request.params.id);

  if (existing.status === "completed") {
    response.status(409).json({ error: "Completed assignments cannot be canceled" });
    return;
  }

  if (!queue) {
    await updateAssignmentStatus(assignmentId, { status: "canceled", result: undefined });
    io.emit("job:update", { status: "canceled", progress: 0, assignmentId, message: "Generation canceled" });
    response.status(202).json({ assignmentId, status: "canceled" });
    return;
  }

  try {
    const jobs = await queue.getJobs(["waiting", "delayed", "paused", "active"]);
    const job = jobs.find((entry) => entry.data?.assignmentId === assignmentId);

    if (!job) {
      await updateAssignmentStatus(assignmentId, { status: "canceled", result: undefined });
      io.emit("job:update", { status: "canceled", progress: 0, assignmentId, message: "Generation canceled" });
      response.status(202).json({ assignmentId, status: "canceled" });
      return;
    }

    const jobState = await job.getState();

    if (jobState === "active") {
      response.status(409).json({ error: "Job is already being processed and cannot be canceled right now" });
      return;
    }

    await job.remove();
    await updateAssignmentStatus(assignmentId, { status: "canceled", result: undefined });
    io.emit("job:update", { status: "canceled", progress: 0, assignmentId, message: "Generation canceled" });
    response.status(202).json({ assignmentId, status: "canceled" });
  } catch (error) {
    response.status(500).json({ error: error instanceof Error ? error.message : "Unable to cancel assignment" });
  }
});

app.get("/api/assignments/:id", async (request, response) => {
  const record = await loadAssignment(request.params.id, getOwnerUid(request));

  if (!record) {
    response.status(404).json({ error: "Assignment not found" });
    return;
  }

  response.json(record);
});

app.put("/api/assignments/:id", async (request, response) => {
  const ownerUid = getOwnerUid(request);
  const existing = await loadAssignment(request.params.id, ownerUid);
  if (!existing) {
    response.status(404).json({ error: "Assignment not found" });
    return;
  }

  try {
    const form = await resolveSubmission(request.body as AssignmentSubmission);
    const validation = validateForm(form);
    if (validation) {
      response.status(400).json({ error: validation });
      return;
    }

    const patch: any = {
      title: form.title,
      subject: form.subject,
      className: form.className,
      dueDate: form.dueDate,
      fileName: form.fileName,
      fileType: form.fileType,
      fileText: form.fileText,
      instructions: form.instructions,
      questionConfigs: form.questionConfigs,
      status: "queued",
      result: undefined,
      pdfBase64: undefined,
      pdfFileId: undefined,
      updatedAt: new Date()
    };

    if (mongoReady && form.fileBase64) {
      const db = mongoose.connection.db;
      if (db) {
        const bucket = new mongoose.mongo.GridFSBucket(db, { bucketName: "uploads" });
        const uploadStream = bucket.openUploadStream(form.fileName || "upload", { contentType: form.fileType });
        uploadStream.end(Buffer.from(form.fileBase64, "base64"));
        await new Promise<void>((resolve, reject) => {
          uploadStream.on("finish", () => resolve());
          uploadStream.on("error", (err) => reject(err));
        });
        patch.fileId = uploadStream.id?.toString?.() ?? String(uploadStream.id);
      }
    }

    if (mongoReady) {
      const updated = await AssignmentModel.findByIdAndUpdate(request.params.id, patch, { new: true }).lean();
      io.emit("job:update", { status: "queued", progress: 12, assignmentId: request.params.id });
      void enqueueGenerationJob(request.params.id, form);
      response.json({ assignmentId: request.params.id, status: "queued", assignment: updated });
      return;
    }

    const existingMem = memoryAssignments.get(request.params.id);
    if (!existingMem) {
      response.status(404).json({ error: "Assignment not found" });
      return;
    }
    memoryAssignments.set(request.params.id, { ...existingMem, ...patch });
    io.emit("job:update", { status: "queued", progress: 12, assignmentId: request.params.id });
    void enqueueGenerationJob(request.params.id, form);
    response.json({ assignmentId: request.params.id, status: "queued", assignment: memoryAssignments.get(request.params.id) });
  } catch (err) {
    response.status(500).json({ error: err instanceof Error ? err.message : "Unable to update assignment" });
  }
});

app.delete("/api/assignments/:id", async (request, response) => {
  const ownerUid = getOwnerUid(request);
  const existing = await loadAssignment(request.params.id, ownerUid);
  if (!existing) {
    response.status(404).json({ error: "Assignment not found" });
    return;
  }

  try {
    if (mongoReady) {
      await AssignmentModel.findByIdAndDelete(request.params.id);
      response.status(204).end();
      return;
    }

    memoryAssignments.delete(request.params.id);
    response.status(204).end();
  } catch (err) {
    response.status(500).json({ error: err instanceof Error ? err.message : "Unable to delete assignment" });
  }
});

app.get("/api/assignments/:id/pdf", async (request, response) => {
  const record = await loadAssignment(request.params.id, getOwnerUid(request));

  if (!record) {
    response.status(404).json({ error: "Assignment not found" });
    return;
  }

  if (!record.pdfBase64) {
    response.status(409).json({ error: "PDF is not ready yet" });
    return;
  }

  const paper = record.result ?? generateQuestionPaper(toAssignmentForm(record));
  const fileName = `${slugify(record.title || paper.subject)}.pdf`;

  response.setHeader("Content-Type", "application/pdf");
  response.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);

  response.send(Buffer.from(record.pdfBase64, "base64"));
});

app.post("/api/assignments/:id/upload", async (request, response) => {
  const ownerUid = getOwnerUid(request);
  const record = await loadAssignment(request.params.id, ownerUid);

  if (!record) {
    response.status(404).json({ error: "Assignment not found" });
    return;
  }

  if (!record.pdfBase64) {
    response.status(409).json({ error: "PDF is not available for upload" });
    return;
  }

  if (!mongoReady) {
    response.status(503).json({ error: "Database not available for storing PDF" });
    return;
  }

  try {
    const db = mongoose.connection.db;
    if (!db) {
      response.status(503).json({ error: "Database not available for storing PDF" });
      return;
    }
    const bucket = new mongoose.mongo.GridFSBucket(db, { bucketName: "generated-papers" });
    const buffer = Buffer.from(record.pdfBase64, "base64");
    const uploadStream = bucket.openUploadStream((record.title || "question-paper") + ".pdf", { contentType: "application/pdf" });
    uploadStream.end(buffer);

    await new Promise<void>((resolve, reject) => {
      uploadStream.on("finish", () => resolve());
      uploadStream.on("error", (err) => reject(err));
    });

    const fileId = uploadStream.id?.toString?.() ?? String(uploadStream.id);
    await AssignmentModel.findByIdAndUpdate(request.params.id, { pdfFileId: fileId });

    response.json({ ok: true, fileId });
  } catch (err) {
    console.error("Failed to store generated PDF:", err);
    response.status(500).json({ error: err instanceof Error ? err.message : "Unable to store PDF" });
  }
});

app.get("/api/assignments/:id/file", async (request, response) => {
  const record = await loadAssignment(request.params.id, getOwnerUid(request));
  if (!record) {
    response.status(404).json({ error: "Assignment not found" });
    return;
  }

  if (!mongoReady) {
    response.status(404).json({ error: "No stored file available" });
    return;
  }

  if (!record.fileId) {
    response.status(404).json({ error: "No uploaded file recorded for this assignment" });
    return;
  }

  const db = mongoose.connection.db;
  if (!db) {
    response.status(500).json({ error: "Database not available" });
    return;
  }

  try {
    const bucket = new mongoose.mongo.GridFSBucket(db, { bucketName: "uploads" });
    const fileId = new mongoose.Types.ObjectId(record.fileId);
    const filesColl = db.collection("uploads.files");
    const fileDoc = await filesColl.findOne({ _id: fileId });
    if (!fileDoc) {
      response.status(404).json({ error: "File not found in GridFS" });
      return;
    }

    response.setHeader("Content-Type", fileDoc.contentType || "application/octet-stream");
    response.setHeader("Content-Disposition", `attachment; filename="${fileDoc.filename || "upload"}"`);

    const stream = bucket.openDownloadStream(fileId);
    stream.on("error", (err) => {
      console.error("GridFS download error:", err);
      if (!response.headersSent) response.status(500).end();
    });
    stream.pipe(response);
  } catch (err) {
    console.error(err);
    response.status(500).json({ error: "Unable to stream file" });
  }
});

function getOwnerUid(request: { header(name: string): string | undefined }) {
  return request.header("x-firebase-uid")?.trim() || undefined;
}

async function loadAssignment(id: string, ownerUid?: string): Promise<AssignmentRecord | null> {
  if (mongoReady) {
    const record = await AssignmentModel.findById(id).lean<AssignmentRecord>();
    if (!record) return null;
    return ownerUid ? (record.ownerUid === ownerUid ? record : null) : !record.ownerUid ? record : null;
  }

  const record = memoryAssignments.get(id) || null;
  if (!record) return null;
  return ownerUid ? (record.ownerUid === ownerUid ? record : null) : !record.ownerUid ? record : null;
}

async function updateAssignmentStatus(id: string, patch: Partial<{ status: AssignmentJobStatus; result?: QuestionPaper; pdfBase64?: string }>) {
  if (mongoReady) {
    await AssignmentModel.findByIdAndUpdate(id, patch);
    return;
  }

  const existing = memoryAssignments.get(id);
  if (!existing) return;
  memoryAssignments.set(id, { ...existing, ...patch });
}

function toAssignmentForm(record: AssignmentRecord): AssignmentForm {
  return {
    title: record.title,
    subject: record.subject,
    className: record.className,
    dueDate: record.dueDate,
    fileName: record.fileName,
    fileType: record.fileType,
    fileText: record.fileText,
    instructions: record.instructions,
    questionConfigs: record.questionConfigs
  };
}

async function saveAssignment(form: AssignmentForm, ownerUid?: string) {
  const record = { ...form, ownerUid, status: "queued" as const, createdAt: new Date() } as any;
  if (mongoReady) {
    // If the client included raw file bytes, persist to GridFS and store reference
    if (form.fileBase64) {
      try {
        const db = mongoose.connection.db;
        if (db) {
          const bucket = new mongoose.mongo.GridFSBucket(db, { bucketName: "uploads" });
          const uploadStream = bucket.openUploadStream(form.fileName || "upload", { contentType: form.fileType });
          uploadStream.end(Buffer.from(form.fileBase64, "base64"));
          await new Promise<void>((resolve, reject) => {
            uploadStream.on("finish", () => resolve());
            uploadStream.on("error", (err) => reject(err));
          });
          // store the file id and avoid keeping the base64 blob in the document
          record.fileId = uploadStream.id?.toString?.() ?? String(uploadStream.id);
          delete record.fileBase64;
        } else {
          console.warn("No DB instance available to write GridFS file");
        }
      } catch (err) {
        console.warn("Failed to store uploaded file to GridFS:", err instanceof Error ? err.message : err);
      }
    }

    return AssignmentModel.create(record);
  }
  const _id = crypto.randomUUID();
  const saved: AssignmentRecord = { ...record, _id };
  memoryAssignments.set(_id, saved);
  return saved;
}

async function processInMemory(assignmentId: string, form: AssignmentForm) {
  io.emit("job:update", { status: "processing", progress: 45, assignmentId });
  await new Promise((resolve) => setTimeout(resolve, 650));
  const result = generateQuestionPaper(form);
  const pdfBase64 = await renderQuestionPaperPdfBase64(result, { fileName: form.fileName, instructions: form.instructions });
  await updateAssignmentStatus(assignmentId, { status: "completed", result, pdfBase64 });
  io.emit("job:update", { status: "completed", progress: 100, assignmentId, result });
}

function validateForm(form: AssignmentForm) {
  if (!form.title?.trim()) return "Title is required";
  if (!form.dueDate) return "Due date is required";
  if (!Array.isArray(form.questionConfigs) || form.questionConfigs.length === 0) return "At least one question type is required";
  const invalid = form.questionConfigs.some((item) => item.count <= 0 || item.marks <= 0);
  return invalid ? "Question counts and marks must be positive" : "";
}

async function enqueueGenerationJob(assignmentId: string, form: AssignmentForm) {
  if (!queue || !queueReadyPromise) {
    await processInMemory(assignmentId, form);
    return;
  }

  const ready = await Promise.race([queueReadyPromise, timeout(1500)]);
  if (!ready) {
    console.warn("Redis queue unavailable; falling back to in-memory generation.");
    await processInMemory(assignmentId, form);
    return;
  }

  try {
    await queue.add("generate-paper", { assignmentId, form });
  } catch (error) {
    console.warn("Queue add failed; falling back to in-memory generation.", error instanceof Error ? error.message : error);
    await processInMemory(assignmentId, form);
  }
}

function timeout(ms: number) {
  return new Promise<false>((resolve) => setTimeout(() => resolve(false), ms));
}

async function resolveSubmission(submission: AssignmentSubmission): Promise<AssignmentForm> {
  const uploadedFile = submission.uploadedFile ?? inferUploadedFile(submission);

  if (!uploadedFile) {
    return {
      title: submission.title,
      subject: submission.subject,
      className: submission.className,
      dueDate: submission.dueDate,
      fileName: submission.fileName,
      fileType: submission.fileType,
      fileText: submission.fileText,
      fileBase64: submission.fileBase64,
      instructions: submission.instructions,
      questionConfigs: submission.questionConfigs
    };
  }

  const fileName = uploadedFile.fileName?.trim();
  const fileType = uploadedFile.fileType?.trim().toLowerCase();

  if (!fileName) throw new Error("Uploaded file name is required");
  if (!fileType) throw new Error("Uploaded file type is required");

  const fileText = await extractUploadedFileText(uploadedFile);

  return {
    title: submission.title,
    subject: submission.subject,
    className: submission.className,
    dueDate: submission.dueDate,
    fileName,
    fileType,
    fileText,
    fileBase64: uploadedFile.base64,
    instructions: submission.instructions,
    questionConfigs: submission.questionConfigs
  };
}

function inferUploadedFile(submission: AssignmentSubmission) {
  if (!submission.fileName || !submission.fileType) return undefined;

  return {
    fileName: submission.fileName,
    fileType: submission.fileType,
    text: submission.fileText,
    base64: submission.fileBase64
  } satisfies UploadedFilePayload;
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "question-paper";
}

async function extractUploadedFileText(file: UploadedFilePayload) {
  const normalizedType = file.fileType.toLowerCase();

  if (normalizedType.includes("pdf")) {
    if (!file.base64) throw new Error("PDF upload is missing file content");
    const parser = new PDFParse({ data: Buffer.from(file.base64, "base64") });
    try {
      const parsed = await parser.getText();
      return parsed.text.trim();
    } finally {
      await parser.destroy();
    }
  }

  if (normalizedType.startsWith("text/") || normalizedType.includes("plain") || file.fileName.toLowerCase().endsWith(".txt")) {
    return (file.text || "").trim();
  }

  throw new Error("Only PDF and TXT uploads are supported right now");
}

const port = Number(process.env.PORT || 4000);
// If REQUIRE_STACK=true, enforce presence of both Redis and MongoDB
if (process.env.REQUIRE_STACK === "true") {
  const missing: string[] = [];
  if (!process.env.MONGODB_URI) missing.push("MONGODB_URI");
  if (!process.env.REDIS_URL) missing.push("REDIS_URL");
  if (missing.length > 0) {
    console.error(`REQUIRE_STACK is true but missing env: ${missing.join(", ")}. Aborting startup.`);
    process.exit(1);
  }
}

connectMongo()
  .then((connected) => {
    mongoReady = connected;
  })
  .catch((error) => {
    mongoReady = false;
    console.warn("MongoDB connection skipped or failed:", error.message);
  })
  .finally(() => {
    server.listen(port, () => {
      console.log(`Assessment API running on http://localhost:${port}`);
    });
  });
