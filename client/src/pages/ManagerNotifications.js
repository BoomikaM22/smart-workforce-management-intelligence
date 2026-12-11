import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  getNotifications,
  getEmailDeliveryStatus,
  markNotificationRead,
  markAllNotificationsRead
} from '../services/api';

const TYPE_META = {
  leave_application: { label: 'Leave Request', route: '/leave?tab=approvals', icon: '🏖️' },
  leave_status_update: { label: 'Leave Update', route: '/leave', icon: '🏖️' },
  permission_request: { label: 'Permission Request', route: '/leave?tab=permissions', icon: '⏱️' },
  permission_status_update: { label: 'Permission Update', route: '/leave?tab=permissions', icon: '⏱️' },
  task_assigned: { label: 'Task Assigned', route: '/tasks', icon: '📋' },
  task_submitted: { label: 'Task Approval Needed', route: '/tasks?status=pending_approval', icon: '📝' },
  task_review: { label: 'Task Review', route: '/tasks', icon: '✅' },
  overdue_task_alert: { label: 'Overdue Task', route: '/tasks?status=overdue', icon: '⏰' },
  document_access_request: { label: 'Document Access', route: '/documents', icon: '📄' },
  document_access_update: { label: 'Document Update', route: '/documents', icon: '📄' },
  admin_alert: { label: 'Department Alert', route: '/manager/activity-monitoring', icon: '⚠️' },
  threshold_warning: { label: 'Activity Alert', route: '/manager/activity-monitoring', icon: '📡' }
};

const ManagerNotifications = () => {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [emailStatus, setEmailStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'unread'
  const [typeFilter, setTypeFilter] = useState('all');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [nRes, eRes] = await Promise.all([
        getNotifications({
          unreadOnly: statusFilter === 'unread' ? 'true' : undefined,
          type: typeFilter !== 'all' ? typeFilter : undefined
        }),
        getEmailDeliveryStatus().catch(() => ({ data: null }))
      ]);
      setItems(Array.isArray(nRes.data) ? nRes.data : []);
      setEmailStatus(eRes?.data || null);
    } catch (err) {
      toast.error('Failed to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleMarkRead = async (id) => {
    try {
      await markNotificationRead(id);
      setItems(prev => prev.map(n => n._id === id ? { ...n, read: true } : n));
      window.dispatchEvent(new Event('swmi-notifications-updated'));
    } catch (err) {
      toast.error('Unable to mark notification as read.');
    }
  };

  const handleMarkAll = async () => {
    try {
      await markAllNotificationsRead();
      setItems(prev => prev.map(n => ({ ...n, read: true })));
      window.dispatchEvent(new Event('swmi-notifications-updated'));
      toast.success('All notifications marked as read.');
    } catch (err) {
      toast.error('Failed to mark all as read.');
    }
  };

  const unreadCount = items.filter(n => !n.read).length;

  return (
    <div style={{ maxWidth: 1080, margin: '0 auto' }}>
      <div className="ds-page-header">
        <div>
          <h1 className="ds-page-title">Notifications &amp; Department Alerts</h1>
          <p className="ds-page-subtitle">
            Leave requests, permissions, task approvals, document access requests, and department alerts ({unreadCount} unread)
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn-secondary" onClick={loadData}>🔄 Refresh</button>
          <button type="button" className="btn-primary" onClick={handleMarkAll} disabled={unreadCount === 0}>
            ✓ Mark All as Read
          </button>
        </div>
      </div>

      {emailStatus && (
        <div className="ds-card" style={{
          marginBottom: 16,
          padding: '12px 16px',
          background: emailStatus.smtpConfigured ? '#eef9f4' : '#fdf8ec',
          borderColor: emailStatus.smtpConfigured ? '#bce6d4' : '#f5dfb3',
          fontSize: 12.5
        }}>
          <strong>Email Delivery Status:</strong>{' '}
          {emailStatus.smtpConfigured
            ? `SMTP configured and active (${emailStatus.sent} sent).`
            : 'SMTP email delivery is not configured on this environment. All notifications are delivered and tracked in-app without simulated email dispatch.'}
        </div>
      )}

      {/* Filter Bar */}
      <div className="ds-card" style={{ marginBottom: 16, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={statusFilter === 'all' ? 'btn-primary' : 'btn-secondary'}
          style={{ padding: '6px 12px', fontSize: 12 }}
        >
          All ({items.length})
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('unread')}
          className={statusFilter === 'unread' ? 'btn-primary' : 'btn-secondary'}
          style={{ padding: '6px 12px', fontSize: 12 }}
        >
          Unread ({unreadCount})
        </button>

        <select
          className="form-input"
          value={typeFilter}
          onChange={e => setTypeFilter(e.target.value)}
          style={{ width: 'auto', padding: '6px 12px', fontSize: 12.5 }}
        >
          <option value="all">All Event Types</option>
          <option value="leave_application">New Leave Requests</option>
          <option value="permission_request">Permission Requests</option>
          <option value="task_submitted">Task Submissions</option>
          <option value="overdue_task_alert">Overdue Tasks</option>
          <option value="document_access_request">Document Access Requests</option>
          <option value="admin_alert">Department Alerts</option>
        </select>
      </div>

      <div className="ds-card" style={{ padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>Loading notifications...</div>
        ) : items.length === 0 ? (
          <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)' }}>
            No notifications match your current filter.
          </div>
        ) : (
          <div>
            {items.map(n => {
              const meta = TYPE_META[n.notificationType] || { label: n.notificationType, route: null, icon: '🔔' };
              return (
                <div
                  key={n._id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 14,
                    padding: '14px 18px',
                    borderBottom: '1px solid var(--border)',
                    background: n.read ? '#ffffff' : 'rgba(82,103,217,0.04)'
                  }}
                >
                  <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flex: 1 }}>
                    <span style={{ fontSize: 20 }}>{meta.icon}</span>
                    <div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 13.5, color: 'var(--text-primary)' }}>
                          {n.emailSubject || `${meta.label} — ${n.employeeName}`}
                        </strong>
                        {!n.read && (
                          <span className="ds-badge" style={{ background: '#5267d9', color: '#ffffff' }}>Unread</span>
                        )}
                        <span className="ds-badge" style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}>
                          {meta.label}
                        </span>
                      </div>
                      {n.emailBodyPreview && (
                        <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                          {n.emailBodyPreview}
                        </div>
                      )}
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                        {n.employeeName} · {n.department || 'General'} · {new Date(n.sentAt || n.createdAt).toLocaleString()}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                    {meta.route && (
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '5px 10px', fontSize: 12 }}
                        onClick={() => {
                          if (!n.read) handleMarkRead(n._id);
                          navigate(meta.route);
                        }}
                      >
                        Open →
                      </button>
                    )}
                    {!n.read && (
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ padding: '5px 10px', fontSize: 12 }}
                        onClick={() => handleMarkRead(n._id)}
                      >
                        Mark Read
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default ManagerNotifications;
