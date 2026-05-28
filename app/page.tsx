"use client";

import { AuthScreen } from "@/components/auth-screen";
import { AppShell } from "@/components/shell";
import { EmptyState } from "@/components/empty-state";
import { AssignmentList } from "@/components/assignment-list";
import { AssignmentFormView } from "@/components/assignment-form";
import { QuestionPaperView } from "@/components/question-paper";
import { DashboardView } from "@/components/dashboard";
import { PlaceholderView } from "@/components/placeholder";
import { useAssessmentStore } from "@/store/assessment-store";
import { useFirebaseAuth } from "@/lib/firebase";

export default function Home() {
  const view = useAssessmentStore((state) => state.view);
  const { user, loading, signIn, signUp, signOut, authConfigured, authError } = useFirebaseAuth();

  if (loading) {
    return (
      <main className="auth-shell">
        <section className="auth-card auth-loading">
          <span className="auth-card-kicker">Firebase authentication</span>
          <h1>Loading your session...</h1>
          <p>Checking the signed-in teacher account.</p>
        </section>
      </main>
    );
  }

  if (!user) {
    return <AuthScreen authConfigured={authConfigured} authError={authError} onSignIn={signIn} onSignUp={signUp} />;
  }

  return (
    <AppShell user={user} onSignOut={signOut}>
      {view === "home" && <DashboardView />}
      {view === "groups" && <PlaceholderView type="groups" />}
      {view === "library" && <PlaceholderView type="library" />}
      {view === "settings" && <PlaceholderView type="settings" />}
      {view === "empty" && <EmptyState />}
      {view === "list" && <AssignmentList />}
      {view === "create" && <AssignmentFormView />}
      {view === "paper" && <QuestionPaperView />}
    </AppShell>
  );
}
