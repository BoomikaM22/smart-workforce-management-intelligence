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
import {
  IconClock,
  IconSparkles,
  IconRefreshCw,
  IconUsers,
  IconTrendingUp,
  IconCheckCircle,
  IconCalendar,
  IconBell,
  IconUmbrella,
  IconBuilding,
  IconShieldCheck
} from '../components/AttendanceIcons';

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
      <div className="dash-hero-banner">
        <div className="dash-hero-content">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 className="dash-hero-title">Enterprise Administration & Intelligence</h1>
              <span className="dash-pill-glass">
                <span className="live-dot" style={{ width: 6, height: 6 }} />
                Live Telemetry
              </span>
            </div>
            <p className="dash-hero-subtitle">
              Live MongoDB workforce overview · Generated {data.generatedAt ? new Date(data.generatedAt).toLocaleString() : 'now'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="dash-hero-btn"
              onClick={() => navigate('/department-timeline')}
            >
              <IconClock size={14} color="#38bdf8" />
              <span>Workday Timeline →</span>
            </button>
            <button
              type="button"
              className="dash-hero-btn dash-hero-btn-primary"
              onClick={() => navigate('/ai-assistant')}
            >
              <IconSparkles size={14} />
              <span>Open AI Assistant</span>
            </button>
            <button
              type="button"
              className="dash-hero-btn"
              onClick={fetchOverview}
            >
              <IconRefreshCw size={14} />
              <span>Refresh Live Data</span>
            </button>
          </div>
        </div>
      </div>

      {/* Workforce & Task KPI Row */}
      <div className="ds-grid-4" style={{ marginBottom: 20 }}>
        <StatCard
          label="Total Workforce"
          value={workforce.totalEmployees ?? 0}
          subtitle={`${(workforce.activeEmployees ?? 0).toLocaleString()} active · ${(workforce.operationalStaffCount ?? 0).toLocaleString()} core staff`}
          tone="blue"
          icon={<IconUsers size={16} color="#2563eb" />}
          index={0}
        />
        <StatCard
          label="Avg Productivity"
          value={`${workforce.avgProductivityScore ?? 0}/100`}
          subtitle={`Core staff avg · ${tasks.onTimeDeliveryPct ?? 0}% on-time delivery`}
          tone="green"
          icon={<IconTrendingUp size={16} color="#059669" />}
          index={1}
        />
        <StatCard
          label="Task Completion"
          value={`${tasks.completionRatePct ?? 0}%`}
          subtitle={`${(tasks.completedTasks ?? 0).toLocaleString()} of ${(tasks.operationalTotalTasks ?? tasks.totalTasks ?? 0).toLocaleString()} live tasks · Avg ${tasks.avgCompletionHours ?? 0}h turnaround`}
          tone="purple"
          icon={<IconCheckCircle size={16} color="#7c3aed" />}
          index={2}
        />
        <StatCard
          label="Today Attendance & Leaves"
          value={`${attendance.todayPresent ?? 0} Present`}
          subtitle={`${attendance.todayLate ?? 0} late · ${leaves.Pending ?? 0} leaves · ${leaves.permissions?.Pending ?? 0} permissions pending`}
          tone="amber"
          icon={<IconCalendar size={16} color="#d97706" />}
          index={3}
        />
      </div>

      {/* AI Insights & Notifications */}
      <div className="ds-grid-2" style={{ marginBottom: 20 }}>
        <SectionCard
          title={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}><IconSparkles size={16} color="#7c3aed" /> AI Workforce Insights</span>}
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
          title={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}><IconBell size={16} color="#ef4444" /> Notifications & System Alerts</span>}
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
                  background: n.read ? 'var(--bg-elevated)' : 'var(--blue-50)',
                  border: '1px solid var(--border)',
                  fontSize: 12
                }}>
                  <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{n.title || n.type || 'Notification'}</div>
                  <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>{n.message}</div>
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
            <defs>
              <linearGradient id="adminPresentGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#2563eb" stopOpacity={0.35} />
                <stop offset="95%" stopColor="#2563eb" stopOpacity={0.03} />
              </linearGradient>
              <linearGradient id="adminLateGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.35} />
                <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.03} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis dataKey="date" tick={{ fontSize: 11 }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
            <Tooltip contentStyle={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border)', borderRadius: 10, color: 'var(--text-primary)' }} />
            <Area type="monotone" dataKey="present" name="Present" stroke="#2563eb" fill="url(#adminPresentGrad)" strokeWidth={2.5} />
            <Area type="monotone" dataKey="late" name="Late" stroke="#f59e0b" fill="url(#adminLateGrad)" strokeWidth={2.5} />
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
        <SectionCard title={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}><IconUmbrella size={16} color="#14b8a6" /> Leave &amp; Permission Analytics</span>} subtitle="Live leave status, permission requests, and category counts">
          <div className="ds-grid-3" style={{ marginBottom: 12 }}>
            <div style={{ padding: 10, borderRadius: 8, background: '#fffbeb', border: '1px solid #fde68a' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#92400e' }}>PENDING LEAVES</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#b45309' }}>{leaves.Pending ?? 0}</div>
              <div style={{ fontSize: 11, color: '#92400e', marginTop: 2 }}>{leaves.permissions?.Pending ?? 0} permissions</div>
            </div>
            <div style={{ padding: 10, borderRadius: 8, background: '#ecfdf5', border: '1px solid #a7f3d0' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#065f46' }}>APPROVED LEAVES</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#047857' }}>{leaves.Approved ?? 0}</div>
              <div style={{ fontSize: 11, color: '#065f46', marginTop: 2 }}>{leaves.permissions?.Approved ?? 0} permissions</div>
            </div>
            <div style={{ padding: 10, borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#991b1b' }}>REJECTED LEAVES</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#b91c1c' }}>{leaves.Rejected ?? 0}</div>
              <div style={{ fontSize: 11, color: '#991b1b', marginTop: 2 }}>{leaves.permissions?.Rejected ?? 0} permissions</div>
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
        title={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}><IconBuilding size={16} color="#0ea5e9" /> Department Performance Summary</span>}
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
      <SectionCard title={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}><IconShieldCheck size={16} color="#10b981" /> Recent Security & Administrative Audit Trail</span>} subtitle="Latest verified audit events">
        {auditSummary.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {auditSummary.map((log, i) => (
              <div key={log._id || i} style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 12,
                padding: '8px 10px',
                borderRadius: 8,
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                fontSize: 12,
                flexWrap: 'wrap'
              }}>
                <div>
                  <StatusBadge variant={log.status === 'warning' ? 'warning' : 'info'}>{log.action}</StatusBadge>{' '}
                  <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{log.actorName || 'System'}</span> — <span style={{ color: 'var(--text-secondary)' }}>{log.description}</span>
                </div>
                <div style={{ color: 'var(--text-muted)' }}>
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
