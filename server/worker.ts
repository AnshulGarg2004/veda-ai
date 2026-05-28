import "./env";
import { Worker } from "bullmq";
import { generateQuestionPaper, buildStructuredPrompt } from "../lib/generator";
import { AssignmentModel, connectMongo } from "./db";
import { renderQuestionPaperPdfBase64 } from "./pdf";
import { createRedisConnection } from "./queue";
import type { GenerationJob, GenerationResult } from "./types";
import type { QuestionPaper, QuestionSection, GeneratedQuestion } from "../types/assessment";
import fs from "fs";
import path from "path";
import Redis from "ioredis";

const GROQ_KEY = process.env.GROQ_API_KEY;
const GROQ_MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
const GROQ_FALLBACK_MODEL = "llama-3.3-70b-versatile";
const GROQ_BASE = process.env.GROQ_API_URL || "https://api.groq.com/openai/v1";

async function callGroqStructured(promptObj: unknown, meta?: { jobId?: string; assignmentId?: string }) {
  if (!GROQ_KEY) throw new Error("GROQ_API_KEY not set");

  const url = `${GROQ_BASE}/chat/completions`;

  async function sleep(ms: number) {
    return new Promise((res) => setTimeout(res, ms));
  }

  const attempts = 3;
  const modelsToTry = GROQ_MODEL === GROQ_FALLBACK_MODEL ? [GROQ_MODEL] : [GROQ_MODEL, GROQ_FALLBACK_MODEL];
  let lastErr: unknown = null;
  for (const model of modelsToTry) {
    const body = {
      model,
      messages: [
        {
          role: "system",
          content: "You are a helpful assistant. You MUST output a single valid JSON object and nothing else. The JSON MUST match exactly this shape (types in parentheses): {\n  id (string),\n  school (string),\n  subject (string),\n  className (string),\n  timeAllowed (string),\n  maximumMarks (number),\n  sections (array of { id (string), title (string), instruction (string), questions (array of { id (string), text (string), difficulty (string - one of Easy|Moderate|Hard), marks (number) }) }),\n  answerKey (array of strings)\n}\nDo not include any explanatory text, markdown, or additional wrapper fields. Use the exact property names shown above."
        },
        {
          role: "user",
          content: JSON.stringify(promptObj)
        }
      ],
      temperature: 0.2,
      max_completion_tokens: 2000,
      response_format: { type: "json_object" }
    };

    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${GROQ_KEY}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(body)
        });

        if (!res.ok) {
          const txt = await res.text().catch(() => "<no-body>");
          lastErr = new Error(`Groq request failed: ${res.status} ${txt}`);

          try {
            const logsDir = path.join(process.cwd(), "logs");
            if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });
            const idPart = meta?.assignmentId || meta?.jobId || `${Date.now()}`;
            const filePath = path.join(logsDir, `groq-error-${idPart}.json`);
            const payload = {
              attempt,
              model,
              error: lastErr instanceof Error ? lastErr.message : String(lastErr),
              status: res.status,
              body: txt,
              meta: { ...meta, model, url: GROQ_BASE }
            };
            fs.writeFileSync(filePath, JSON.stringify(payload, null, 2));
          } catch {
            /* ignore logging errors */
          }

          const isModelMissing = res.status === 404 && txt.includes("model_not_found");
          if (isModelMissing) {
            break;
          }

          if (attempt < attempts) await sleep(500 * Math.pow(2, attempt - 1));
          continue;
        }

        const data = await res.json().catch((e) => {
          throw new Error(`Failed to parse Groq JSON response: ${e instanceof Error ? e.message : String(e)}`);
        });

        const content = data?.choices?.[0]?.message?.content || data?.output || data?.choices?.[0]?.text || data?.result || JSON.stringify(data);
        const text = typeof content === "string" ? content : JSON.stringify(content);

        try {
          const logsDir = path.join(process.cwd(), "logs");
          if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });
          const idPart = meta?.assignmentId || meta?.jobId || `${Date.now()}`;
          const filePath = path.join(logsDir, `groq-${idPart}.json`);
          const payload = {
            attempt,
            model,
            meta: { ...meta, model, url: GROQ_BASE },
            response: data,
            extractedText: text
          };
          fs.writeFileSync(filePath, JSON.stringify(payload, null, 2));
        } catch (err) {
          console.warn("Failed to write Groq log:", err instanceof Error ? err.message : err);
        }

        const jsonMatch = text.match(/\{[\s\S]*\}/m);
        const jsonText = jsonMatch ? jsonMatch[0] : text;
        try {
          const parsed = JSON.parse(jsonText);
          return parsed;
        } catch (parseErr) {
          // Save raw extracted text for debugging
          try {
            const logsDir = path.join(process.cwd(), "logs");
            if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });
            const idPart = meta?.assignmentId || meta?.jobId || `${Date.now()}`;
            const filePath = path.join(logsDir, `groq-parse-error-${idPart}.json`);
            fs.writeFileSync(filePath, JSON.stringify({ model, attempt, meta: { ...meta, model, url: GROQ_BASE }, extractedText: text }, null, 2));
          } catch {
            /* ignore logging errors */
          }
          throw new Error("Failed to parse JSON from Groq response: " + (parseErr instanceof Error ? parseErr.message : String(parseErr)));
        }
      } catch (err) {
        lastErr = err;

        try {
          const logsDir = path.join(process.cwd(), "logs");
          if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });
          const idPart = meta?.assignmentId || meta?.jobId || `${Date.now()}`;
          const filePath = path.join(logsDir, `groq-error-${idPart}.json`);
          const payload = {
            attempt,
            model,
            error: err instanceof Error ? err.message : String(err),
            meta: { ...meta, model, url: GROQ_BASE }
          };
          fs.writeFileSync(filePath, JSON.stringify(payload, null, 2));
        } catch {
          /* ignore */
        }

        if (attempt < attempts) await sleep(500 * Math.pow(2, attempt - 1));
      }
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error("Groq request failed after multiple attempts");
}

