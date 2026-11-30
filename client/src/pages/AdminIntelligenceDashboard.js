import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip
} from 'recharts';
import { getAdminOverview } from '../services/api';
import StatCard from '../components/ui/StatCard';
import SectionCard from '../components/ui/SectionCard';
import ChartCard from '../components/ui/ChartCard';
import DataTable from '../components/ui/DataTable';
import StatusBadge from '../components/ui/StatusBadge';
import { LoadingState, ErrorState, EmptyState } from '../components/ui/StateFeedback';

const AdminIntelligenceDashboard = () => {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAdminOverview();
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load real-time admin overview from backend.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  if (loading) return <LoadingState message="Aggregating live enterprise workforce telemetry..." />;
  if (error) return <ErrorState message={error} onRetry={fetchOverview} />;
  if (!data) return <EmptyState message="No administrative telemetry available." />;

  const {
    workforce = {},
    attendance = {},
    tasks = {},
    departments = [],
    workloadDistribution = [],
    leaves = {},
    aiInsights = {},
    notifications = {},
    auditSummary = []
  } = data;

  const deptColumns = [
    { key: 'department', label: 'Department', render: r => <strong>{r.department}</strong> },
    { key: 'headcount', label: 'Headcount', align: 'right', render: r => r.headcount.toLocaleString() },
    { key: 'activeCount', label: 'Active', align: 'right', render: r => r.activeCount.toLocaleString() },
    {
      key: 'avgProductivity',
      label: 'Avg Productivity',
      align: 'right',
      render: r => (
        <StatusBadge variant={r.avgProductivity >= 70 ? 'success' : r.avgProductivity >= 40 ? 'info' : 'warning'}>
          {r.avgProductivity}/100
        </StatusBadge>
      )
    },
    { key: 'tasksDone', label: 'Tasks Done', align: 'right', render: r => r.tasksDone.toLocaleString() },
    { key: 'completionRatePct', label: 'Completion', align: 'right', render: r => `${r.completionRatePct}%` }
  ];

  return (
    <div>
      <div className="ds-page-header">
        <div>
          <h1 className="ds-page-title">Enterprise Administration & Intelligence</h1>
          <p className="ds-page-subtitle">
            Live MongoDB workforce overview · Generated {data.generatedAt ? new Date(data.generatedAt).toLocaleString() : 'now'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="ds-btn"
            onClick={() => navigate('/ai-assistant')}
            style={{
              padding: '9px 16px',
              borderRadius: 8,
              border: 'none',
              background: '#2563eb',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer'
            }}
          >
            🤖 Open AI Assistant
          </button>
          <button
            type="button"
            className="ds-btn"
            onClick={fetchOverview}
            style={{
              padding: '9px 14px',
              borderRadius: 8,
              border: '1px solid var(--border, #cbd5e1)',
              background: '#ffffff',
              color: 'var(--text-primary, #0f172a)',
              fontWeight: 600,
              fontSize: 13,
              cursor: 'pointer'
            }}
          >
            ↻ Refresh Live Data
          </button>
        </div>
      </div>

      {/* Workforce & Task KPI Row */}
      <div className="ds-grid-4" style={{ marginBottom: 20 }}>
        <StatCard
          label="Total Workforce"
          value={workforce.totalEmployees ?? 0}
          subtitle={`${(workforce.activeEmployees ?? 0).toLocaleString()} active · ${(workforce.onBreak ?? workforce.breakEmployees ?? 0).toLocaleString()} break`}
          tone="blue"
        />
        <StatCard
          label="Avg Productivity"
          value={`${workforce.avgProductivityScore ?? 0}/100`}
          subtitle={`${(workforce.inactiveEmployees ?? 0).toLocaleString()} inactive · ${(workforce.disabledEmployees ?? 0).toLocaleString()} disabled`}
          tone="green"
        />
        <StatCard
          label="Task Completion"
          value={`${tasks.completionRatePct ?? 0}%`}
          subtitle={`${(tasks.completedTasks ?? 0).toLocaleString()} of ${(tasks.totalTasks ?? 0).toLocaleString()} tasks · ${(tasks.overdueTasks ?? 0).toLocaleString()} overdue`}
          tone="purple"
        />
        <StatCard
          label="Today Attendance & Leaves"
          value={`${attendance.todayPresent ?? 0} Present`}
          subtitle={`${attendance.todayLate ?? 0} late · ${leaves.Pending ?? 0} pending leaves`}
          tone="amber"
        />
      </div>

      {/* AI Insights & Notifications */}
      <div className="ds-grid-2" style={{ marginBottom: 20 }}>
        <SectionCard
          title="🤖 AI Workforce Insights"
          subtitle={`Provider: ${aiInsights.provider || 'grounded-local'} · Grounded in live database aggregations`}
          action={
            <StatusBadge variant={aiInsights.externalConfigured ? 'success' : 'info'}>
              {aiInsights.externalConfigured ? 'External LLM Active' : 'Grounded Local Engine'}
            </StatusBadge>
          }
        >
          {aiInsights.items && aiInsights.items.length > 0 ? (
            <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
              {aiInsights.items.map((item, idx) => (
                <li key={idx} style={{ color: 'var(--text-primary, #0f172a)', lineHeight: 1.5 }}>{item}</li>
              ))}
            </ul>
          ) : (
            <EmptyState message="No operational insights generated yet." />
          )}
        </SectionCard>

        <SectionCard
          title="🔔 Notifications & System Alerts"
          subtitle={`${notifications.unreadCount ?? 0} unread alert(s)`}
          action={
            <StatusBadge variant={(notifications.unreadCount ?? 0) > 0 ? 'warning' : 'success'}>
              {notifications.unreadCount ?? 0} Unread
            </StatusBadge>
          }
        >
          {notifications.recent && notifications.recent.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {notifications.recent.slice(0, 5).map((n) => (
                <div key={n._id} style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: n.read ? '#f8fafc' : '#eff6ff',
                  border: '1px solid #e2e8f0',
                  fontSize: 12
                }}>
                  <div style={{ fontWeight: 700, color: '#0f172a' }}>{n.title || n.type || 'Notification'}</div>
                  <div style={{ color: '#475569', marginTop: 2 }}>{n.message}</div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState message="No recent notifications recorded." />
          )}
        </SectionCard>
      </div>

      {/* Charts: 7-Day Attendance Trend + Workload Distribution */}
      <div className="ds-grid-2" style={{ marginBottom: 20 }}>
        <ChartCard
          title="7-Day Attendance Trend"
          subtitle="Daily check-ins and late arrivals"
          hasData={Array.isArray(attendance.recent7Days) && attendance.recent7Days.length > 0}
        >
          <AreaChart data={attendance.recent7Days || []}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="date" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip />
            <Area type="monotone" dataKey="present" name="Present" stroke="#2563eb" fill="#bfdbfe" />
            <Area type="monotone" dataKey="late" name="Late" stroke="#d97706" fill="#fde68a" />
          </AreaChart>
        </ChartCard>

        <ChartCard
          title="Active Workload Distribution"
          subtitle="Employees grouped by active pending/in-progress/overdue tasks"
          hasData={workloadDistribution.length > 0}
          emptyMessage="No active assigned tasks to bucket."
        >
          <BarChart data={workloadDistribution}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip />
            <Bar dataKey="employees" name="Employees" fill="#7c3aed" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ChartCard>
      </div>

      {/* Leave Analytics & Task Priority Breakdown */}
      <div className="ds-grid-2" style={{ marginBottom: 20 }}>
        <SectionCard title="🏖️ Leave Analytics" subtitle="Live leave status and category counts">
          <div className="ds-grid-3" style={{ marginBottom: 12 }}>
            <div style={{ padding: 10, borderRadius: 8, background: '#fffbeb', border: '1px solid #fde68a' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#92400e' }}>PENDING</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#b45309' }}>{leaves.Pending ?? 0}</div>
            </div>
            <div style={{ padding: 10, borderRadius: 8, background: '#ecfdf5', border: '1px solid #a7f3d0' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#065f46' }}>APPROVED</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#047857' }}>{leaves.Approved ?? 0}</div>
            </div>
            <div style={{ padding: 10, borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#991b1b' }}>REJECTED</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#b91c1c' }}>{leaves.Rejected ?? 0}</div>
            </div>
          </div>
          {Array.isArray(leaves.byType) && leaves.byType.length > 0 && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {leaves.byType.map((lt) => (
                <StatusBadge key={lt.type} variant="neutral">
                  {lt.type}: {lt.count}
                </StatusBadge>
              ))}
            </div>
          )}
        </SectionCard>

        <ChartCard
          title="Task Priority Distribution"
          subtitle="Total tasks by priority level"
          height={180}
          hasData={Array.isArray(tasks.priorityBreakdown) && tasks.priorityBreakdown.some(p => p.value > 0)}
        >
          <BarChart data={tasks.priorityBreakdown || []}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="name" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip />
            <Bar dataKey="value" name="Tasks" fill="#059669" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ChartCard>
      </div>

      {/* Department Performance Table */}
      <SectionCard
        title="🏢 Department Performance Summary"
        subtitle="Top departments ranked by headcount and live productivity"
        style={{ marginBottom: 20 }}
      >
        <DataTable
          columns={deptColumns}
          rows={departments}
          caption="Department performance summary"
          emptyMessage="No department records available."
        />
      </SectionCard>

      {/* Recent Audit Trail */}
      <SectionCard title="🛡️ Recent Security & Administrative Audit Trail" subtitle="Latest verified audit events">
        {auditSummary.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {auditSummary.map((log, i) => (
              <div key={log._id || i} style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 12,
                padding: '8px 10px',
                borderRadius: 8,
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                fontSize: 12,
                flexWrap: 'wrap'
              }}>
                <div>
                  <StatusBadge variant={log.status === 'warning' ? 'warning' : 'info'}>{log.action}</StatusBadge>{' '}
                  <span style={{ fontWeight: 600 }}>{log.actorName || 'System'}</span> — {log.description}
                </div>
                <div style={{ color: '#64748b' }}>
                  {log.timestamp ? new Date(log.timestamp).toLocaleString() : ''}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState message="No audit log entries recorded yet." />
        )}
      </SectionCard>
    </div>
  );
};

export default AdminIntelligenceDashboard;
