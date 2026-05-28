"use client";

import { FormEvent, useState } from "react";
import { ArrowRight, CheckCircle2, Lock, Sparkles } from "lucide-react";

type AuthMode = "sign-in" | "sign-up";

type AuthScreenProps = {
  authConfigured: boolean;
  authError: string | null;
  onSignIn: (email: string, password: string) => Promise<void>;
  onSignUp: (email: string, password: string, displayName?: string) => Promise<void>;
};

export function AuthScreen({ authConfigured, authError, onSignIn, onSignUp }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>("sign-in");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(authError);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError(null);

    try {
      if (mode === "sign-up") {
        await onSignUp(email.trim(), password, displayName.trim() || undefined);
      } else {
        await onSignIn(email.trim(), password);
      }
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to authenticate with Firebase.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-shell">
      <section className="auth-hero">
        <div className="auth-badge">
          <Sparkles size={16} />
          Firebase authentication
        </div>
        <h1>Sign in to manage assignments with your real account.</h1>
        <p>
          The dashboard now uses Firebase login and logout, so the UI shows the signed-in teacher instead of placeholder names.
        </p>
        <ul className="auth-points">
          <li>
            <CheckCircle2 size={16} />
            Email and password sign-in
          </li>
          <li>
            <CheckCircle2 size={16} />
            Session persists through refreshes
          </li>
          <li>
            <CheckCircle2 size={16} />
            Logout is available from the dashboard
          </li>
        </ul>
      </section>

      <section className="auth-card">
        <div className="auth-card-head">
          <div>
            <span className="auth-card-kicker">Teacher access</span>
            <h2>{mode === "sign-in" ? "Welcome back" : "Create your account"}</h2>
          </div>
          <div className="auth-lock">
            <Lock size={16} />
          </div>
        </div>

        {(authError || !authConfigured) && <div className="auth-warning">{authError}</div>}

        <form className="auth-form" onSubmit={submit}>
          {mode === "sign-up" && (
            <label className="auth-field">
              <span>Name</span>
              <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Your display name" />
            </label>
          )}

          <label className="auth-field">
            <span>Email</span>
            <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="teacher@school.edu" required />
          </label>

          <label className="auth-field">
            <span>Password</span>
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" required />
          </label>

          <button className="auth-submit" type="submit" disabled={loading || !authConfigured}>
            {loading ? "Signing in..." : mode === "sign-in" ? "Sign in" : "Create account"}
            <ArrowRight size={16} />
          </button>
        </form>

        <button className="auth-switch" type="button" onClick={() => setMode(mode === "sign-in" ? "sign-up" : "sign-in")}>
          {mode === "sign-in" ? "Need an account? Create one" : "Already have an account? Sign in"}
        </button>
      </section>
    </main>
  );
}