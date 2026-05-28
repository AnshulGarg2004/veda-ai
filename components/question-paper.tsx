"use client";

import { Download, Edit3, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { useFirebaseAuth } from "@/lib/firebase";
import { useAssessmentStore } from "@/store/assessment-store";
import type { AssignmentRecord, QuestionPaper } from "@/types/assessment";

const difficultyClass = {
  Easy: "easy",
  Moderate: "moderate",
  Hard: "hard"
};

export function QuestionPaperView() {
  const { currentAssignmentId, setStatus, reset, initSocket, getSocket, setView, updateForm } = useAssessmentStore();
  const { user } = useFirebaseAuth();
  const [assignment, setAssignment] = useState<AssignmentRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [downloadingOriginal, setDownloadingOriginal] = useState(false);

  useEffect(() => {
    if (!currentAssignmentId) {
      setAssignment(null);
      setLoading(false);
      return;
    }
    // ensure socket is initialized (centralized in store)
    initSocket();

    let active = true;
    const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

    const loadAssignment = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(`${apiBase}/api/assignments/${currentAssignmentId}`, {
          headers: user?.uid ? { "x-firebase-uid": user.uid } : undefined
        });
        if (!response.ok) throw new Error("Assignment not found");
        const data = (await response.json()) as AssignmentRecord;
        if (active) setAssignment(data);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load assignment");
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadAssignment();

    const socket = getSocket();
    if (!socket) {
      // socket initialization failed or not ready; keep polling assignment
      return () => {
        active = false;
      };
    }

    const handler = (event: { assignmentId?: string; status: "queued" | "processing" | "completed" | "failed" | "canceled"; progress: number; result?: QuestionPaper; error?: string; message?: string }) => {
      if (event.assignmentId && event.assignmentId !== currentAssignmentId) return;
      setStatus(event.status, event.progress);
      if (event.status === "completed" && event.result) {
        setAssignment((current) => (current ? { ...current, status: "completed", result: event.result } : current));
      }
      if (event.status === "failed") {
        setAssignment((current) => (current ? { ...current, status: "failed" } : current));
      }
      if (event.status === "canceled") {
        setAssignment((current) => (current ? { ...current, status: "canceled" } : current));
      }
      void loadAssignment();
    };

    socket.on("job:update", handler);

    return () => {
      active = false;
      socket.off("job:update", handler);
    };
  }, [currentAssignmentId, setStatus, user?.uid]);

  const regenerate = async () => {
    if (!currentAssignmentId) return;
    setRegenerating(true);
    setStatus("queued", 12);
    setError(null);
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}/api/assignments/${currentAssignmentId}/regenerate`, {
        method: "POST",
        headers: user?.uid ? { "x-firebase-uid": user.uid } : undefined
      });
      if (!response.ok) {
        setStatus("failed", 0);
        setError("Unable to regenerate assignment");
      }
    } catch (err) {
      setStatus("failed", 0);
      setError(err instanceof Error ? err.message : "Unable to regenerate assignment");
    } finally {
      setRegenerating(false);
    }
  };

  const cancelGeneration = async () => {
    if (!currentAssignmentId) return;
    setCancelling(true);
    setError(null);
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}/api/assignments/${currentAssignmentId}/cancel`, {
        method: "POST",
        headers: user?.uid ? { "x-firebase-uid": user.uid } : undefined
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(payload?.error || "Unable to cancel generation");
      }
      setStatus("canceled", 0);
      void loadCurrentAssignment(currentAssignmentId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to cancel generation");
    } finally {
      setCancelling(false);
    }
  };

  const downloadPdf = async () => {
    if (!currentAssignmentId) return;

    try {
      setDownloading(true);
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}/api/assignments/${currentAssignmentId}/pdf`, {
        headers: user?.uid ? { "x-firebase-uid": user.uid } : undefined
      });
      if (!response.ok) throw new Error("Unable to download PDF");

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${assignment?.title || "question-paper"}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("Unable to download PDF");
    } finally {
      setDownloading(false);
    }
  };

  const downloadOriginalFile = async () => {
    if (!currentAssignmentId) return;
    setDownloadingOriginal(true);
    try {
      const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
      const response = await fetch(`${apiBase}/api/assignments/${currentAssignmentId}/file`, {
        headers: user?.uid ? { "x-firebase-uid": user.uid } : undefined
      });
      if (!response.ok) throw new Error("No original file available");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const fileName = assignment?.fileName || "source-file";
      link.href = url;
      link.download = fileName;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to download original file");
    } finally {
      setDownloadingOriginal(false);
    }
  };

  async function loadCurrentAssignment(assignmentId: string) {
    const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
    const response = await fetch(`${apiBase}/api/assignments/${assignmentId}`, {
      headers: user?.uid ? { "x-firebase-uid": user.uid } : undefined
    });
    if (!response.ok) return;
    const data = (await response.json()) as AssignmentRecord;
    setAssignment(data);
  }

  const modifyAssignment = () => {
    if (!assignment) return;
    updateForm({
      title: assignment.title,
      subject: assignment.subject,
      className: assignment.className,
      dueDate: assignment.dueDate,
      fileName: assignment.fileName,
      fileType: assignment.fileType,
      fileText: assignment.fileText,
      instructions: assignment.instructions,
      questionConfigs: assignment.questionConfigs
    });
    setView("create");
  };

  const generationStatus = assignment?.status;
  const showQueued = generationStatus === "queued";
  const showProcessing = generationStatus === "processing";
  const showFailed = generationStatus === "failed";
  const showCanceled = generationStatus === "canceled";
  const stateMessage =
    error ||
    (showQueued
      ? "The job is waiting in the queue. You can cancel it if you want to stop the run."
      : showProcessing
        ? "The worker is generating the paper now. Cancel is disabled once processing has started."
        : showFailed
          ? "Generation failed. Retry to create a fresh version, or cancel and start over."
          : showCanceled
            ? "Generation was canceled. You can retry when you're ready."
            : null);

  if (!currentAssignmentId) {
    return (
      <section className="paper-view">
        <div className="paper-actionbar">
          <div>
            <strong>No assignment selected</strong>
          </div>
          <div className="paper-actions">
            <button onClick={reset}>Back</button>
          </div>
        </div>
      </section>
    );
  }

  if (loading) {
    return (
      <section className="paper-view">
        <div className="paper-actionbar">
          <div>
            <strong>Loading assignment...</strong>
          </div>
        </div>
      </section>
    );
  }

  if (error || !assignment) {
    return (
      <section className="paper-view">
        <div className="paper-actionbar">
          <div>
            <strong>{error || "Assignment not found"}</strong>
          </div>
          <div className="paper-actions">
            <button onClick={reset}>Back</button>
          </div>
        </div>
      </section>
    );
  }

  const paper = assignment.result;

  if (!paper) {
    return (
      <section className="paper-view">
        <div className="paper-actionbar">
          <div>
            <strong>{showFailed ? "Generation failed" : showCanceled ? "Generation canceled" : showProcessing ? "Generating question paper" : "Generation in progress"}</strong>
            <p className="paper-actionbar-message">{stateMessage}</p>
          </div>
          <div className="paper-actions">
            <button onClick={downloadPdf} disabled={downloading}>
              <Download size={16} />
              {downloading ? "Preparing PDF..." : "Download as PDF"}
            </button>
            <button onClick={downloadOriginalFile} disabled={downloadingOriginal || downloading}>
              <Download size={14} />
              {downloadingOriginal ? "Downloading..." : "Download Source"}
            </button>
            {(showFailed || showCanceled) && (
              <button onClick={regenerate} disabled={regenerating}>
                <RefreshCw size={16} />
                {regenerating ? "Retrying..." : "Retry Generation"}
              </button>
            )}
            {(showQueued || showProcessing) && (
              <button onClick={cancelGeneration} disabled={cancelling || showProcessing}>
                {cancelling ? "Canceling..." : "Cancel"}
              </button>
            )}
            <button onClick={reset}>New</button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="paper-view">
      <div className="paper-actionbar">
        <div>
          <strong>Generated question paper</strong>
          <p className="paper-actionbar-message">Download the PDF, retry generation, or cancel and start a new assignment.</p>
        </div>
        <div className="paper-actions">
          <button onClick={downloadPdf} disabled={downloading}>
            <Download size={16} />
            {downloading ? "Preparing PDF..." : "Download as PDF"}
          </button>
          <button onClick={modifyAssignment}>
            <Edit3 size={16} />
            Modify Assignment
          </button>
          <button onClick={regenerate} disabled={regenerating}>
            <RefreshCw size={16} />
            {regenerating ? "Regenerating..." : "Regenerate"}
          </button>
          {(assignment?.status === "queued" || assignment?.status === "processing") && (
            <button onClick={cancelGeneration} disabled={cancelling}>
              {cancelling ? "Canceling..." : "Cancel"}
            </button>
          )}
          <button onClick={reset}>New</button>
        </div>
      </div>

      <article className="paper-sheet">
        <header className="exam-header">
          <div className="exam-header-badge">Question Paper</div>
          <h1>{paper.school}</h1>
          <h2>Subject: {paper.subject}</h2>
          <h2>Class: {paper.className}</h2>
          <div className="exam-meta">
            <span>Time Allowed: {paper.timeAllowed}</span>
            <span>Maximum Marks: {paper.maximumMarks}</span>
          </div>
        </header>

        <p className="paper-note">All questions are compulsory unless stated otherwise.</p>

        <section className="student-info" aria-label="Student information fields">
          <div className="student-field">
            <span className="student-label">Name</span>
            <span className="student-line" />
          </div>
          <div className="student-field">
            <span className="student-label">Roll Number</span>
            <span className="student-line" />
          </div>
          <div className="student-field">
            <span className="student-label">Section</span>
            <span className="student-line short" />
          </div>
        </section>

        {paper.sections.map((section) => (
          <section className="question-section" key={section.id}>
            <h3>{section.title}</h3>
            <h4>{section.title === "Section A" ? "Short Answer Questions" : section.title === "Section B" ? "Application Questions" : assignment.title}</h4>
            <p>{section.instruction}</p>
            <ol>
              {section.questions.map((question) => (
                <li key={question.id}>
                  <span className={`difficulty ${difficultyClass[question.difficulty]}`}>{question.difficulty}</span>
                  <span className="question-text">{question.text}</span>
                  <strong>[{question.marks} Marks]</strong>
                </li>
              ))}
            </ol>
          </section>
        ))}

        <strong className="end-paper">End of Question Paper</strong>

        <section className="answer-key">
          <h3>Answer Key:</h3>
          <ol>
            {paper.answerKey.map((answer, i) => (
              <li key={`${i}-${answer}`}>{answer}</li>
            ))}
          </ol>
        </section>
      </article>
    </section>
  );
}
