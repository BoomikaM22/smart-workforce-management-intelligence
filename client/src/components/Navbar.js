import React, { useState, useEffect, useCallback } from 'react';
import { getNotifications, markAllNotificationsRead } from '../services/api';
import { getSocket } from '../services/socket';

const PAGE_METADATA = {
  '/dashboard':        { title: 'Executive Overview',        crumb: 'Overview' },
  '/manager/dashboard': { title: 'Department Manager Workspace', crumb: 'Manager Hub' },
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

const Navbar = ({ path }) => {
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const user = JSON.parse(localStorage.getItem('emp_user') || '{}');
  const meta = PAGE_METADATA[path] || { title: 'Overview', crumb: 'Dashboard' };

  const fetchNotifs = useCallback(async () => {
    try {
      const res = await getNotifications();
      if (Array.isArray(res.data)) {
        const mapped = res.data.map(n => ({
          id: n._id || Math.random(),
          text: n.emailSubject || n.emailBodyPreview || `${n.notificationType}: ${n.employeeName}`,
          time: new Date(n.sentAt || n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          sev: n.notificationType?.includes('warning') || n.notificationType?.includes('alert') ? 'warning' : 'info'
        }));
        setNotifications(mapped);
        setUnreadCount(mapped.length);
      }
    } catch (err) {
      console.warn('Real-time notifications fetch notice:', err.message);
    }
  }, []);

  useEffect(() => {
    fetchNotifs();

    const socket = getSocket();
    if (socket) {
      const handleNewNotif = (notif) => {
        const item = {
          id: notif._id || Math.random(),
          text: notif.emailSubject || notif.emailBodyPreview || `${notif.notificationType}: ${notif.employeeName}`,
          time: 'Just now',
          sev: notif.notificationType?.includes('warning') || notif.notificationType?.includes('alert') ? 'warning' : 'info'
        };
        setNotifications(prev => [item, ...prev.slice(0, 24)]);
        setUnreadCount(c => c + 1);
      };

      socket.on('notification', handleNewNotif);
      return () => {
        socket.off('notification', handleNewNotif);
      };
    }
  }, [fetchNotifs]);

  const handleDismissAll = async () => {
    try {
      await markAllNotificationsRead();
    } catch (e) {
      console.warn('Mark all notifications read notice:', e.message);
    }
    setNotifications([]);
    setUnreadCount(0);
    setNotifOpen(false);
  };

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
            onClick={() => {
              setNotifOpen(!notifOpen);
              if (!notifOpen) setUnreadCount(0);
            }}
            title="Notifications"
            type="button"
          >
            🔔
            {unreadCount > 0 && <span className="notif-badge">{unreadCount}</span>}
          </button>

          {notifOpen && (
            <div className="notif-panel">
              <div className="notif-header">
                <span>System Notifications ({notifications.length})</span>
                <span style={{ color: 'var(--blue-600)', fontSize: 11, cursor: 'pointer' }} onClick={handleDismissAll}>
                  Dismiss all
                </span>
              </div>
              {notifications.length === 0 ? (
                <div style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
                  No active notifications
                </div>
              ) : (
                notifications.slice(0, 8).map((n) => (
                  <div key={n.id} className="notif-item">
                    <span style={{ fontSize: 14 }}>
                      {n.sev === 'warning' ? '⚠️' : n.sev === 'success' ? '✅' : 'ℹ️'}
                    </span>
                    <div style={{ flex: 1 }}>
                      <div style={{ color: 'var(--text-primary)', fontWeight: 500, fontSize: 12 }}>
                        {n.text}
                      </div>
                      <div style={{ color: 'var(--text-muted)', fontSize: 10, marginTop: 2 }}>
                        {n.time}
                      </div>
                    </div>
                  </div>
                ))
              )}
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
            {user.name || 'User'}
          </span>
        </div>
      </div>
    </header>
  );
};

export default Navbar;
