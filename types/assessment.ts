export type Difficulty = "Easy" | "Moderate" | "Hard";

export type QuestionType =
  | "Multiple Choice Questions"
  | "Short Questions"
  | "Diagram/Graph-Based Questions"
  | "Numerical Problems"
  | "Long Answer Questions";

export type QuestionConfig = {
  id: string;
  type: QuestionType;
  count: number;
  marks: number;
};

export type AssignmentForm = {
  title: string;
  subject: string;
  className: string;
  dueDate: string;
  fileName?: string;
  fileType?: string;
  fileText?: string;
  fileBase64?: string;
  fileId?: string;
  instructions: string;
  questionConfigs: QuestionConfig[];
};

export type UploadedFilePayload = {
  fileName: string;
  fileType: string;
  text?: string;
  base64?: string;
};

export type GeneratedQuestion = {
  id: string;
  text: string;
  difficulty: Difficulty;
  marks: number;
};

export type QuestionSection = {
  id: string;
  title: string;
  instruction: string;
  questions: GeneratedQuestion[];
};

export type QuestionPaper = {
  id: string;
  school: string;
  subject: string;
  className: string;
  timeAllowed: string;
  maximumMarks: number;
  sections: QuestionSection[];
  answerKey: string[];
};

export type JobStatus = "idle" | "queued" | "processing" | "completed" | "failed" | "canceled";

export type AssignmentStatus = Exclude<JobStatus, "idle">;

export type AssignmentRecord = AssignmentForm & {
  _id?: string;
  ownerUid?: string;
  createdAt: string | Date;
  status: AssignmentStatus;
  result?: QuestionPaper;
  pdfBase64?: string;
  pdfFileId?: string;
};
