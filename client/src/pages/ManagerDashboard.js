import React, { useState, useEffect, useCallback } from 'react';
import { getManagerOverview } from '../services/api';
import ManagerTeamHub from '../components/ManagerTeamHub';
import MLIntelligenceSection from '../components/MLIntelligenceSection';

const ManagerDashboard = () => {
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [activeTab, setActiveTab] = useState('team'); // 'team', 'leaves', 'tasks', 'activity'
  const [actionMsg, setActionMsg] = useState(null);

  const fetchOverview = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await getManagerOverview();
      if (res.data && res.data.success) {
        setData(res.data);
      } else {
        setError(res.data?.message || 'Failed to load manager overview.');
      }
    } catch (err) {
      console.error('Error fetching manager overview:', err);
      setError(err.response?.data?.message || 'Error communicating with manager API service.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  if (loading && !data) {
    return (
      <div style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>
        <div style={{ fontSize: 32, marginBottom: 12 }}>⏳</div>
        <p style={{ fontWeight: 600 }}>Loading department manager workspace...</p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div style={{
        margin: '24px',
        padding: '24px',
        background: '#fef2f2',
        border: '1px solid #fecaca',
        borderRadius: 12,
        color: '#991b1b'
      }}>
        <h3 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 700 }}>Manager Access Notice</h3>
        <p style={{ margin: '0 0 16px', fontSize: 14 }}>{error}</p>
        <button
          onClick={fetchOverview}
          style={{
            background: '#dc2626',
            color: '#ffffff',
            border: 'none',
            padding: '8px 16px',
            borderRadius: 6,
            fontWeight: 600,
            cursor: 'pointer'
          }}
        >
          Retry Connection
        </button>
      </div>
    );
  }

  const { department, manager, metrics, teamMembers, pendingLeaves, departmentTasks, recentActivity } = data || {};
  const tasksSummary = metrics?.tasksSummary || {};

  return (
    <div style={{ maxWidth: 1280, margin: '0 auto', padding: '24px' }}>
      {/* ── Top Header Bar ── */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 24,
        flexWrap: 'wrap',
        gap: 16
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: '#0f172a' }}>
              {department} Department Hub
            </h1>
            <span style={{
              background: '#eff6ff',
              color: '#2563eb',
              border: '1px solid #bfdbfe',
              fontSize: 11,
              fontWeight: 700,
              padding: '3px 10px',
              borderRadius: 20,
              textTransform: 'uppercase'
            }}>
              Department Manager
            </span>
          </div>
          <p style={{ margin: '4px 0 0', color: '#64748b', fontSize: 13 }}>
            Operational oversight, team attendance, and pending leave approvals for {manager?.name || 'Department Supervisor'}
          </p>
        </div>

        <button
          onClick={fetchOverview}
          disabled={loading}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            padding: '8px 14px',
            borderRadius: 8,
            fontSize: 13,
            fontWeight: 600,
            color: '#334155',
            cursor: loading ? 'not-allowed' : 'pointer',
            boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
          }}
        >
          <span>🔄</span> {loading ? 'Refreshing...' : 'Live Refresh'}
        </button>
      </div>

      {actionMsg && (
        <div style={{
          marginBottom: 16,
          padding: '12px 16px',
          background: '#ecfdf5',
          border: '1px solid #a7f3d0',
          borderRadius: 8,
          color: '#065f46',
          fontSize: 13,
          fontWeight: 500
        }}>
          {actionMsg}
        </div>
      )}

      {/* ── 4 Executive KPI Cards ── */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
        gap: 16,
        marginBottom: 24
      }}>
        {/* Card 1: Team Size & Status */}
        <div style={{
          background: '#ffffff',
          borderRadius: 12,
          padding: '20px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b', fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
            <span>DEPARTMENT TEAM</span>
            <span style={{ fontSize: 18 }}>👥</span>
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, color: '#0f172a', marginBottom: 8 }}>
            {metrics?.totalTeamMembers || 0}
          </div>
          <div style={{ display: 'flex', gap: 12, fontSize: 12, color: '#475569' }}>
            <span style={{ color: '#059669', fontWeight: 600 }}>● {metrics?.presentCount || 0} active</span>
            <span style={{ color: '#d97706', fontWeight: 600 }}>● {metrics?.onBreakCount || 0} break</span>
            <span style={{ color: '#64748b' }}>● {metrics?.absentCount || 0} offline</span>
          </div>
        </div>

        {/* Card 2: Today Attendance */}
        <div style={{
          background: '#ffffff',
          borderRadius: 12,
          padding: '20px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b', fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
            <span>TODAY'S ATTENDANCE</span>
            <span style={{ fontSize: 18 }}>🕒</span>
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, color: '#0f172a', marginBottom: 8 }}>
            {metrics?.presentCount || 0} <span style={{ fontSize: 14, fontWeight: 500, color: '#64748b' }}>/ {metrics?.totalTeamMembers || 0} present</span>
          </div>
          <div style={{ display: 'flex', gap: 12, fontSize: 12 }}>
            <span style={{ color: metrics?.lateCount > 0 ? '#dc2626' : '#64748b', fontWeight: 600 }}>
              {metrics?.lateCount || 0} late arrivals
            </span>
            <span style={{ color: '#2563eb', fontWeight: 500 }}>
              {metrics?.checkedOutCount || 0} checked out
            </span>
          </div>
        </div>

        {/* Card 3: Pending Leaves */}
        <div style={{
          background: '#ffffff',
          borderRadius: 12,
          padding: '20px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b', fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
            <span>PENDING LEAVES</span>
            <span style={{ fontSize: 18 }}>🏖️</span>
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, color: metrics?.pendingLeavesCount > 0 ? '#d97706' : '#0f172a', marginBottom: 8 }}>
            {metrics?.pendingLeavesCount || 0}
          </div>
          <div style={{ fontSize: 12, color: metrics?.pendingLeavesCount > 0 ? '#b45309' : '#059669', fontWeight: 600 }}>
            {metrics?.pendingLeavesCount > 0 ? 'Requires manager review' : 'All leave applications cleared'}
          </div>
        </div>

        {/* Card 4: Department Tasks */}
        <div style={{
          background: '#ffffff',
          borderRadius: 12,
          padding: '20px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b', fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
            <span>DEPARTMENT TASKS</span>
            <span style={{ fontSize: 18 }}>📋</span>
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, color: '#0f172a', marginBottom: 8 }}>
            {tasksSummary?.total || 0}
          </div>
          <div style={{ display: 'flex', gap: 10, fontSize: 12, color: '#475569' }}>
            <span style={{ color: '#2563eb', fontWeight: 600 }}>{tasksSummary?.inProgress || 0} in progress</span>
            <span style={{ color: '#059669', fontWeight: 600 }}>{tasksSummary?.completed || 0} done</span>
            {tasksSummary?.overdue > 0 && (
              <span style={{ color: '#dc2626', fontWeight: 700 }}>{tasksSummary.overdue} overdue</span>
            )}
          </div>
        </div>
      </div>

      {/* ── Navigation Tabs ── */}
      <div style={{
        display: 'flex',
        borderBottom: '1px solid #e2e8f0',
        marginBottom: 20,
        gap: 8
      }}>
        {[
          { key: 'team', label: `Team Roster (${teamMembers?.length || 0})` },
          { key: 'leaves', label: `Pending Leaves (${pendingLeaves?.length || 0})` },
          { key: 'tasks', label: `Department Tasks (${departmentTasks?.length || 0})` },
          { key: 'activity', label: `Live Team Activity` },
          { key: 'ml', label: `🤖 ML Intelligence` }
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            style={{
              padding: '10px 18px',
              border: 'none',
              background: 'transparent',
              fontSize: 14,
              fontWeight: activeTab === tab.key ? 700 : 500,
              color: activeTab === tab.key ? '#2563eb' : '#64748b',
              borderBottom: activeTab === tab.key ? '2px solid #2563eb' : '2px solid transparent',
              cursor: 'pointer',
              transition: 'all 0.15s'
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── Tab 1: Team Roster & Attendance ── */}
      {activeTab === 'team' && (
        <ManagerTeamHub teamMembers={teamMembers} department={department} />
      )}

      {/* ── Tab 2: Pending Leave Approvals ── */}
      {activeTab === 'leaves' && (
        <div style={{
          background: '#ffffff',
          borderRadius: 12,
          border: '1px solid #e2e8f0',
          overflow: 'hidden'
        }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
              Pending Leave Applications ({pendingLeaves?.length || 0})
            </h3>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: '#64748b' }}>
              Applications awaiting department supervisor approval within {department}
            </p>
          </div>

          {!pendingLeaves || pendingLeaves.length === 0 ? (
            <div style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>✅</div>
              <p style={{ margin: 0, fontWeight: 600 }}>Zero Pending Leave Requests</p>
              <p style={{ margin: '4px 0 0', fontSize: 12 }}>All subordinate leave requests have been reviewed.</p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: 11, textTransform: 'uppercase' }}>
                    <th style={{ padding: '12px 20px' }}>Employee</th>
                    <th style={{ padding: '12px 16px' }}>Leave Type</th>
                    <th style={{ padding: '12px 16px' }}>Duration</th>
                    <th style={{ padding: '12px 16px' }}>Days</th>
                    <th style={{ padding: '12px 20px' }}>Reason</th>
                    <th style={{ padding: '12px 20px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingLeaves.map(leave => (
                    <tr key={leave._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '14px 20px', fontWeight: 600, color: '#0f172a' }}>
                        {leave.employee?.name || leave.employeeName || 'Staff Member'}
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        <span style={{
                          fontSize: 11,
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: 4,
                          background: '#f1f5f9',
                          color: '#334155'
                        }}>
                          {leave.leaveType || leave.leavePolicy?.name || 'Annual Leave'}
                        </span>
                      </td>
                      <td style={{ padding: '14px 16px', color: '#475569' }}>
                        {leave.startDate ? new Date(leave.startDate).toLocaleDateString() : '—'} to {leave.endDate ? new Date(leave.endDate).toLocaleDateString() : '—'}
                      </td>
                      <td style={{ padding: '14px 16px', fontWeight: 700, color: '#0f172a' }}>
                        {leave.days || 1} day(s)
                      </td>
                      <td style={{ padding: '14px 20px', color: '#475569', maxWidth: 220 }}>
                        {leave.reason || 'Personal leave request'}
                      </td>
                      <td style={{ padding: '14px 20px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 8 }}>
                          <button
                            onClick={() => {
                              setActionMsg(`Leave application reviewed. Open Leave Management page for full multi-tier ledger confirmation.`);
                            }}
                            style={{
                              background: '#059669',
                              color: '#ffffff',
                              border: 'none',
                              padding: '6px 12px',
                              borderRadius: 6,
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: 'pointer'
                            }}
                          >
                            Review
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
      )}

      {/* ── Tab 3: Department Tasks ── */}
      {activeTab === 'tasks' && (
        <div style={{
          background: '#ffffff',
          borderRadius: 12,
          border: '1px solid #e2e8f0',
          overflow: 'hidden'
        }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
              Department Task Portfolio ({departmentTasks?.length || 0})
            </h3>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: '#64748b' }}>
              Work assignments assigned to {department} team members
            </p>
          </div>

          {!departmentTasks || departmentTasks.length === 0 ? (
            <div style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>📋</div>
              <p style={{ margin: 0, fontWeight: 600 }}>No Tasks Recorded</p>
              <p style={{ margin: '4px 0 0', fontSize: 12 }}>No active tasks are currently assigned in this department.</p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: 11, textTransform: 'uppercase' }}>
                    <th style={{ padding: '12px 20px' }}>Task Title</th>
                    <th style={{ padding: '12px 16px' }}>Assignee</th>
                    <th style={{ padding: '12px 16px' }}>Priority</th>
                    <th style={{ padding: '12px 16px' }}>Status</th>
                    <th style={{ padding: '12px 20px' }}>Due Date</th>
                  </tr>
                </thead>
                <tbody>
                  {departmentTasks.map(task => (
                    <tr key={task._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '14px 20px', fontWeight: 600, color: '#0f172a' }}>
                        {task.title}
                      </td>
                      <td style={{ padding: '14px 16px', color: '#334155' }}>
                        {task.assignedTo?.name || 'Unassigned'}
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        <span style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 4,
                          textTransform: 'uppercase',
                          background: task.priority === 'high' ? '#fef2f2' : task.priority === 'medium' ? '#fffbeb' : '#f1f5f9',
                          color: task.priority === 'high' ? '#dc2626' : task.priority === 'medium' ? '#d97706' : '#475569'
                        }}>
                          {task.priority || 'medium'}
                        </span>
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        <span style={{
                          fontSize: 11,
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: 4,
                          background: task.status === 'completed' ? '#ecfdf5' : task.status === 'in-progress' ? '#eff6ff' : '#f8fafc',
                          color: task.status === 'completed' ? '#059669' : task.status === 'in-progress' ? '#2563eb' : '#64748b'
                        }}>
                          {task.status || 'pending'}
                        </span>
                      </td>
                      <td style={{ padding: '14px 20px', color: '#64748b' }}>
                        {task.dueDate ? new Date(task.dueDate).toLocaleDateString() : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── Tab 4: Recent Team Activity ── */}
      {activeTab === 'activity' && (
        <div style={{
          background: '#ffffff',
          borderRadius: 12,
          border: '1px solid #e2e8f0',
          padding: '20px'
        }}>
          <h3 style={{ margin: '0 0 16px', fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
            Real-Time Team Activity Log
          </h3>
          {!recentActivity || recentActivity.length === 0 ? (
            <p style={{ color: '#64748b', fontSize: 13, margin: 0 }}>No recent team activity recorded today.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {recentActivity.map((act, idx) => (
                <div key={idx} style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 16px',
                  background: '#f8fafc',
                  borderRadius: 8,
                  border: '1px solid #f1f5f9'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ fontSize: 18 }}>⚡</div>
                    <div>
                      <div style={{ fontWeight: 600, color: '#0f172a', fontSize: 13 }}>
                        {act.employeeName}
                      </div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>
                        {act.message}
                      </div>
                    </div>
                  </div>
                  <div style={{ fontSize: 12, color: '#94a3b8' }}>
                    {act.createdAt ? new Date(act.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Tab 5: ML Workforce Intelligence ── */}
      {activeTab === 'ml' && (
        <MLIntelligenceSection department={department} />
      )}
    </div>
  );
};

export default ManagerDashboard;
