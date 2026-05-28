import type { AssignmentForm } from "../types/assessment";
import type { QuestionPaper } from "../types/assessment";

export type { AssignmentRecord } from "../types/assessment";

export type GenerationResult = {
  result: QuestionPaper;
  pdfBase64: string;
};

export type GenerationJob = {
  assignmentId: string;
  form: AssignmentForm;
};
