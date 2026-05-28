"use client";

import { create } from "zustand";
import type { AssignmentForm, JobStatus } from "@/types/assessment";
import { io, type Socket } from "socket.io-client";

type AssessmentState = {
  view: "home" | "empty" | "list" | "create" | "paper" | "groups" | "library" | "settings";
  form: AssignmentForm;
  status: JobStatus;
  progress: number;
  currentAssignmentId?: string;
  setView: (view: AssessmentState["view"]) => void;
  updateForm: (patch: Partial<AssignmentForm>) => void;
  setStatus: (status: JobStatus, progress?: number) => void;
  setCurrentAssignmentId: (assignmentId?: string) => void;
  reset: () => void;
  initSocket: () => void;
  getSocket: () => Socket | undefined;
  disposeSocket: () => void;
};

const defaultForm: AssignmentForm = {
  title: "Quiz on Electricity",
  subject: "English",
  className: "5th",
  dueDate: "",
  instructions: "Generate a question paper for a 5-hour exam duration with a balanced mix of conceptual and application-based questions.",
  questionConfigs: [
    { id: "q1", type: "Multiple Choice Questions", count: 4, marks: 4 },
    { id: "q2", type: "Short Questions", count: 3, marks: 2 },
    { id: "q3", type: "Diagram/Graph-Based Questions", count: 5, marks: 5 },
    { id: "q4", type: "Numerical Problems", count: 5, marks: 5 }
  ]
};

export const useAssessmentStore = create<AssessmentState>((set, get) => ({
  view: "home",
  form: defaultForm,
  status: "idle",
  progress: 0,
  setView: (view) => set({ view }),
  updateForm: (patch) => set((state) => ({ form: { ...state.form, ...patch } })),
  setStatus: (status, progress = get().progress) => set({ status, progress }),
  setCurrentAssignmentId: (currentAssignmentId) => set({ currentAssignmentId }),
  reset: () => set({ form: defaultForm, status: "idle", progress: 0, currentAssignmentId: undefined, view: "create" }),
  initSocket: () => {
    // initialize a shared socket for job updates
    const globalAny = globalThis as any;
    if (globalAny.__veda_socket) return;
    try {
      const socket = io(process.env.NEXT_PUBLIC_WS_URL || "http://localhost:4000", { transports: ["websocket"] });
      socket.on("job:update", (event: { assignmentId?: string; status: any; progress: number }) => {
        get().setStatus(event.status, event.progress ?? 0);
      });
      globalAny.__veda_socket = socket;
    } catch (err) {
      console.warn("Failed to init socket:", err);
    }
  },
  // return the shared socket instance (or undefined)
  // callers should call `initSocket()` first to ensure it's created
  getSocket: () => {
    const globalAny = globalThis as any;
    return globalAny.__veda_socket as Socket | undefined;
  },
  disposeSocket: () => {
    const globalAny = globalThis as any;
    try {
      if (globalAny.__veda_socket) {
        globalAny.__veda_socket.disconnect?.();
        delete globalAny.__veda_socket;
      }
    } catch {}
  }
}));
