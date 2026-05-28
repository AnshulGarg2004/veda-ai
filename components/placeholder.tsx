"use client";

import { Boxes, Library, Settings, ArrowLeft } from "lucide-react";
import { useAssessmentStore } from "@/store/assessment-store";

type PlaceholderType = "groups" | "library" | "settings";

const configs = {
  groups: {
    title: "My Groups",
    desc: "Manage your student classes, assign group projects, and track cohort progress in one central location.",
    icon: Boxes,
    color: "#ff6a3d"
  },
  library: {
    title: "My Library",
    desc: "Save and search your past assessments, rubrics, and educational content in a searchable, cataloged library.",
    icon: Library,
    color: "#2a5298"
  },
  settings: {
    title: "Settings",
    desc: "Manage your teacher profile details, api connections, default school branding, and notification preferences.",
    icon: Settings,
    color: "#4a5568"
  }
};

export function PlaceholderView({ type }: { type: PlaceholderType }) {
  const setView = useAssessmentStore((state) => state.setView);
  const config = configs[type] || configs.groups;
  const Icon = config.icon;

  return (
    <section className="placeholder-container">
      <div className="placeholder-card">
        <div className="glow-effect" style={{ "--glow-color": config.color } as React.CSSProperties} />
        <div className="icon-wrapper" style={{ backgroundColor: config.color }}>
          <Icon size={44} color="#fff" />
        </div>
        <h1>{config.title}</h1>
          <p className="count">You have 0 {type === "groups" ? "groups" : "libraries"}.</p>
        <div className="badge">Coming Soon</div>
        <p>{config.desc}</p>
        <button className="back-home-btn" onClick={() => setView("home")}>
          <ArrowLeft size={16} />
          Back to Dashboard
        </button>
      </div>

      <style>{`
        .placeholder-container {
          min-height: calc(100vh - 120px);
          display: grid;
          place-content: center;
          padding: 40px 20px;
          animation: fadeIn 0.4s ease-out;
        }

        .placeholder-card {
          position: relative;
          background: rgba(255, 255, 255, 0.94);
          border: 1px solid #ececec;
          border-radius: 28px;
          padding: 48px 40px;
          max-width: 460px;
          text-align: center;
          box-shadow: 0 16px 44px rgba(0, 0, 0, 0.06);
          display: flex;
          flex-direction: column;
          align-items: center;
          overflow: hidden;
        }

        .glow-effect {
          position: absolute;
          top: -120px;
          width: 250px;
          height: 250px;
          border-radius: 50%;
          background: var(--glow-color);
          filter: blur(80px);
          opacity: 0.12;
          z-index: 1;
        }

        .icon-wrapper {
          width: 88px;
          height: 88px;
          border-radius: 24px;
          display: grid;
          place-items: center;
          margin-bottom: 24px;
          box-shadow: 0 12px 28px rgba(0, 0, 0, 0.1);
          z-index: 2;
        }

        .placeholder-card h1 {
          margin: 0 0 10px 0;
          font-size: 24px;
          font-weight: 800;
          color: #111;
          z-index: 2;
        }

        .badge {
          display: inline-block;
          font-size: 11px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.08em;
          color: #ff6a3d;
          background: #ffebe5;
          padding: 4px 12px;
          border-radius: 12px;
          margin-bottom: 18px;
          z-index: 2;
        }

        .placeholder-card p {
          color: #666;
          line-height: 1.5;
          font-size: 14px;
          margin: 0 0 28px 0;
          z-index: 2;
        }

        .back-home-btn {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 12px 24px;
          background: #1e1e1e;
          color: #fff;
          border-radius: 24px;
          font-size: 14px;
          font-weight: 700;
          transition: background 0.2s, transform 0.1s;
          z-index: 2;
        }

        .back-home-btn:hover {
          background: #ff6a3d;
          transform: translateY(-1px);
        }

        .back-home-btn:active {
          transform: translateY(0);
        }

        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </section>
  );
}
