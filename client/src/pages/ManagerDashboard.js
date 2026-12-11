import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import {
  getManagerOverview,
  approveLeave,
  rejectLeave,
  reviewPermissionRequest,
  reviewTaskSubmission
} from '../services/api';
import ManagerTeamHub from '../components/ManagerTeamHub';
import MLIntelligenceSection from '../components/MLIntelligenceSection';
import AnimatedValue from '../components/ui/AnimatedValue';
import {
  IconUsers,
  IconCheckCircle,
  IconAlertCircle,
  IconUmbrella,
  IconActivity,
  IconClipboardList,
  IconFolder,
  IconClock,
  IconTrendingUp,
  IconRefreshCw,
  IconBarChart,
  IconCpu
} from '../components/AttendanceIcons';

const ManagerDashboard = () => {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('analytics'); // 'analytics', 'team', 'approvals', 'tasks', 'activity', 'ml'

  // Date filter state
  const [range, setRange] = useState('week'); // 'today' | 'week' | 'month' | 'custom'
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  // Quick review dialog
  const [reviewModal, setReviewModal] = useState({ open: false, kind: null, id: null, decision: null, title: '', notes: '' });

  const fetchOverview = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const params = { range };
      if (range === 'custom' && customStart && customEnd) {
        params.startDate = customStart;
        params.endDate = customEnd;
      }
      const res = await getManagerOverview(params);
      if (res.data && res.data.success) {
        setData(res.data);
      } else {
        setError(res.data?.message || 'Failed to load manager overview.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Error communicating with manager API service.');
    } finally {
      setLoading(false);
    }
  }, [range, customStart, customEnd]);

  useEffect(() => {
    if (range === 'custom' && (!customStart || !customEnd)) return;
    fetchOverview();
  }, [fetchOverview, range, customStart, customEnd]);

  const handleQuickReviewSubmit = async () => {
    const { kind, id, decision, notes } = reviewModal;
    if (decision === 'reject' && !notes.trim()) {
      toast.error('Please enter a reason when rejecting.');
      return;
    }
    try {
      if (kind === 'leave') {
        if (decision === 'approve') await approveLeave(id, { comments: notes || 'Approved by Manager' });
        else await rejectLeave(id, { comments: notes });
      } else if (kind === 'permission') {
        await reviewPermissionRequest(id, {
          decision: decision === 'approve' ? 'Approved' : 'Rejected',
          comments: notes || (decision === 'approve' ? 'Approved by Manager' : '')
        });
      } else if (kind === 'task') {
        await reviewTaskSubmission(id, {
          decision: decision === 'approve' ? 'accepted' : 'reopened',
          reviewNotes: notes || (decision === 'approve' ? 'Approved by Manager' : '')
        });
      }
      toast.success('Decision recorded successfully.');
      setReviewModal({ open: false, kind: null, id: null, decision: null, title: '', notes: '' });
      fetchOverview();
      window.dispatchEvent(new Event('swmi-notifications-updated'));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Action failed.');
    }
  };

  if (loading && !data) {
    return (
      <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
        <div style={{ fontSize: 28, marginBottom: 10 }}>⏳</div>
        <p style={{ fontWeight: 600 }}>Loading department manager workspace...</p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="ds-card" style={{ margin: 24, background: 'var(--red-bg)', borderColor: 'var(--red-border)', color: 'var(--red)' }}>
        <h3 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 700 }}>Manager Workspace Error</h3>
        <p style={{ margin: '0 0 14px', fontSize: 13 }}>{error}</p>
        <button className="btn-primary" type="button" onClick={fetchOverview}>Retry</button>
      </div>
    );
  }

  const {
    department,
    manager,
    metrics = {},
    charts = {},
    teamMembers = [],
    pendingLeaves = [],
    pendingPermissions = [],
    departmentTasks = [],
    recentActivity = []
  } = data || {};
  const tasksSummary = metrics.tasksSummary || {};
  const submittedTasks = departmentTasks.filter(t => t.status === 'submitted');

  const kpiCards = [
    { label: 'Total Employees', value: metrics.totalTeamMembers ?? 0, sub: `${department} dept`, color: '#5267d9', bg: '#eef1fc', icon: <IconUsers size={16} color="#5267d9" />, to: '/employees' },
    { label: 'Currently Present', value: metrics.presentCount ?? 0, sub: 'Checked in today', color: '#26966f', bg: '#eef9f4', icon: <IconCheckCircle size={16} color="#26966f" />, to: '/manager/attendance?status=present' },
    { label: 'Absent Today', value: metrics.absentCount ?? 0, sub: 'No check-in / leave', color: '#d65c5c', bg: '#fdf1f1', icon: <IconAlertCircle size={16} color="#d65c5c" />, to: '/manager/attendance?status=absent' },
    { label: 'On Leave', value: metrics.onLeaveCount ?? 0, sub: 'Approved leave today', color: '#7c3aed', bg: '#f5f3ff', icon: <IconUmbrella size={16} color="#7c3aed" />, to: '/leave?tab=team_calendar' },
    { label: 'Currently Working', value: metrics.currentlyWorkingCount ?? 0, sub: `${metrics.onBreakCount ?? 0} on break`, color: '#0284c7', bg: '#f0f9ff', icon: <IconActivity size={16} color="#0284c7" />, to: '/manager/attendance?status=active' },
    { label: 'Pending Leaves', value: metrics.pendingLeavesCount ?? 0, sub: `${metrics.pendingPermissionsCount ?? 0} permissions pending`, color: '#d99a35', bg: '#fdf8ec', icon: <IconClock size={16} color="#d99a35" />, to: '/leave?tab=approvals' },
    { label: 'Pending Task Approvals', value: metrics.pendingTaskApprovalsCount ?? 0, sub: 'Submitted for review', color: '#ea580c', bg: '#fff7ed', icon: <IconClipboardList size={16} color="#ea580c" />, to: '/tasks?status=pending_approval' },
    { label: 'Active Projects', value: metrics.activeProjectsCount ?? 0, sub: 'In department', color: '#4338ca', bg: '#eef2ff', icon: <IconFolder size={16} color="#4338ca" />, to: '/projects' },
    { label: 'Overdue Tasks', value: metrics.overdueTasksCount ?? 0, sub: 'Past due date', color: '#dc2626', bg: '#fef2f2', icon: <IconAlertCircle size={16} color="#dc2626" />, to: '/tasks?status=overdue' },
    { label: 'Dept Productivity', value: `${metrics.departmentProductivityAvg ?? 0}%`, sub: `Avg turnaround ${metrics.avgTaskCompletionHours ?? 0}h · ${metrics.onTimeDeliveryPct ?? 0}% on-time`, color: '#0f766e', bg: '#f0fdfa', icon: <IconTrendingUp size={16} color="#0f766e" />, to: '/manager/intelligence' },
  ];

  return (
    <div style={{ maxWidth: 1320, margin: '0 auto' }}>
      {/* Hero Command Header & Date Filter Bar */}
      <div className="dash-hero-banner">
        <div className="dash-hero-content">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 className="dash-hero-title">{department} Department Hub</h1>
              <span className="dash-pill-glass">
                <span className="live-dot" style={{ width: 6, height: 6 }} />
                Department Manager
              </span>
            </div>
            <p className="dash-hero-subtitle">
              Real-time attendance, approvals, tasks, and workforce intelligence for {manager?.name || 'Department Manager'}
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div className="dash-segmented" role="tablist" aria-label="Timeframe filter">
              {[
                { key: 'today', label: 'Today' },
                { key: 'week', label: 'This Week' },
                { key: 'month', label: 'This Month' },
                { key: '2months', label: '2 Months' },
                { key: 'custom', label: 'Custom' }
              ].map(opt => (
                <button
                  key={opt.key}
                  type="button"
                  role="tab"
                  aria-selected={range === opt.key}
                  onClick={() => setRange(opt.key)}
                  className={`dash-segmented-btn ${range === opt.key ? 'active' : ''}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {range === 'custom' && (
              <>
                <input
                  type="date"
                  className="form-input"
                  value={customStart}
                  onChange={e => setCustomStart(e.target.value)}
                  style={{ width: 'auto', height: 34, padding: '4px 10px', fontSize: 12 }}
                  aria-label="Start date"
                />
                <input
                  type="date"
                  className="form-input"
                  value={customEnd}
                  onChange={e => setCustomEnd(e.target.value)}
                  style={{ width: 'auto', height: 34, padding: '4px 10px', fontSize: 12 }}
                  aria-label="End date"
                />
              </>
            )}

            <button
              type="button"
              className="dash-hero-btn"
              onClick={fetchOverview}
              disabled={loading}
            >
              <IconRefreshCw size={14} />
              <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 10 Clickable KPI Overview Cards */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))',
        gap: 14,
        marginBottom: 24
      }}>
        {kpiCards.map((card, idx) => (
          <button
            key={card.label}
            type="button"
            onClick={() => navigate(card.to)}
            className="ds-card ds-card-interactive ds-stagger-item"
            style={{
              '--stagger-idx': idx,
              '--card-accent': card.color,
              textAlign: 'left',
              padding: '16px 18px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span className="ds-stat-label">{card.label}</span>
              <span
                className="ds-card-icon"
                style={{
                  width: 32, height: 32, borderRadius: 9, background: card.bg,
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 15
                }}
              >
                {card.icon}
              </span>
            </div>
            <div className="ds-stat-value" style={{ color: card.color, marginTop: 0 }}>
              <AnimatedValue value={card.value} />
            </div>
            <div className="ds-stat-sub" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>{card.sub}</span>
              <span className="ds-card-arrow" style={{ color: card.color, fontWeight: 700 }}>→</span>
            </div>
          </button>
        ))}
      </div>

      {/* Sub-navigation Tabs */}
      <div className="dash-tab-bar" role="tablist" aria-label="Manager sections">
        {[
          { key: 'analytics', icon: <IconBarChart size={14} color={activeTab === 'analytics' ? '#ffffff' : '#6366f1'} />, label: 'Charts & Trends' },
          { key: 'team', icon: <IconUsers size={14} color={activeTab === 'team' ? '#ffffff' : '#0ea5e9'} />, label: `Team Roster (${teamMembers.length})` },
          { key: 'approvals', icon: <IconCheckCircle size={14} color={activeTab === 'approvals' ? '#ffffff' : '#10b981'} />, label: `Approvals (${pendingLeaves.length + pendingPermissions.length + submittedTasks.length})` },
          { key: 'tasks', icon: <IconClipboardList size={14} color={activeTab === 'tasks' ? '#ffffff' : '#f59e0b'} />, label: `Tasks (${tasksSummary.total || 0})` },
          { key: 'activity', icon: <IconActivity size={14} color={activeTab === 'activity' ? '#ffffff' : '#f97316'} />, label: 'Recent Activity' },
          { key: 'ml', icon: <IconCpu size={14} color={activeTab === 'ml' ? '#ffffff' : '#a855f7'} />, label: 'ML Intelligence' }
        ].map(tab => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`dash-tab-btn ${activeTab === tab.key ? 'active' : ''}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: 6 REAL DATABASE-DRIVEN VISUALIZATIONS */}
      {activeTab === 'analytics' && (
        <div key="tab-analytics" className="ds-grid-2 tab-content-enter" style={{ gap: 18 }}>
          {/* 1. Department Attendance Trends */}
          <div className="ds-card">
            <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700 }}>Department Attendance Trends</h3>
            <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--text-muted)' }}>
              Present vs late check-ins ({data?.dateRange?.startDate} to {data?.dateRange?.endDate})
            </p>
            <div style={{ width: '100%', height: 250 }}>
              <ResponsiveContainer>
                <AreaChart data={charts.attendanceTrends || []} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="mgrPresentGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.38} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="mgrLateGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} minTickGap={16} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip contentStyle={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border)', borderRadius: 10, color: 'var(--text-primary)' }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" dataKey="present" name="Present" stroke="#10b981" fill="url(#mgrPresentGrad)" strokeWidth={2.5} activeDot={{ r: 5 }} />
                  <Area type="monotone" dataKey="late" name="Late" stroke="#f59e0b" fill="url(#mgrLateGrad)" strokeWidth={2.5} activeDot={{ r: 5 }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 2. Daily & Weekly Productivity */}
          <div className="ds-card">
            <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700 }}>Daily Working Hours, Completed Tasks &amp; Avg Productivity</h3>
            <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--text-muted)' }}>
              Avg task completion: <strong>{metrics.avgTaskCompletionHours ?? 0}h</strong> · On-time delivery: <strong>{metrics.onTimeDeliveryPct ?? 0}%</strong>
            </p>
            <div style={{ width: '100%', height: 250 }}>
              <ResponsiveContainer>
                <LineChart data={charts.productivityTrend || []} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} minTickGap={16} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip contentStyle={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border)', borderRadius: 10, color: 'var(--text-primary)' }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line yAxisId="left" type="monotone" dataKey="hoursWorked" name="Working Hours" stroke="#5267d9" strokeWidth={2.5} dot={{ r: 2.5 }} activeDot={{ r: 5 }} />
                  <Line yAxisId="left" type="monotone" dataKey="completedTasks" name="Tasks Completed" stroke="#10b981" strokeWidth={2.5} dot={{ r: 2.5 }} activeDot={{ r: 5 }} />
                  <Line yAxisId="right" type="monotone" dataKey="avgProductivity" name="Avg Productivity (%)" stroke="#8b5cf6" strokeWidth={2.2} strokeDasharray="4 3" dot={false} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 3. Task Completion vs Pending Tasks */}
          <div className="ds-card">
            <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700 }}>Task Completion vs Pending Breakdown</h3>
            <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--text-muted)' }}>
              Current workflow distribution across {department} tasks
            </p>
            <div style={{ width: '100%', height: 250 }}>
              <ResponsiveContainer>
                <BarChart data={charts.taskCompletionChart || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="stage" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip contentStyle={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border)', borderRadius: 10, color: 'var(--text-primary)' }} />
                  <Bar dataKey="count" name="Tasks" fill="#5267d9" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 4. Employee Workload Distribution */}
          <div className="ds-card">
            <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700 }}>Employee Workload Distribution</h3>
            <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--text-muted)' }}>
              Active vs completed tasks per department member
            </p>
            <div style={{ width: '100%', height: 250 }}>
              <ResponsiveContainer>
                <BarChart data={charts.workloadDistribution || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip contentStyle={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border)', borderRadius: 10, color: 'var(--text-primary)' }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="activeTasks" name="Active Tasks" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="completedTasks" name="Completed" fill="#10b981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 5. Project Progress */}
          <div className="ds-card">
            <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700 }}>Project Progress</h3>
            <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--text-muted)' }}>
              Completion percentage based on real project tasks
            </p>
            {(charts.projectProgress || []).length === 0 ? (
              <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                No projects recorded in {department}.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {charts.projectProgress.map(p => (
                  <div key={p.id}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 600, marginBottom: 4 }}>
                      <span>{p.name}</span>
                      <span style={{ color: 'var(--text-muted)' }}>
                        {p.completedTasks}/{p.totalTasks} tasks ({p.progressPercent}%)
                      </span>
                    </div>
                    <div className="dash-progress-track">
                      <div
                        className="dash-progress-fill"
                        style={{
                          width: `${p.progressPercent}%`,
                          background: p.progressPercent >= 75
                            ? 'linear-gradient(90deg, #10b981, #26966f)'
                            : 'linear-gradient(90deg, #5267d9, #38bdf8)'
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 6. Leave & Permission Statistics */}
          <div className="ds-card">
            <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700 }}>Leave &amp; Permission Statistics</h3>
            <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--text-muted)' }}>
              Department leave &amp; short permission requests in selected range
            </p>
            <div style={{ width: '100%', height: 250 }}>
              <ResponsiveContainer>
                <BarChart data={charts.leaveStats?.byStatus || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="status" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip contentStyle={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border)', borderRadius: 10, color: 'var(--text-primary)' }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="leaves" name="Leaves" fill="#7c3aed" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="permissions" name="Permissions" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: TEAM ROSTER */}
      {activeTab === 'team' && (
        <div key="tab-team" className="tab-content-enter">
          <ManagerTeamHub teamMembers={teamMembers} department={department} />
        </div>
      )}

      {/* TAB 3: ACTIONABLE APPROVALS */}
      {activeTab === 'approvals' && (
        <div key="tab-approvals" className="tab-content-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Pending Leaves */}
          <div className="ds-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Pending Leave Requests ({pendingLeaves.length})</h3>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>Approve or reject directly with audit trail &amp; employee notification</p>
              </div>
              <button type="button" className="btn-secondary" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => navigate('/leave?tab=approvals')}>
                Open Full Leave Console →
              </button>
            </div>
            {pendingLeaves.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>No pending leave applications.</div>
            ) : (
              <div className="ds-table-wrap">
                <table className="ds-table">
                  <thead>
                    <tr><th>Employee</th><th>Type</th><th>Dates</th><th>Days</th><th>Reason</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
                  </thead>
                  <tbody>
                    {pendingLeaves.map(lv => (
                      <tr key={lv._id}>
                        <td><strong>{lv.employee?.name || lv.employeeName}</strong></td>
                        <td>{lv.leaveType}</td>
                        <td>{new Date(lv.startDate).toLocaleDateString()} – {new Date(lv.endDate).toLocaleDateString()}</td>
                        <td>{lv.days}d</td>
                        <td>{lv.reason}</td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button
                              type="button"
                              className="btn-primary"
                              style={{ padding: '5px 10px', fontSize: 12, background: '#26966f' }}
                              onClick={() => setReviewModal({ open: true, kind: 'leave', id: lv._id, decision: 'approve', title: `Approve Leave (${lv.employeeName})`, notes: '' })}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="btn-secondary"
                              style={{ padding: '5px 10px', fontSize: 12, color: '#d65c5c' }}
                              onClick={() => setReviewModal({ open: true, kind: 'leave', id: lv._id, decision: 'reject', title: `Reject Leave (${lv.employeeName})`, notes: '' })}
                            >
                              Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Pending Short Permissions */}
          <div className="ds-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Pending Permission Requests ({pendingPermissions.length})</h3>
            </div>
            {pendingPermissions.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>No pending short permission requests.</div>
            ) : (
              <div className="ds-table-wrap">
                <table className="ds-table">
                  <thead>
                    <tr><th>Employee</th><th>Date</th><th>Window</th><th>Type</th><th>Reason</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
                  </thead>
                  <tbody>
                    {pendingPermissions.map(pm => (
                      <tr key={pm._id}>
                        <td><strong>{pm.employee?.name || pm.employeeName}</strong></td>
                        <td>{pm.date}</td>
                        <td>{pm.startTime} – {pm.endTime} ({pm.durationMinutes}m)</td>
                        <td style={{ textTransform: 'capitalize' }}>{String(pm.permissionType || '').replace(/_/g, ' ')}</td>
                        <td>{pm.reason}</td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button
                              type="button"
                              className="btn-primary"
                              style={{ padding: '5px 10px', fontSize: 12, background: '#26966f' }}
                              onClick={() => setReviewModal({ open: true, kind: 'permission', id: pm._id, decision: 'approve', title: `Approve Permission (${pm.employeeName})`, notes: '' })}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="btn-secondary"
                              style={{ padding: '5px 10px', fontSize: 12, color: '#d65c5c' }}
                              onClick={() => setReviewModal({ open: true, kind: 'permission', id: pm._id, decision: 'reject', title: `Reject Permission (${pm.employeeName})`, notes: '' })}
                            >
                              Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Pending Task Submission Reviews */}
          <div className="ds-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Submitted Tasks Awaiting Review ({submittedTasks.length})</h3>
              <button type="button" className="btn-secondary" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => navigate('/tasks?status=pending_approval')}>
                Open Task Approvals →
              </button>
            </div>
            {submittedTasks.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>Zero submitted tasks waiting for review.</div>
            ) : (
              <div className="ds-table-wrap">
                <table className="ds-table">
                  <thead>
                    <tr><th>Task</th><th>Assignee</th><th>Submission Summary</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
                  </thead>
                  <tbody>
                    {submittedTasks.map(t => {
                      const latestSub = (t.workSubmissions || [])[t.workSubmissions.length - 1];
                      return (
                        <tr key={t._id}>
                          <td><strong>{t.title}</strong></td>
                          <td>{t.assignedTo?.name || 'Assignee'}</td>
                          <td>{latestSub?.summary || 'Submitted for review'}</td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: 6 }}>
                              <button
                                type="button"
                                className="btn-primary"
                                style={{ padding: '5px 10px', fontSize: 12, background: '#26966f' }}
                                onClick={() => setReviewModal({ open: true, kind: 'task', id: t._id, decision: 'approve', title: `Accept Task (${t.title})`, notes: '' })}
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                className="btn-secondary"
                                style={{ padding: '5px 10px', fontSize: 12, color: '#d65c5c' }}
                                onClick={() => setReviewModal({ open: true, kind: 'task', id: t._id, decision: 'reject', title: `Reopen Task (${t.title})`, notes: '' })}
                              >
                                Reject
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: DEPARTMENT TASKS */}
      {activeTab === 'tasks' && (
        <div key="tab-tasks" className="ds-card tab-content-enter" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Recent Department Tasks ({departmentTasks.length})</h3>
            <button type="button" className="btn-primary" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => navigate('/tasks')}>
              Manage All Tasks →
            </button>
          </div>
          {departmentTasks.length === 0 ? (
            <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>No tasks assigned in {department}.</div>
          ) : (
            <div className="ds-table-wrap">
              <table className="ds-table">
                <thead>
                  <tr><th>Title</th><th>Assignee</th><th>Priority</th><th>Status</th><th>Due Date</th></tr>
                </thead>
                <tbody>
                  {departmentTasks.map(task => (
                    <tr key={task._id}>
                      <td><strong>{task.title}</strong></td>
                      <td>{task.assignedTo?.name || 'Unassigned'}</td>
                      <td style={{ textTransform: 'uppercase', fontSize: 11, fontWeight: 700 }}>{task.priority || 'medium'}</td>
                      <td><span className="ds-badge" style={{ background: 'var(--bg-elevated)' }}>{task.status}</span></td>
                      <td>{task.dueDate ? new Date(task.dueDate).toLocaleDateString() : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: LIVE TEAM ACTIVITY */}
      {activeTab === 'activity' && (
        <div key="tab-activity" className="ds-card tab-content-enter">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Recent Team Activity</h3>
            <button type="button" className="btn-secondary" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => navigate('/department-timeline')}>
              Open Workday Timeline →
            </button>
          </div>
          {recentActivity.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>No recent activity declarations recorded.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {recentActivity.map((act, idx) => (
                <div key={act.id || idx} style={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  padding: '10px 14px', background: 'var(--bg-base)', borderRadius: 8, border: '1px solid var(--border)'
                }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{act.employeeName}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{act.message}</div>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {act.createdAt ? new Date(act.createdAt).toLocaleString() : '—'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 6: ML WORKFORCE INTELLIGENCE */}
      {activeTab === 'ml' && (
        <div key="tab-ml" className="tab-content-enter">
          <MLIntelligenceSection department={department} />
        </div>
      )}

      {/* Review Decision Modal */}
      {reviewModal.open && (
        <div className="modal-overlay" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h3 style={{ margin: 0, fontSize: 16 }}>{reviewModal.title}</h3>
              <button type="button" className="modal-close" onClick={() => setReviewModal({ open: false, kind: null, id: null, decision: null, title: '', notes: '' })}>✕</button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label className="form-label">
                  {reviewModal.decision === 'reject' ? 'Rejection / Reopen Reason *' : 'Review Comments (Optional)'}
                </label>
                <textarea
                  className="form-input"
                  rows={3}
                  placeholder={reviewModal.decision === 'reject' ? 'Provide clear feedback for the employee...' : 'Optional approval note...'}
                  value={reviewModal.notes}
                  onChange={e => setReviewModal(m => ({ ...m, notes: e.target.value }))}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn-secondary" onClick={() => setReviewModal({ open: false, kind: null, id: null, decision: null, title: '', notes: '' })}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                style={{ background: reviewModal.decision === 'approve' ? '#26966f' : '#d65c5c' }}
                onClick={handleQuickReviewSubmit}
              >
                {reviewModal.decision === 'approve' ? 'Confirm Approval' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ManagerDashboard;
