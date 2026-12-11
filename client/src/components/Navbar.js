import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { getNotifications, markNotificationRead, markAllNotificationsRead } from '../services/api';
import { getSocket } from '../services/socket';
import { getCurrentUser, isAdminUser, isManagerUser } from '../utils/authRole';
import { getSavedTheme, toggleTheme, PALETTES, getSavedPalette, applyPalette } from '../utils/theme';
import {
  IconCalendar,
  IconBell,
  IconSun,
  IconMoon,
  IconAlertCircle,
  IconInfo
} from './AttendanceIcons';

const PAGE_METADATA = {
  '/dashboard':                    { title: 'Executive Overview',                  crumb: 'Overview' },
  '/employee/dashboard':           { title: 'My Workspace',                        crumb: 'Dashboard' },
  '/admin/dashboard':              { title: 'Organization Dashboard',              crumb: 'Admin Hub' },
  '/manager/dashboard':            { title: 'Department Manager Workspace',        crumb: 'Manager Hub' },
  '/manager/attendance':           { title: 'Department Attendance Management',    crumb: 'Attendance' },
  '/manager/notifications':        { title: 'Department Notifications',            crumb: 'Notifications' },
  '/manager/intelligence':         { title: 'Workforce Intelligence & ML',         crumb: 'Intelligence' },
  '/manager/reports':              { title: 'Manager Operational Reports',         crumb: 'Reports' },
  '/notifications':                { title: 'Notifications Center',                crumb: 'Notifications' },
  '/workday-timeline':             { title: 'Workday Timeline',                    crumb: 'Workday Timeline' },
  '/department-timeline':          { title: 'Department Workday Timeline',         crumb: 'Department Timeline' },
  '/employees':                    { title: 'Workforce Directory',                 crumb: 'Employees' },
  '/teams':                        { title: 'Teams & Departments',                 crumb: 'Teams' },
  '/tasks':                        { title: 'Tasks & Approvals Hub',               crumb: 'Tasks & Approvals' },
  '/projects':                     { title: 'Projects Workspace',                  crumb: 'Projects' },
  '/documents':                    { title: 'Work Documents',                      crumb: 'Documents' },
  '/onboarding':                   { title: 'Account Security & Onboarding',       crumb: 'Onboarding' },
  '/activity-monitor':             { title: 'Live Work Declarations',              crumb: 'Work Activity' },
  '/my-activity':                  { title: 'My Browser Activity',                 crumb: 'My Activity' },
  '/admin/activity-monitoring':    { title: 'Admin Activity & Email Monitoring',   crumb: 'Activity Logs' },
  '/manager/activity-monitoring':  { title: 'Department Activity Monitoring',      crumb: 'Activity Logs' },
  '/website-activity':             { title: 'Website Activity & Tab Monitoring',   crumb: 'Website Activity' },
  '/attendance':                   { title: 'Attendance & Login Hours',            crumb: 'Attendance' },
  '/leave':                        { title: 'Leave & Permission Management',       crumb: 'Leave & Permissions' },
  '/analytics':                    { title: 'Analytics & Reporting Hub',           crumb: 'Analytics & Reports' },
  '/ai-assistant':                 { title: 'AI Workforce Assistant',              crumb: 'AI Assistant' },
  '/workforce-agent':              { title: 'Agentic Workforce Operations',        crumb: 'Workforce Agent' },
  '/profile':                      { title: 'System Settings & Profile',           crumb: 'Settings' },
  '/add-employee':                 { title: 'Employee Onboarding',                 crumb: 'Onboard' },
};

function resolveNotifRoute(type) {
  switch (type) {
    case 'leave_application':
    case 'leave_status_update':
    case 'leave_cancellation':
    case 'permission_request':
    case 'permission_status_update':
      return '/leave';
    case 'task_assigned':
    case 'task_submitted':
    case 'task_review':
    case 'overdue_task_alert':
      return '/tasks';
    case 'document_access_request':
    case 'document_access_update':
      return '/documents';
    case 'admin_alert':
    case 'threshold_warning':
    case 'repeated_activity':
      return '/manager/activity-monitoring';
    default:
      return '/manager/notifications';
  }
}

