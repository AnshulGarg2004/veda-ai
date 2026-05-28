import "../env";
import { connectMongo, AssignmentModel } from "../db";

async function run(id?: string) {
  const ok = await connectMongo();
  if (!ok) {
    console.warn("Mongo not connected; exiting");
    process.exit(1);
  }
  if (!id) {
    console.error("Usage: npx tsx server/scripts/check-assignment.ts <assignmentId>");
    process.exit(1);
  }
  const doc = await AssignmentModel.findById(id).lean();
  console.log(JSON.stringify(doc, null, 2));
  process.exit(0);
}

const id = process.argv[2];
run(id).catch((err) => {
  console.error(err);
  process.exit(1);
});
