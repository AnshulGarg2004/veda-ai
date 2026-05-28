import type { AssignmentForm, Difficulty, QuestionPaper, QuestionSection } from "@/types/assessment";

const stems = [
  "Explain the core idea behind",
  "Differentiate between the two applications of",
  "Describe one real classroom example of",
  "Analyze why students should understand",
  "Create a step-by-step solution for",
  "Evaluate the importance of"
];

const concepts = [
  "electric current and circuits",
  "chemical effects of electricity",
  "conductors and insulators",
  "electrolysis in daily life",
  "safety precautions while using appliances",
  "energy transfer in simple systems"
];

const difficulties: Difficulty[] = ["Easy", "Moderate", "Hard"];

export function buildStructuredPrompt(form: AssignmentForm) {
  const fileExcerpt = form.fileText?.trim().slice(0, 1200);
  return {
    role: "teacher-assistant",
    task: "Generate a school assessment paper as strict JSON",
    constraints: {
      title: form.title,
      subject: form.subject,
      className: form.className,
      dueDate: form.dueDate,
      instructions: form.instructions,
      sourceMaterial: fileExcerpt
        ? {
            fileName: form.fileName,
            fileType: form.fileType,
            excerpt: fileExcerpt
          }
        : undefined,
      sectionRules: form.questionConfigs.map((item) => ({
        questionType: item.type,
        numberOfQuestions: item.count,
        marksPerQuestion: item.marks
      })),
      outputShape: "QuestionPaper with sections, questions, difficulty, marks, and answerKey"
    }
  };
}

export function generateQuestionPaper(form: AssignmentForm): QuestionPaper {
  const sourceTheme = summarizeSourceText(form.fileText);
  const sections: QuestionSection[] = form.questionConfigs.map((config, sectionIndex) => {
    const letter = String.fromCharCode(65 + sectionIndex);
    return {
      id: `section-${letter}`,
      title: `Section ${letter}`,
      instruction:
        config.type === "Multiple Choice Questions"
          ? "Choose the correct option. Attempt all questions."
          : `Attempt all questions. Each question carries ${config.marks} marks.`,
      questions: Array.from({ length: config.count }, (_, index) => {
        const difficulty = difficulties[(index + sectionIndex) % difficulties.length];
        const stem = stems[(index + sectionIndex) % stems.length];
        const concept = concepts[(index * 2 + sectionIndex) % concepts.length];
        return {
          id: `${letter}-${index + 1}`,
          text: `${stem} ${concept} in the context of ${form.subject || "the chapter"}${sourceTheme ? ` and the uploaded material about ${sourceTheme}` : ""}.`,
          difficulty,
          marks: config.marks
        };
      })
    };
  });

  const maximumMarks = form.questionConfigs.reduce((total, item) => total + item.count * item.marks, 0);

  return {
    id: `paper-${Date.now()}`,
    school: "VedaAI Classroom",
    subject: form.subject || "English",
    className: form.className || "5th",
    timeAllowed: maximumMarks > 40 ? "90 minutes" : "45 minutes",
    maximumMarks,
    sections,
    answerKey: sections.flatMap((section) =>
      section.questions.slice(0, 5).map((question, index) => `${question.id}. Model answer ${index + 1}: include definition, example, and one classroom application.`)
    )
  };
}

function summarizeSourceText(text?: string) {
  if (!text) return "";

  const keywords = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 4);

  const uniqueKeywords = Array.from(new Set(keywords)).slice(0, 3);
  return uniqueKeywords.join(", ");
}
