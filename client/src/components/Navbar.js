import React, { useState } from 'react';

const PAGE_METADATA = {
  '/dashboard':        { title: 'Executive Overview',        crumb: 'Overview' },
  '/employees':        { title: 'Workforce Directory',       crumb: 'Employees' },
  '/teams':            { title: 'Teams & Departments',       crumb: 'Teams' },
  '/tasks':            { title: 'Tasks & Projects Hub',       crumb: 'Tasks & Projects' },
  '/activity-monitor': { title: 'Live Work Declarations',    crumb: 'Work Activity' },
  '/website-activity': { title: 'Website Activity & Tab Monitoring', crumb: 'Website Activity' },
  '/attendance':       { title: 'Attendance & Login Hours',  crumb: 'Attendance' },
  '/leave':            { title: 'Leave & Absence Management', crumb: 'Leave Management' },
  '/analytics':        { title: 'Analytics & Reporting Hub',  crumb: 'Analytics & Reports' },
  '/profile':          { title: 'System Settings & Profile', crumb: 'Settings' },
  '/add-employee':     { title: 'Employee Onboarding',       crumb: 'Onboard' },
};

const NOTIFICATIONS = [
  { id: 1, text: 'Gryzzly v2 ingestion verified: 4.45M declarations indexed', time: '10m ago', sev: 'info' },
  { id: 2, text: 'Team cad594d3 logged 3.05M total work hours', time: '1h ago', sev: 'success' },
  { id: 3, text: 'Daily activity sync completed with zero orphan records', time: '3h ago', sev: 'info' },
  { id: 4, text: 'System backup verified on MongoDB localhost:27017', time: '6h ago', sev: 'info' },
];

const Navbar = ({ path }) => {
  const [notifOpen, setNotifOpen] = useState(false);
  const user = JSON.parse(localStorage.getItem('emp_user') || '{}');
  const meta = PAGE_METADATA[path] || { title: 'Overview', crumb: 'Dashboard' };

  const formattedDate = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });

  return (
    <header className="topbar">
      {/* Title & Breadcrumb */}
      <div className="topbar-left">
        <div>
          <div className="topbar-breadcrumb">
            <span className="breadcrumb-root">EmpMonitor</span>
            <span className="breadcrumb-sep">/</span>
            <span>{meta.crumb}</span>
          </div>
          <div className="topbar-title">{meta.title}</div>
        </div>
      </div>

      {/* Global Search */}
      <div className="topbar-search">
        <span className="search-icon">🔍</span>
        <input
          type="text"
          placeholder="Search employees, tasks, teams..."
          aria-label="Global search"
        />
        <span className="search-shortcut">⌘K</span>
      </div>

      {/* Right Actions */}
      <div className="topbar-actions">
        {/* Live Status Badge */}
        <div className="live-badge">
          <span className="live-dot" />
          <span>MongoDB Live</span>
        </div>

        {/* Current Date */}
        <div className="date-chip">
          📅 {formattedDate}
        </div>

        {/* Notification Bell */}
        <div style={{ position: 'relative' }}>
          <button
            className="notif-btn"
            onClick={() => setNotifOpen(!notifOpen)}
            title="Notifications"
            type="button"
          >
            🔔
            <span className="notif-badge">4</span>
          </button>

          {notifOpen && (
            <div className="notif-panel">
              <div className="notif-header">
                <span>System Notifications</span>
                <span style={{ color: 'var(--blue-600)', fontSize: 11, cursor: 'pointer' }} onClick={() => setNotifOpen(false)}>
                  Dismiss all
                </span>
              </div>
              {NOTIFICATIONS.map((n) => (
                <div key={n.id} className="notif-item">
                  <span style={{ fontSize: 14 }}>
                    {n.sev === 'success' ? '✅' : 'ℹ️'}
                  </span>
                  <div style={{ flex: 1 }}>
                    <div style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
                      {n.text}
                    </div>
                    <div style={{ color: 'var(--text-muted)', fontSize: 10, marginTop: 2 }}>
                      {n.time}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Admin Profile Chip */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '4px 8px 4px 4px',
          borderRadius: 20,
          background: 'var(--bg-elevated)',
          border: '1px solid var(--border)'
        }}>
          <div style={{
            width: 28,
            height: 28,
            borderRadius: '50%',
            background: 'var(--blue-500)',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 700,
            fontSize: 11
          }}>
            {user.name ? user.name.slice(0, 1).toUpperCase() : 'A'}
          </div>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>
            {user.name || 'Admin'}
          </span>
        </div>
      </div>
    </header>
  );
};

export default Navbar;
