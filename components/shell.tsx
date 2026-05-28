"use client";

import { Bell, BookOpen, Boxes, FileText, Home, Library, Menu, Plus, Settings, Sparkles, Wand2 } from "lucide-react";
import { useAssessmentStore } from "@/store/assessment-store";
import { useEffect, useState } from "react";

type ShellUser = {
  displayName?: string | null;
  email?: string | null;
  photoURL?: string | null;
};

const navItems = [
  { label: "Home", icon: Home },
  { label: "My Groups", icon: Boxes },
  { label: "Assignments", icon: FileText },
  { label: "AI Teacher's Toolkit", icon: BookOpen },
  { label: "My Library", icon: Library }
];

export function AppShell({
  children,
  user,
  onSignOut
}: {
  children: React.ReactNode;
  user: ShellUser;
  onSignOut: () => Promise<void> | void;
}) {
  const { view, setView, reset } = useAssessmentStore();
  const [health, setHealth] = useState<{ redis?: boolean; bullmq?: boolean; mongo?: boolean; workerAlive?: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

    async function fetchHealth() {
      try {
        const res = await fetch(`${apiBase}/health`);
        if (!res.ok) throw new Error("health check failed");
        const data = await res.json();
        if (active) setHealth({ redis: !!data.redis, bullmq: !!data.bullmq, mongo: !!data.mongo, workerAlive: !!data.workerAlive });
      } catch {
        if (active) setHealth({ redis: false, bullmq: false, mongo: false });
      }
    }

    fetchHealth();
    const id = setInterval(fetchHealth, 5000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  const userLabel = user.displayName?.trim() || user.email || "Signed-in teacher";
  const avatarText = getAvatarText(userLabel);

  function handleNav(label: string) {
    switch (label) {
      case "Home":
        setView("home");
        break;
      case "My Groups":
        setView("groups");
        break;
      case "Assignments":
        setView("list");
        break;
      case "AI Teacher's Toolkit":
        // open the Create view (toolkit)
        setView("create");
        break;
      case "My Library":
        setView("library");
        break;
      case "Settings":
        setView("settings");
        break;
      default:
        setView("home");
    }
  }

  function handleBack() {
    if (view === "paper") return setView("list");
    if (view === "create") return setView("list");
    setView("home");
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="logo-mark">V</span>
          <span>VedaAI</span>
        </div>
        <button className="create-cta" onClick={reset}>
          <Sparkles size={15} />
          {view === "paper" ? "AI Teacher's Toolkit" : "Create Assignment"}
        </button>
        <nav className="side-nav" aria-label="Primary">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              (item.label === "Home" && view === "home") ||
              (item.label === "My Groups" && view === "groups") ||
              (item.label === "Assignments" && (view === "list" || view === "empty")) ||
              (item.label === "AI Teacher's Toolkit" && (view === "create" || view === "paper")) ||
              (item.label === "My Library" && view === "library");
            return (
              <button
                className={active ? "nav-item active" : "nav-item"}
                key={item.label}
                onClick={() => handleNav(item.label)}
              >
                <Icon size={16} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="sidebar-footer">
          <button className={view === "settings" ? "nav-item active" : "nav-item"} onClick={() => handleNav("Settings")}>
            <Settings size={16} />
            <span>Settings</span>
          </button>
          <div className="school-card account-card">
            <div className="avatar">{avatarText}</div>
          </div>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar">
          <button className="round-icon" aria-label="Back" onClick={handleBack}>
            <span>←</span>
          </button>
          <div className="crumb">
            <Boxes size={17} />
            <span>{view === "create" ? "Create New" : view === "paper" ? "Create New" : "Assignment"}</span>
          </div>
          <div className="top-actions">
            <div className="health-indicator" title={health ? `Redis: ${health.redis ? "online" : "offline"}, Worker: ${health.workerAlive ? "online" : "offline"}` : "Checking..."}>
              <span className={`dot ${health && health.workerAlive ? "online" : "offline"}`} />
            </div>
            <button className="round-icon alert" aria-label="Notifications">
              <Bell size={18} />
            </button>
            <div className="avatar small" onClick={() => handleNav("Settings")}>{avatarText}</div>
            <strong onClick={() => handleNav("Settings")}>{userLabel}</strong>
            <button className="logout-button" onClick={onSignOut}>
              Logout
            </button>
            <Menu className="mobile-menu" size={20} />
          </div>
        </header>
        {children}
      </section>

      <nav className="bottom-nav" aria-label="Mobile primary">
        {navItems.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const active =
            (item.label === "Home" && view === "home") ||
            (item.label === "My Groups" && view === "groups") ||
            (item.label === "Assignments" && (view === "list" || view === "empty")) ||
            (item.label === "AI Teacher's Toolkit" && (view === "create" || view === "paper"));
          return (
            <button key={item.label} className={active ? "bottom-item active" : "bottom-item"} onClick={() => handleNav(item.label)}>
              <Icon size={16} />
              <span>{item.label.replace("AI Teacher's Toolkit", "AI Toolkit")}</span>
            </button>
          );
        })}
      </nav>

      {view === "list" && (
        <button className="floating-add" onClick={reset} aria-label="Create assignment">
          <Plus size={23} />
        </button>
      )}
      {view !== "create" && view !== "paper" && (
        <button className="floating-create" onClick={reset}>
          <Wand2 size={16} />
          Create Assignment
        </button>
      )}
    </main>
  );
}

function getAvatarText(label: string) {
  const words = label.split(/\s+/).filter(Boolean).slice(0, 2);

  if (words.length === 0) return "VA";

  return words.map((word) => word[0]?.toUpperCase() || "").join("").slice(0, 2) || "VA";
}
