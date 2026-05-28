"use client";

import { useEffect, useState, useMemo } from "react";
import { BookOpen, FileText, Library, Plus, ArrowRight, RefreshCw, GraduationCap } from "lucide-react";
import { useFirebaseAuth } from "@/lib/firebase";
import { useAssessmentStore } from "@/store/assessment-store";
import type { AssignmentRecord } from "@/types/assessment";

export function DashboardView() {
  const { setView, setCurrentAssignmentId, reset } = useAssessmentStore();
  const { user } = useFirebaseAuth();
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
      const response = await fetch(`${apiBase}/api/assignments`, {
        headers: user?.uid ? { "x-firebase-uid": user.uid } : undefined
      });
      if (!response.ok) throw new Error("Failed to load assignments");
      const data = (await response.json()) as AssignmentRecord[];
      setAssignments(data);
    } catch (loadError) {
      setAssignments([]);
      setError(loadError instanceof Error ? loadError.message : "Failed to load assignments");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [user?.uid]);

  // Compute metrics
  const totalAssignments = assignments.length;

  const subjectsMap = useMemo(() => {
    const map = new Map<string, number>();
    assignments.forEach((a) => {
      const sub = (a.subject || "General").trim();
      map.set(sub, (map.get(sub) || 0) + 1);
    });
    return map;
  }, [assignments]);

  const totalSubjects = subjectsMap.size;

  const recentAssignments = useMemo(() => {
    return [...assignments].slice(0, 3);
  }, [assignments]);

  const teacherName = user?.displayName?.split(" ")[0] || "Teacher";

  if (loading) {
    return (
      <section className="dashboard-container">
        <div className="dashboard-loading">
          <RefreshCw className="spinner" size={32} />
          <p>Loading your dashboard metrics...</p>
        </div>
        {styles}
      </section>
    );
  }

  if (error) {
    return (
      <section className="dashboard-container">
        <div className="dashboard-error">
          <h2>Failed to Load Dashboard Data</h2>
          <p>{error}</p>
          <button className="retry-btn" onClick={loadData}>
            <RefreshCw size={16} />
            Retry
          </button>
        </div>
        {styles}
      </section>
    );
  }

  return (
    <section className="dashboard-container">
      {/* Header Panel */}
      <header className="db-header">
        <div>
          <h1>Welcome back, {teacherName}!</h1>
          <p>Here is an overview of your classroom assessments and subject analytics.</p>
        </div>
        <div className="db-actions">
          <button className="primary-pill" onClick={reset}>
            <Plus size={18} />
            Create Assignment
          </button>
        </div>
      </header>

      {/* Metrics Cards Grid */}
      <div className="db-metrics-grid">
        <div className="metric-card card-blue">
          <div className="metric-content">
            <span className="metric-label">Total Assignments</span>
            <span className="metric-value">{totalAssignments}</span>
            <span className="metric-sub">Stored in your cloud database</span>
          </div>
          <div className="metric-icon">
            <FileText size={36} />
          </div>
        </div>

        <div className="metric-card card-orange">
          <div className="metric-content">
            <span className="metric-label">Subject Categories</span>
            <span className="metric-value">{totalSubjects}</span>
            <span className="metric-sub">Distinct topics currently covered</span>
          </div>
          <div className="metric-icon">
            <Library size={36} />
          </div>
        </div>
      </div>

      {/* Main Grid: Details */}
      <div className="db-main-layout">
        {/* Left Column: Recent Activity */}
        <div className="db-card recent-activity">
          <div className="db-card-header">
            <h2>Recent Activity</h2>
            <button className="text-link" onClick={() => setView("list")}>
              View All <ArrowRight size={14} />
            </button>
          </div>

          <div className="recent-list">
            {recentAssignments.length === 0 ? (
              <div className="empty-recent">
                <GraduationCap size={48} className="muted-icon" />
                <p>No assignments found. Start by creating a new assignment!</p>
              </div>
            ) : (
              recentAssignments.map((assignment) => (
                <article
                  key={assignment._id || assignment.title}
                  className="recent-item"
                  onClick={() => {
                    setCurrentAssignmentId(assignment._id);
                    setView("paper");
                  }}
                >
                  <div className="recent-details">
                    <h3>{assignment.title}</h3>
                    <div className="recent-meta">
                      <span>{assignment.subject}</span>
                      <span className="dot-divider">•</span>
                      <span>Class {assignment.className}</span>
                    </div>
                  </div>
                  <div className="recent-status-col">
                    <span className={`assignment-status ${assignment.status}`}>
                      {assignment.status}
                    </span>
                  </div>
                </article>
              ))
            )}
          </div>
        </div>

        {/* Right Column: Subjects list */}
        <div className="db-card subjects-breakdown">
          <div className="db-card-header">
            <h2>Subject Distribution</h2>
          </div>

          <div className="subjects-list">
            {subjectsMap.size === 0 ? (
              <div className="empty-subjects">
                <BookOpen size={48} className="muted-icon" />
                <p>No subject data available.</p>
              </div>
            ) : (
              Array.from(subjectsMap.entries()).map(([subject, count]) => (
                <div key={subject} className="subject-item">
                  <div className="subject-info">
                    <span className="subject-icon-bullet" />
                    <span className="subject-name">{subject}</span>
                  </div>
                  <span className="subject-badge">
                    {count} {count === 1 ? "assignment" : "assignments"}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {styles}
    </section>
  );
}

const styles = (
  <style>{`
    .dashboard-container {
      padding: 12px 10px 80px;
      animation: fadeIn 0.4s ease-out;
    }

    .dashboard-loading, .dashboard-error {
      min-height: 400px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      background: rgba(255, 255, 255, 0.8);
      border-radius: 20px;
      border: 1px solid #ececec;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.05);
      padding: 40px;
    }

    .dashboard-loading p {
      margin-top: 14px;
      color: #666;
      font-size: 15px;
    }

    .spinner {
      animation: spin 1.2s linear infinite;
      color: #ff6a3d;
    }

    .dashboard-error h2 {
      margin: 0 0 10px 0;
      color: #8b1710;
      font-size: 22px;
    }

    .dashboard-error p {
      color: #555;
      margin: 0 0 20px 0;
    }

    .retry-btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 10px 20px;
      background: #242424;
      color: #fff;
      border-radius: 20px;
      font-size: 14px;
      font-weight: 700;
      transition: background 0.2s;
    }

    .retry-btn:hover {
      background: #ff6a3d;
    }

    .db-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 20px;
      margin-bottom: 24px;
    }

    .db-header h1 {
      margin: 0;
      font-size: 28px;
      font-weight: 800;
      letter-spacing: -0.02em;
    }

    .db-header p {
      margin: 6px 0 0 0;
      color: #666;
      font-size: 15px;
    }

    .db-metrics-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 16px;
      margin-bottom: 24px;
    }

    .metric-card {
      position: relative;
      overflow: hidden;
      border-radius: 24px;
      padding: 28px 30px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.08);
      transition: transform 0.25s ease, box-shadow 0.25s ease;
      color: #fff;
    }

    .metric-card:hover {
      transform: translateY(-3px);
      box-shadow: 0 18px 44px rgba(0, 0, 0, 0.12);
    }

    .card-blue {
      background: linear-gradient(135deg, #1e3c72 0%, #2a5298 100%);
    }

    .card-orange {
      background: linear-gradient(135deg, #ff6a3d 0%, #e94b26 100%);
    }

    .metric-content {
      display: flex;
      flex-direction: column;
      z-index: 2;
    }

    .metric-label {
      font-size: 13px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      opacity: 0.85;
      margin-bottom: 6px;
    }

    .metric-value {
      font-size: 48px;
      font-weight: 900;
      line-height: 1;
      margin-bottom: 8px;
    }

    .metric-sub {
      font-size: 13px;
      opacity: 0.75;
    }

    .metric-icon {
      opacity: 0.25;
      z-index: 1;
      transform: scale(1.1);
      transition: transform 0.25s;
    }

    .metric-card:hover .metric-icon {
      transform: scale(1.2) rotate(5deg);
    }

    .db-main-layout {
      display: grid;
      grid-template-columns: 1.2fr 0.8fr;
      gap: 16px;
    }

    .db-card {
      background: rgba(255, 255, 255, 0.94);
      border: 1px solid #ececec;
      border-radius: 24px;
      padding: 24px 28px;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.04);
      display: flex;
      flex-direction: column;
    }

    .db-card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 20px;
    }

    .db-card-header h2 {
      margin: 0;
      font-size: 18px;
      font-weight: 800;
      color: #111;
    }

    .text-link {
      background: transparent;
      color: #ff6a3d;
      font-weight: 700;
      font-size: 13px;
      display: flex;
      align-items: center;
      gap: 6px;
      transition: gap 0.2s;
    }

    .text-link:hover {
      gap: 8px;
      color: #e94b26;
    }

    .recent-list, .subjects-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
      flex-grow: 1;
    }

    .recent-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #ffffff;
      border: 1px solid #f2f2f2;
      border-radius: 16px;
      padding: 16px 20px;
      cursor: pointer;
      transition: border-color 0.2s, transform 0.15s, box-shadow 0.15s;
    }

    .recent-item:hover {
      border-color: #ffd8cc;
      transform: translateX(2px);
      box-shadow: 0 4px 12px rgba(255, 106, 61, 0.05);
    }

    .recent-details h3 {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      color: #222;
    }

    .recent-meta {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      color: #777;
      margin-top: 4px;
    }

    .dot-divider {
      opacity: 0.5;
    }

    .recent-status-col {
      display: flex;
      align-items: center;
    }

    .recent-status-col .assignment-status {
      margin-top: 0;
    }

    .empty-recent, .empty-subjects {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      color: #888;
      padding: 40px 20px;
      flex-grow: 1;
    }

    .muted-icon {
      color: #d1d1d1;
      margin-bottom: 12px;
    }

    .subject-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #fafafa;
      border-radius: 14px;
      padding: 12px 18px;
    }

    .subject-info {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .subject-icon-bullet {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #ff6a3d;
    }

    .subject-name {
      font-weight: 700;
      color: #333;
      font-size: 14px;
    }

    .subject-badge {
      font-size: 12px;
      font-weight: 700;
      color: #555;
      background: #eaeaea;
      padding: 4px 10px;
      border-radius: 12px;
    }

    @keyframes fadeIn {
      from { opacity: 0; transform: translateY(4px); }
      to { opacity: 1; transform: translateY(0); }
    }

    @keyframes spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }

    @media (max-width: 900px) {
      .db-header {
        flex-direction: column;
        align-items: flex-start;
        gap: 12px;
      }
      .db-actions {
        width: 100%;
      }
      .db-actions button {
        width: 100%;
        justify-content: center;
      }
      .db-metrics-grid {
        grid-template-columns: 1fr;
      }
      .db-main-layout {
        grid-template-columns: 1fr;
      }
    }
  `}</style>
);