// Inline runtime validator for QuestionPaper (no external deps)
function isString(v: unknown): v is string {
  return typeof v === "string";
}

function isNumber(v: unknown): v is number {
  return typeof v === "number" && !Number.isNaN(v);
}

function isGeneratedQuestion(v: unknown): v is GeneratedQuestion {
  if (typeof v !== "object" || v === null) return false;
  const o = v as any;
  return isString(o.id) && isString(o.text) && (o.difficulty === "Easy" || o.difficulty === "Moderate" || o.difficulty === "Hard") && isNumber(o.marks);
}

function isQuestionSection(v: unknown): v is QuestionSection {
  if (typeof v !== "object" || v === null) return false;
  const o = v as any;
  if (!isString(o.id) || !isString(o.title) || !isString(o.instruction)) return false;
  if (!Array.isArray(o.questions)) return false;
  return o.questions.every(isGeneratedQuestion);
}

function isQuestionPaper(v: unknown): v is QuestionPaper {
  if (typeof v !== "object" || v === null) return false;
  const o = v as any;
  if (!isString(o.id) || !isString(o.school) || !isString(o.subject) || !isString(o.className) || !isString(o.timeAllowed)) return false;
  if (!isNumber(o.maximumMarks)) return false;
  if (!Array.isArray(o.sections)) return false;
  if (!Array.isArray(o.answerKey) || !o.answerKey.every(isString)) return false;
  return o.sections.every(isQuestionSection);
}

const connection = createRedisConnection();

if (!connection) {
  console.log("REDIS_URL is not set. The Express server will use its in-memory generation fallback.");
  process.exit(0);
}
const workerConnection = connection;
let mongoReady = false;

async function main() {
  mongoReady = await connectMongo().catch((error) => {
    console.warn("MongoDB connection failed. Worker can still generate but cannot persist:", error.message);
    return false;
  });

  const worker = new Worker<GenerationJob, GenerationResult>(
    "question-generation",
    async (job) => {
      if (mongoReady) {
        await AssignmentModel.findByIdAndUpdate(job.data.assignmentId, { status: "processing" });
      }

      await job.updateProgress(20);

      // Build structured prompt for the LLM
      const structured = buildStructuredPrompt(job.data.form);

      let result;
      try {
        // Use Groq if provided, otherwise fallback to local generator
        let llmResponse: unknown | undefined;
        if (GROQ_KEY) {
          llmResponse = await callGroqStructured(structured, { jobId: String(job.id), assignmentId: job.data.assignmentId });
        }

        // Validate LLM output with inline validator
        if (llmResponse && isQuestionPaper(llmResponse)) {
          result = llmResponse as QuestionPaper;
        } else if (llmResponse) {
          // Log validation failure details for debugging
          try {
            const logsDir = path.join(process.cwd(), "logs");
            if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });
            const idPart = job.data.assignmentId || String(job.id) || `${Date.now()}`;
            const filePath = path.join(logsDir, `groq-validation-failed-${idPart}.json`);
            fs.writeFileSync(
              filePath,
              JSON.stringify({ assignmentId: job.data.assignmentId, jobId: String(job.id), llmResponse: llmResponse }, null, 2)
            );
          } catch {
            /* ignore logging errors */
          }
          console.warn("LLM output failed validation, falling back to local generator");
          result = generateQuestionPaper(job.data.form);
        } else {
          result = generateQuestionPaper(job.data.form);
        }
      } catch (err) {
        // Fallback to deterministic generator
        console.warn("LLM generation/validation failed, falling back to local generator:", err instanceof Error ? err.message : err);
        result = generateQuestionPaper(job.data.form);
      }

      const pdfBase64 = await renderQuestionPaperPdfBase64(result, {
        fileName: job.data.form.fileName,
        instructions: job.data.form.instructions
      });

      if (mongoReady) {
        await AssignmentModel.findByIdAndUpdate(job.data.assignmentId, {
          status: "completed",
          result,
          pdfBase64
        });
      }

      await job.updateProgress(75);

      await job.updateProgress(100);
      return { result, pdfBase64 };
    },
    { connection: workerConnection }
  );

  // Publish a lightweight heartbeat key so the API can report that the worker process is actually running
  try {
    const redisClient = connection as unknown as Redis;
    const hbKey = process.env.WORKER_HEARTBEAT_KEY || "veda:worker:heartbeat";
    const hbIntervalMs = Number(process.env.WORKER_HEARTBEAT_INTERVAL_MS || "10000");
    const hbTtlSec = Number(process.env.WORKER_HEARTBEAT_TTL_SEC || "30");
    setInterval(() => {
      try {
        // set key with TTL
        redisClient.set(hbKey, String(Date.now()));
        redisClient.expire(hbKey, hbTtlSec);
      } catch (e) {
        /* ignore heartbeat errors */
      }
    }, hbIntervalMs).unref();
  } catch (err) {
    console.warn("Worker heartbeat not initialized:", err instanceof Error ? err.message : err);
  }

  worker.on("failed", async (job, error) => {
    if (job && mongoReady) {
      await AssignmentModel.findByIdAndUpdate(job.data.assignmentId, { status: "failed" });
    }
    console.error("Generation job failed:", error.message);
  });

  console.log("Question generation worker is listening for BullMQ jobs.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
