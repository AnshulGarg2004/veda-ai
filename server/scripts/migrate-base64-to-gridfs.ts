import "../env";
import mongoose from "mongoose";
import { connectMongo, AssignmentModel } from "../db";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry");
const verbose = args.includes("--verbose") || args.includes("-v");

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("MONGODB_URI not set; aborting migration.");
    process.exitCode = 1;
    return;
  }

  await connectMongo();
  const db = mongoose.connection.db;
  if (!db) {
    console.error("Unable to get DB connection");
    process.exitCode = 1;
    return;
  }

  const bucket = new mongoose.mongo.GridFSBucket(db, { bucketName: "uploads" });

  // Find assignments that either still have base64 content, or are missing a fileId
  const query = { $or: [{ fileBase64: { $exists: true, $ne: null } }, { fileId: { $exists: false } }] };
  const docs = await AssignmentModel.find(query).lean();
  if (!docs || docs.length === 0) {
    console.log("No assignments requiring migration or inspection found.");
    return;
  }

  console.log(`Found ${docs.length} assignments to inspect.`);

  for (const doc of docs) {
    const id = (doc as any)._id;
    const hasBase64 = Boolean((doc as any).fileBase64);
    const hasFileId = Boolean((doc as any).fileId);
    console.log(`- ${id} fileName=${(doc as any).fileName || "<none>"} fileType=${(doc as any).fileType || "<none>"} hasBase64=${hasBase64} hasFileId=${hasFileId}`);
    if (verbose && hasBase64) {
      const base64 = (doc as any).fileBase64 as string;
      console.log(`  base64 length=${base64.length} sample=${base64.slice(0, 120)}${base64.length > 120 ? '...' : ''}`);
    }

    if (dryRun) continue;

    // If there's base64, migrate into GridFS and set fileId
    const base64 = (doc as any).fileBase64 as string | undefined;
    if (base64) {
      try {
        const buffer = Buffer.from(base64, "base64");
        const filename = (doc as any).fileName || `upload-${String(id)}`;
        const contentType = (doc as any).fileType || "application/octet-stream";

        const uploadStream = bucket.openUploadStream(filename, { contentType });
        uploadStream.end(buffer);

        await new Promise<void>((resolve, reject) => {
          uploadStream.on("finish", () => resolve());
          uploadStream.on("error", (err) => reject(err));
        });

        const fileId = uploadStream.id?.toString?.() ?? String(uploadStream.id);
        await AssignmentModel.findByIdAndUpdate(id, { $set: { fileId }, $unset: { fileBase64: "" } });
        console.log(`  Migrated ${id} => fileId=${fileId}`);
      } catch (err) {
        console.error("  Migration error for doc", id, err instanceof Error ? err.message : err);
      }
    } else if (!hasFileId) {
      console.log(`  No base64 to migrate and missing fileId for ${id}`);
    }
  }

  console.log("Inspection/migration complete.");
  process.exit(0);
}

main().catch((err) => {
  console.error("Migration failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
