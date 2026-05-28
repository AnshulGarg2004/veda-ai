"use client";

import { useEffect, useState } from "react";
import { Filter, MoreVertical, Search, Download, Edit3, Trash2 } from "lucide-react";
import { useFirebaseAuth } from "@/lib/firebase";
import { useAssessmentStore } from "@/store/assessment-store";
import type { AssignmentRecord } from "@/types/assessment";

export function AssignmentList() {
  const setView = useAssessmentStore((state) => state.setView);
  const setCurrentAssignmentId = useAssessmentStore((state) => state.setCurrentAssignmentId);
  const updateForm = useAssessmentStore((state) => state.updateForm);
  const { user } = useFirebaseAuth();
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadAssignments() {
      try {
        const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
        const response = await fetch(`${apiBase}/api/assignments`, {
          headers: user?.uid ? { "x-firebase-uid": user.uid } : undefined
        });
        if (!response.ok) throw new Error("Failed to load assignments");
        const data = (await response.json()) as AssignmentRecord[];
        if (active) setAssignments(data);
        if (active) setError(null);
      } catch (loadError) {
        if (active) {
          setAssignments([]);
          setError(loadError instanceof Error ? loadError.message : "Failed to load assignments");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadAssignments();

    return () => {
      active = false;
    };
  }, [user?.uid]);

  return (
    <section className="content-area">
      <div className="page-title">
        <span className="status-dot" />
        <div>
          <h1>Assignments</h1>
          <p>Manage and create assignments for your classes.</p>
        </div>
      </div>

      <div className="filters">
        <button>
          <Filter size={17} />
          Filter By
        </button>
        <label>
          <Search size={17} />
          <input placeholder="Search Assignment" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>

      {error && <div className="assignment-card">{error}. Check that the backend is running on port 4100.</div>}

      <div className="assignment-grid">
        {loading && <div className="assignment-card">Loading assignments...</div>}
        {!loading && assignments.length === 0 && <div className="assignment-card">No assignments yet.</div>}
        {assignments
          .filter((a) => a.title.toLowerCase().includes(query.trim().toLowerCase()))
          .map((card) => (
          <article
            className="assignment-card"
            key={card._id || card.title}
            onClick={() => {
              setCurrentAssignmentId(card._id);
              setView("paper");
            }}
          >
            <div className="card-menu">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  // Edit: fetch assignment and populate form
                  (async () => {
                    try {
                      const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
                      const res = await fetch(`${apiBase}/api/assignments/${card._id}`, { headers: user?.uid ? { "x-firebase-uid": user.uid } : undefined });
                      if (!res.ok) throw new Error("Failed to fetch assignment");
                      const data = (await res.json()) as AssignmentRecord;
                      // populate form and navigate to create/edit view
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
                      setCurrentAssignmentId(card._id);
                      setView("create");
                    } catch (err) {
                      alert(err instanceof Error ? err.message : "Unable to load assignment for editing");
                    }
                  })();
                }}
                title="Edit"
              >
                <Edit3 size={16} />
                <span>Modify Assignment</span>
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (!confirm("Delete this assignment? This cannot be undone.")) return;
                  (async () => {
                    try {
                      const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
                      const res = await fetch(`${apiBase}/api/assignments/${card._id}`, { method: "DELETE", headers: user?.uid ? { "x-firebase-uid": user.uid } : undefined });
                      if (!res.ok && res.status !== 204) throw new Error("Failed to delete assignment");
                      // remove from UI
                      setAssignments((prev) => prev.filter((p) => p._id !== card._id));
                    } catch (err) {
                      alert(err instanceof Error ? err.message : "Unable to delete assignment");
                    }
                  })();
                }}
                title="Delete"
              >
                <Trash2 size={16} />
              </button>
            </div>
            <h2>{card.title}</h2>
            <div className="date-row">
              <span>
                <strong>Assigned on :</strong> {new Date(card.createdAt).toLocaleDateString()}
              </span>
              <span>
                <strong>Due :</strong> {card.dueDate}
              </span>
            </div>
            <div className={`assignment-status ${card.status}`}>{card.status}</div>
            {card.fileId && (
              <div className="card-actions">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
                    const url = `${apiBase}/api/assignments/${card._id}/file`;
                    window.open(url, "_blank");
                  }}
                >
                  <Download size={14} />
                  Download Source
                </button>
              </div>
            )}
          </article>
          ))}
      </div>
    </section>
  );
}
