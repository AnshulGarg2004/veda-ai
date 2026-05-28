"use client";

import { Calendar, CloudUpload, Minus, Plus, X } from "lucide-react";
import { useMemo, useState, useEffect } from "react";
import { useAssessmentStore } from "@/store/assessment-store";
import type { QuestionConfig, QuestionType } from "@/types/assessment";
import { useFirebaseAuth } from "@/lib/firebase";

type UploadedFilePayload = {
  fileName: string;
  fileType: string;
  text?: string;
  base64?: string;
};

const questionTypes: QuestionType[] = [
  "Multiple Choice Questions",
  "Short Questions",
  "Diagram/Graph-Based Questions",
  "Numerical Problems",
  "Long Answer Questions"
];

export function AssignmentFormView() {
  const { form, updateForm, setStatus, setCurrentAssignmentId, setView, status, progress } = useAssessmentStore();
  const currentAssignmentId = useAssessmentStore((s) => s.currentAssignmentId);
  const { user } = useFirebaseAuth();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const isEditing = Boolean(currentAssignmentId);
  const totals = useMemo(
    () => ({
      questions: form.questionConfigs.reduce((sum, item) => sum + item.count, 0),
      marks: form.questionConfigs.reduce((sum, item) => sum + item.count * item.marks, 0)
    }),
    [form.questionConfigs]
  );

  const patchQuestion = (id: string, patch: Partial<QuestionConfig>) => {
    updateForm({ questionConfigs: form.questionConfigs.map((item) => (item.id === id ? { ...item, ...patch } : item)) });
  };

  const addQuestionType = () => {
    updateForm({
      questionConfigs: [
        ...form.questionConfigs,
        { id: crypto.randomUUID(), type: "Long Answer Questions", count: 2, marks: 5 }
      ]
    });
  };

  const removeQuestionType = (id: string) => {
    updateForm({ questionConfigs: form.questionConfigs.filter((item) => item.id !== id) });
  };

  const validate = () => {
    const nextErrors: Record<string, string> = {};
    if (!form.title.trim()) nextErrors.title = "Assignment title is required.";
    if (!form.dueDate) nextErrors.dueDate = "Due date is required.";
    if (!form.subject || !form.subject.trim()) nextErrors.subject = "Subject is required.";
    if (!form.className || !form.className.trim()) nextErrors.className = "Class is required.";
    if (form.instructions && form.instructions.trim().length < 10) nextErrors.instructions = "Provide more instructions (10+ characters) for better output.";
    if (form.questionConfigs.length === 0) nextErrors.questionConfigs = "Add at least one question type.";
    form.questionConfigs.forEach((item) => {
      if (item.count <= 0 || item.marks <= 0) nextErrors[item.id] = "Questions and marks must be positive.";
    });
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const submit = async () => {
    if (!validate()) return;
    setStatus("queued", 8);

    try {
      const uploadedFile = selectedFile ? await prepareUploadedFile(selectedFile) : undefined;
      const filePayload = uploadedFile
        ? {
            fileName: uploadedFile.fileName,
            fileType: uploadedFile.fileType,
            fileText: uploadedFile.text,
            fileBase64: uploadedFile.base64
          }
        : {};
      const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
      const url = currentAssignmentId ? `${apiBase}/api/assignments/${currentAssignmentId}` : `${apiBase}/api/assignments`;
      const response = await fetch(url, {
        method: currentAssignmentId ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
          ...(user?.uid ? { "x-firebase-uid": user.uid } : {})
        },
        body: JSON.stringify({ ...form, ...filePayload, uploadedFile })
      });
      if (!response.ok) throw new Error("Unable to create assignment");
      const data = await response.json();
      const assignmentId = data.assignmentId ?? currentAssignmentId ?? data._id;
      setCurrentAssignmentId(assignmentId);
      setView("paper");
      setStatus("queued", 12);
    } catch (error) {
      setStatus("failed", 0);
      setErrors((current) => ({ ...current, submit: error instanceof Error ? error.message : "Unable to create assignment" }));
    }
  };

  useEffect(() => {
    let active = true;
    if (!currentAssignmentId) return;
    (async () => {
      try {
        const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
        const res = await fetch(`${apiBase}/api/assignments/${currentAssignmentId}`, { headers: user?.uid ? { "x-firebase-uid": user.uid } : undefined });
        if (!res.ok) throw new Error("Failed to load assignment");
        const data = await res.json();
        if (!active) return;
        updateForm({
          title: data.title,
          subject: data.subject,
          className: data.className,
          dueDate: data.dueDate,
          fileName: data.fileName,
          fileType: data.fileType,
          fileText: data.fileText,
          instructions: data.instructions,
          questionConfigs: data.questionConfigs
        });
      } catch (err) {
        console.warn("Unable to load assignment for editing:", err);
      }
    })();
    return () => {
      active = false;
    };
  }, [currentAssignmentId, updateForm]);

  const handleFileChange = (file: File | null) => {
    setSelectedFile(file);
    updateForm({
      fileName: file?.name,
      fileType: file?.type || inferFileType(file?.name),
      fileText: undefined
    });
    setErrors((current) => {
      const next = { ...current };
      delete next.submit;
      return next;
    });
  };

  return (
    <section className="content-area create-area">
      <div className="page-title">
        <span className="status-dot" />
        <div>
          <h1>{isEditing ? "Modify Assignment" : "Create Assignment"}</h1>
          <p>{isEditing ? "Edit details, then upload changes when you are ready" : "Set up a new assignment for your students"}</p>
        </div>
      </div>

      <div className="step-line">
        <span />
      </div>

      <form className="assignment-form" onSubmit={(event) => event.preventDefault()}>
        <div className="form-heading">
          <h2>{isEditing ? "Modify Assignment Details" : "Assignment Details"}</h2>
          <p>{isEditing ? "Nothing is saved until you press Upload Assignment" : "Basic information about your assignment"}</p>
        </div>

        <label className="field compact">
          <span>Assignment Title</span>
          <input value={form.title} onChange={(event) => updateForm({ title: event.target.value })} />
          {errors.title && <em>{errors.title}</em>}
        </label>

        <div
          className={`upload-box ${dragActive ? "drag-active" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragActive(true);
          }}
          onDragEnter={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragActive(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragActive(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragActive(false);
            const file = e.dataTransfer?.files?.[0];
            if (file) {
              handleFileChange(file);
            }
          }}
        >
          <CloudUpload size={30} />
          <strong>Choose a file or drag & drop it here</strong>
          <span>PDF and TXT formats</span>
          <label className="browse">
            Browse Files
            <input
              type="file"
              accept=".pdf,.txt,application/pdf,text/plain"
              onChange={(event) => handleFileChange(event.target.files?.[0] || null)}
            />
          </label>
        </div>
        <p className="upload-note">{form.fileName || "Upload a PDF or TXT file with your source material"}</p>

        <div className="two-fields">
          <label className="field">
            <span>Subject</span>
            <input value={form.subject} onChange={(event) => updateForm({ subject: event.target.value })} />
          </label>
          <label className="field">
            <span>Class</span>
            <input value={form.className} onChange={(event) => updateForm({ className: event.target.value })} />
          </label>
        </div>

        <label className="field date-field">
          <span>Due Date</span>
          <input type="date" value={form.dueDate} onChange={(event) => updateForm({ dueDate: event.target.value })} />
          <Calendar size={17} />
          {errors.dueDate && <em>{errors.dueDate}</em>}
        </label>

        <div className="question-header">
          <span>Question Type</span>
          <span>No. of Questions</span>
          <span>Marks</span>
        </div>

        <div className="question-list">
          {form.questionConfigs.map((item) => (
            <div className="question-row" key={item.id}>
              <select value={item.type} onChange={(event) => patchQuestion(item.id, { type: event.target.value as QuestionType })}>
                {questionTypes.map((type) => (
                  <option key={type}>{type}</option>
                ))}
              </select>
              <button type="button" className="remove" onClick={() => removeQuestionType(item.id)}>
                <X size={15} />
              </button>
              <Stepper value={item.count} onChange={(count) => patchQuestion(item.id, { count })} />
              <Stepper value={item.marks} onChange={(marks) => patchQuestion(item.id, { marks })} />
              {errors[item.id] && <em>{errors[item.id]}</em>}
            </div>
          ))}
        </div>

        <button className="add-type" type="button" onClick={addQuestionType}>
          <Plus size={16} />
          Add Question Type
        </button>
        {errors.questionConfigs && <em>{errors.questionConfigs}</em>}

        <div className="totals">
          <span>Total Questions: {totals.questions}</span>
          <span>Total Marks: {totals.marks}</span>
        </div>

        <label className="field instructions">
          <span>Additional Information (For better output)</span>
          <textarea value={form.instructions} onChange={(event) => updateForm({ instructions: event.target.value })} />
        </label>

        {status !== "idle" && status !== "completed" && (
          <div className="job-progress">
            <span>{status === "queued" ? "Queueing generation job..." : "Generating structured paper..."}</span>
            <b style={{ width: `${progress}%` }} />
          </div>
        )}
      </form>

      <div className="form-actions">
        <button type="button" className="secondary" onClick={() => setView("list")}>← Previous</button>
        <button className="next" onClick={submit}>
          Upload Assignment
        </button>
      </div>
    </section>
  );
}

async function prepareUploadedFile(file: File): Promise<UploadedFilePayload> {
  const fileType = file.type || inferFileType(file.name) || "";

  if (fileType === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    let binary = "";
    bytes.forEach((byte) => {
      binary += String.fromCharCode(byte);
    });

    return {
      fileName: file.name,
      fileType: "application/pdf",
      base64: btoa(binary)
    };
  }

  if (fileType.startsWith("text/") || file.name.toLowerCase().endsWith(".txt")) {
    return {
      fileName: file.name,
      fileType: fileType || "text/plain",
      text: await file.text()
    };
  }

  throw new Error("Only PDF and TXT uploads are supported right now");
}

function inferFileType(fileName?: string) {
  if (!fileName) return undefined;
  if (fileName.toLowerCase().endsWith(".pdf")) return "application/pdf";
  if (fileName.toLowerCase().endsWith(".txt")) return "text/plain";
  return undefined;
}

function Stepper({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <div className="stepper">
      <button type="button" onClick={() => onChange(Math.max(1, value - 1))}>
        <Minus size={12} />
      </button>
      <span>{value}</span>
      <button type="button" onClick={() => onChange(value + 1)}>
        <Plus size={12} />
      </button>
    </div>
  );
}