const Navbar = ({ path, onToggleMobileMenu }) => {
  const navigate = useNavigate();
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [theme, setTheme] = useState(() => getSavedTheme());
  const [palette, setPalette] = useState(() => getSavedPalette());
  const user = getCurrentUser();
  const isAdmin = isAdminUser(user);
  const isManager = isManagerUser(user);

  const meta = path.startsWith('/department-timeline')
    ? PAGE_METADATA['/department-timeline']
    : (PAGE_METADATA[path] || { title: 'Overview', crumb: 'Dashboard' });
  const roleDisplay = isAdmin ? 'Admin' : isManager ? `${user.department || ''} Manager`.trim() : (user.role || 'Employee');

  const fetchNotifs = useCallback(async () => {
    try {
      const res = await getNotifications();
      if (Array.isArray(res.data)) {
        const mapped = res.data.map(n => ({
          id: n._id,
          text: n.emailSubject || n.emailBodyPreview || `${n.notificationType}: ${n.employeeName}`,
          time: new Date(n.sentAt || n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          read: !!n.read,
          type: n.notificationType,
          sev: n.notificationType?.includes('warning') || n.notificationType?.includes('alert') || n.notificationType?.includes('overdue') ? 'warning' : 'info'
        }));
        setNotifications(mapped);
        setUnreadCount(mapped.filter(n => !n.read).length);
      }
    } catch (err) {
      console.warn('Real-time notifications fetch notice:', err.message);
    }
  }, []);

  useEffect(() => {
    const onThemeChange = (e) => {
      if (e?.detail === 'dark' || e?.detail === 'light') {
        setTheme(e.detail);
      }
    };
    const onPaletteChange = (e) => {
      if (e?.detail) setPalette(e.detail);
    };
    window.addEventListener('swmi-theme-change', onThemeChange);
    window.addEventListener('swmi-palette-change', onPaletteChange);
    return () => {
      window.removeEventListener('swmi-theme-change', onThemeChange);
      window.removeEventListener('swmi-palette-change', onPaletteChange);
    };
  }, []);

  useEffect(() => {
    fetchNotifs();

    const socket = getSocket();
    const handleSync = () => fetchNotifs();
    window.addEventListener('swmi-notifications-updated', handleSync);

    if (socket) {
      const handleNewNotif = (notif) => {
        const item = {
          id: notif._id || String(Math.random()),
          text: notif.emailSubject || notif.emailBodyPreview || `${notif.notificationType}: ${notif.employeeName}`,
          time: 'Just now',
          read: false,
          type: notif.notificationType,
          sev: notif.notificationType?.includes('warning') || notif.notificationType?.includes('alert') ? 'warning' : 'info'
        };
        setNotifications(prev => [item, ...prev.slice(0, 24)]);
        setUnreadCount(c => c + 1);
      };

      socket.on('notification', handleNewNotif);
      return () => {
        socket.off('notification', handleNewNotif);
        window.removeEventListener('swmi-notifications-updated', handleSync);
      };
    }
    return () => window.removeEventListener('swmi-notifications-updated', handleSync);
  }, [fetchNotifs]);

  const handleOpenNotifItem = async (n) => {
    if (!n.read && n.id) {
      try {
        await markNotificationRead(n.id);
        setNotifications(prev => prev.map(x => x.id === n.id ? { ...x, read: true } : x));
        setUnreadCount(c => Math.max(0, c - 1));
        window.dispatchEvent(new Event('swmi-notifications-updated'));
      } catch {
        // ignore
      }
    }
    setNotifOpen(false);
    navigate(isManager ? resolveNotifRoute(n.type) : (n.type?.includes('leave') || n.type?.includes('permission') ? '/leave' : n.type?.includes('task') ? '/tasks' : '/notifications'));
  };

  const handleDismissAll = async () => {
    try {
      await markAllNotificationsRead();
      window.dispatchEvent(new Event('swmi-notifications-updated'));
    } catch (e) {
      console.warn('Mark all notifications read notice:', e.message);
    }
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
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
      <div className="topbar-left" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {onToggleMobileMenu && (
          <button
            type="button"
            className="mobile-menu-btn"
            onClick={onToggleMobileMenu}
            aria-label="Open navigation menu"
          >
            ☰
          </button>
        )}
        <div>
          <div className="topbar-breadcrumb">
            <span className="breadcrumb-root">SWMI</span>
            <span className="breadcrumb-sep">/</span>
            <span>{meta.crumb}</span>
          </div>
          <div className="topbar-title">{meta.title}</div>
        </div>
      </div>

      {/* Right Actions */}
      <div className="topbar-actions">
        <div className="live-badge">
          <span className="live-dot" />
          <span>MongoDB Live</span>
        </div>

        <div className="date-chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <IconCalendar size={14} color="#0ea5e9" />
          <span>{formattedDate}</span>
        </div>

        {/* Dashboard Color Theme Presets */}
        <div className="topbar-palette-dock" role="group" aria-label="Dashboard color themes">
          {PALETTES.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`palette-swatch-btn ${palette === p.id ? 'active' : ''}`}
              style={{ background: p.swatch }}
              onClick={() => applyPalette(p.id)}
              title={`Theme: ${p.label}`}
              aria-label={`Theme: ${p.label}`}
            />
          ))}
        </div>

        {/* Light / Dark Mode Toggle */}
        <button
          type="button"
          className="notif-btn"
          onClick={() => toggleTheme(theme)}
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label="Toggle color theme"
        >
          {theme === 'dark' ? <IconSun size={16} color="#f59e0b" /> : <IconMoon size={16} color="#6366f1" />}
        </button>

        {/* Notification Bell */}
        <div style={{ position: 'relative' }}>
          <button
            className="notif-btn"
            onClick={() => setNotifOpen(!notifOpen)}
            title="Notifications"
            type="button"
          >
            <IconBell size={16} color="#ef4444" />
            {unreadCount > 0 && <span className="notif-badge">{unreadCount}</span>}
          </button>

          {notifOpen && (
            <div className="notif-panel">
              <div className="notif-header">
                <span>Notifications ({unreadCount} unread)</span>
                <div style={{ display: 'flex', gap: 10 }}>
                  <span style={{ color: 'var(--blue-600)', fontSize: 11, cursor: 'pointer' }} onClick={handleDismissAll}>
                    Mark all read
                  </span>
                  <span
                    style={{ color: 'var(--text-secondary)', fontSize: 11, cursor: 'pointer' }}
                    onClick={() => { setNotifOpen(false); navigate(isManager ? '/manager/notifications' : '/notifications'); }}
                  >
                    View all
                  </span>
                </div>
              </div>
              {notifications.length === 0 ? (
                <div style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
                  No notifications recorded
                </div>
              ) : (
                notifications.slice(0, 8).map((n) => (
                  <div
                    key={n.id}
                    className="notif-item"
                    onClick={() => handleOpenNotifItem(n)}
                    style={{
                      cursor: 'pointer',
                      background: n.read ? 'transparent' : 'rgba(82,103,217,0.06)'
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', marginTop: 2 }}>
                      {n.sev === 'warning'
                        ? <IconAlertCircle size={15} color="#f59e0b" />
                        : <IconInfo size={15} color="#3b82f6" />}
                    </span>
                    <div style={{ flex: 1 }}>
                      <div style={{ color: 'var(--text-primary)', fontWeight: n.read ? 400 : 700, fontSize: 12 }}>
                        {n.text}
                      </div>
                      <div style={{ color: 'var(--text-muted)', fontSize: 10, marginTop: 2 }}>
                        {n.time} {n.read ? '· Read' : '· Unread'}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Profile Chip */}
        <div
          className="topbar-profile-chip"
          onClick={() => navigate('/profile')}
        >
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
            {user.name ? user.name.slice(0, 1).toUpperCase() : 'U'}
          </div>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>
            {user.name || 'User'}
          </span>
          <span style={{
            fontSize: 10.5,
            fontWeight: 600,
            padding: '2px 7px',
            borderRadius: 9999,
            background: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            color: 'var(--text-muted)'
          }}>
            {roleDisplay}
          </span>
        </div>
      </div>
    </header>
  );
};

export default Navbar;
