import PDFDocument from "pdfkit";
import type { AssignmentRecord, QuestionPaper } from "../types/assessment";

type PdfAssignment = Pick<AssignmentRecord, "fileName" | "instructions">;

export async function renderQuestionPaperPdf(paper: QuestionPaper, assignment?: PdfAssignment) {
  return await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 42, bufferPages: true });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    writeHeader(doc, paper, assignment);
    writeMeta(doc, paper, assignment);
    writeSections(doc, paper);
    writeAnswerKey(doc, paper);

    doc.end();
  });
}

export async function renderQuestionPaperPdfBase64(paper: QuestionPaper, assignment?: PdfAssignment) {
  const pdfBuffer = await renderQuestionPaperPdf(paper, assignment);
  return pdfBuffer.toString("base64");
}

function writeHeader(doc: PDFKit.PDFDocument, paper: QuestionPaper, assignment?: PdfAssignment) {
  doc.font("Helvetica-Bold").fontSize(10).fillColor("#6b6b6b").text("QUESTION PAPER", { align: "center" });
  doc.moveDown(0.2);
  doc.font("Helvetica-Bold").fontSize(18).fillColor("#111111").text(paper.school, { align: "center" });
  doc.moveDown(0.5);
  doc.font("Helvetica-Bold").fontSize(15).text(`Subject: ${paper.subject}`, { align: "center" });
  doc.font("Helvetica-Bold").fontSize(13).text(`Class: ${paper.className}`, { align: "center" });
  doc.moveDown(0.6);

  if (assignment?.fileName) {
    doc.font("Helvetica").fontSize(9).fillColor("#555555").text(`Source file: ${assignment.fileName}`, { align: "center" });
    doc.moveDown(0.3);
  }

  doc.moveTo(doc.page.margins.left, doc.y).lineTo(doc.page.width - doc.page.margins.right, doc.y).strokeColor("#cccccc").stroke();
  doc.moveDown(0.8);
}

function writeMeta(doc: PDFKit.PDFDocument, paper: QuestionPaper, assignment?: PdfAssignment) {
  doc.font("Helvetica").fontSize(10).fillColor("#222222");
  doc.text(`Time Allowed: ${paper.timeAllowed}`);
  doc.text(`Maximum Marks: ${paper.maximumMarks}`);
  if (assignment?.instructions) {
    doc.moveDown(0.2);
    doc.text(`Instructions: ${assignment.instructions}`);
  }
  doc.moveDown(0.5);

  doc.font("Helvetica-Bold").fontSize(10).fillColor("#111111").text("Student Details", { underline: true });
  doc.moveDown(0.35);
  writeStudentLine(doc, "Name", 320);
  writeStudentLine(doc, "Roll Number", 272);
  writeStudentLine(doc, "Section", 96);
  doc.moveDown(0.8);
}

function writeStudentLine(doc: PDFKit.PDFDocument, label: string, lineWidth: number) {
  const startX = doc.page.margins.left;
  const currentY = doc.y;
  doc.font("Helvetica").fontSize(10).fillColor("#222222").text(`${label}:`, startX, currentY);
  const lineStart = startX + 120;
  doc.moveTo(lineStart, currentY + 11).lineTo(lineStart + lineWidth, currentY + 11).strokeColor("#3d3d3d").lineWidth(0.8).stroke();
  doc.y = currentY + 18;
}

function writeSections(doc: PDFKit.PDFDocument, paper: QuestionPaper) {
  paper.sections.forEach((section, sectionIndex) => {
    ensureRoom(doc, 80);
    doc.font("Helvetica-Bold").fontSize(13).fillColor("#111111").text(section.title);
    doc.font("Helvetica").fontSize(10).fillColor("#555555").text(section.instruction);
    doc.moveDown(0.5);

    section.questions.forEach((question, questionIndex) => {
      const questionText = `${questionIndex + 1}. ${question.text}`;
      ensureRoom(doc, 62);
      doc.font("Helvetica-Bold").fontSize(10).fillColor("#666666").text(`[${question.difficulty}]  ${question.marks} marks`);
      doc.font("Helvetica").fontSize(11).fillColor("#222222").text(questionText, {
        width: doc.page.width - doc.page.margins.left - doc.page.margins.right,
        indent: 10,
        lineGap: 2
      });
      doc.moveDown(0.35);
    });

    if (sectionIndex < paper.sections.length - 1) {
      doc.moveDown(0.4);
      doc.moveTo(doc.page.margins.left, doc.y).lineTo(doc.page.width - doc.page.margins.right, doc.y).strokeColor("#e3e3e3").stroke();
      doc.moveDown(0.6);
    }
  });
}

function writeAnswerKey(doc: PDFKit.PDFDocument, paper: QuestionPaper) {
  ensureRoom(doc, 90);
  doc.moveDown(0.6);
  doc.font("Helvetica-Bold").fontSize(13).fillColor("#111111").text("Answer Key");
  doc.moveDown(0.4);

  paper.answerKey.forEach((answer, index) => {
    ensureRoom(doc, 35);
    doc.font("Helvetica").fontSize(10).fillColor("#222222").text(`${index + 1}. ${answer}`, {
      width: doc.page.width - doc.page.margins.left - doc.page.margins.right,
      indent: 12
    });
    doc.moveDown(0.2);
  });
}

function ensureRoom(doc: PDFKit.PDFDocument, neededHeight: number) {
  if (doc.y + neededHeight < doc.page.height - doc.page.margins.bottom) return;
  doc.addPage();
}