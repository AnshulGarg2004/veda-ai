"use client";

import { Plus, SearchX } from "lucide-react";
import { useAssessmentStore } from "@/store/assessment-store";
import { useEffect, useState } from "react";
import { useFirebaseAuth } from "@/lib/firebase";
import { AssignmentList } from "@/components/assignment-list";

type LoadState = "loading" | "empty" | "has";

export function EmptyState() {
  const reset = useAssessmentStore((state) => state.reset);
  const { user } = useFirebaseAuth();
  const [state, setState] = useState<LoadState>("loading");

  useEffect(() => {
    let active = true;
    async function check() {
      try {
        const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
        const res = await fetch(`${apiBase}/api/assignments`, { headers: user?.uid ? { "x-firebase-uid": user.uid } : undefined });
        if (!res.ok) throw new Error("failed");
        const data = await res.json();
        if (!active) return;
        setState(Array.isArray(data) && data.length > 0 ? "has" : "empty");
      } catch {
        if (active) setState("empty");
      }
    }

    void check();
    return () => {
      active = false;
    };
  }, [user?.uid]);

  if (state === "loading") {
    return (
      <section className="empty-wrap">
        <div className="empty-illustration" aria-hidden="true">
          <div className="paper-lines">
            <span />
            <span />
            <span />
            <span />
          </div>
          <SearchX size={104} strokeWidth={1.2} />
        </div>
        <h1>Checking assignments…</h1>
      </section>
    );
  }

  if (state === "has") return <AssignmentList />;

  return (
    <section className="empty-wrap">
      <div className="empty-illustration" aria-hidden="true">
        <div className="paper-lines">
          <span />
          <span />
          <span />
          <span />
        </div>
        <SearchX size={104} strokeWidth={1.2} />
      </div>
      <h1>No assignments yet</h1>
      <p>Create your first assignment to start collecting and grading student submissions. You can set up rubrics, define marking criteria, and let AI assist with grading.</p>
      <button className="primary-pill" onClick={reset}>
        <Plus size={18} />
        Create Your First Assignment
      </button>
    </section>
  );
}
