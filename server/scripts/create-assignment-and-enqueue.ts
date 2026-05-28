import "../env";
import { connectMongo, AssignmentModel } from "../db";
import { createRedisConnection } from "../queue";
import { Queue } from "bullmq";

async function run() {
  const ok = await connectMongo();
  if (!ok) {
    console.warn("Mongo not connected; exiting");
    process.exit(1);
  }

  const form = {
    title: "Test Assignment - Groq",
    subject: "Mathematics",
    className: "10",
    dueDate: new Date().toISOString(),
    instructions: "Please answer all questions.",
    questionConfigs: [
      { id: "qc1", type: "Multiple Choice Questions", count: 2, marks: 1 },
      { id: "qc2", type: "Short Questions", count: 2, marks: 2 }
    ]
  } as any;

  const assignment = await AssignmentModel.create({ ...form, createdAt: new Date(), status: "queued" });
  console.log("Created assignment:", assignment._id?.toString());

  const connection = createRedisConnection();
  if (!connection) {
    console.error("REDIS_URL not set; cannot enqueue job");
    process.exit(1);
  }

  const queue = new Queue("question-generation", { connection });
  const job = await queue.add("generate", { assignmentId: assignment._id.toString(), form });
  console.log("Enqueued job id:", job.id);
  await queue.close();
  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
