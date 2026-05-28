import mongoose, { Schema } from "mongoose";
import type { AssignmentRecord } from "./types";

const QuestionConfigSchema = new Schema(
  {
    id: String,
    type: String,
    count: Number,
    marks: Number
  },
  { _id: false }
);

const AssignmentSchema = new Schema<AssignmentRecord>(
  {
    ownerUid: { type: String, index: true },
    title: { type: String, required: true },
    subject: { type: String, required: true },
    className: { type: String, required: true },
    dueDate: { type: String, required: true },
    fileName: String,
    fileType: String,
    fileId: Schema.Types.ObjectId,
    fileText: String,
    instructions: String,
    questionConfigs: { type: [QuestionConfigSchema], required: true },
    createdAt: { type: Date, default: Date.now },
    status: { type: String, default: "queued" },
    result: Schema.Types.Mixed,
    pdfBase64: String,
    pdfFileId: Schema.Types.ObjectId
  },
  { minimize: false }
);

export const AssignmentModel =
  mongoose.models.Assignment || mongoose.model<AssignmentRecord>("Assignment", AssignmentSchema);

export async function connectMongo() {
  const uri = process.env.MONGODB_URI;
  if (!uri) return false;
  if (mongoose.connection.readyState === 1) return true;
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 10000
  });
  return true;
}
