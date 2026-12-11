import React, { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  getLeavePolicies,
  upsertLeavePolicy,
  toggleLeavePolicyStatus,
  getLeaveBalances,
  getLeaveTransactions,
  processLeaveAccruals,
  adjustLeaveBalance,
  applyLeave,
  getMyLeaves,
  getLeaves,
  approveLeave,
  rejectLeave,
  requestInfoLeave,
  cancelLeave,
  getTeamLeaveCalendar,
  submitPermissionRequest,
  getPermissionRequests,
  reviewPermissionRequest
} from '../services/api';
import { getCurrentUser, isAdminUser, isManagerOrAdminUser } from '../utils/authRole';
import {
  IconCalendar,
  IconCheckCircle,
  IconAlertCircle,
  IconClock,
  IconHistory,
  IconShieldCheck,
  IconFileText,
  IconPlus,
  IconRefreshCw,
  IconFilter,
  IconChevronLeft,
  IconChevronRight,
  IconSettings,
  IconUserCheck
} from '../components/AttendanceIcons';

const Leave = () => {
  const location = useLocation();
  const initialTab = new URLSearchParams(location.search).get('tab') || 'overview';
  const currentUser = getCurrentUser();
  const isAdminOrHR = isAdminUser(currentUser) || currentUser.role === 'HR';
  const isManagerOrAdmin = isManagerOrAdminUser(currentUser) || currentUser.role === 'HR';

  // Navigation tab state: 'overview' | 'apply' | 'my_leaves' | 'permissions' | 'team_calendar' | 'approvals' | 'policies' | 'ledger'
  const [activeTab, setActiveTab] = useState(initialTab);

  // Approval filters
  const [approvalSearch, setApprovalSearch] = useState('');
  const [approvalStartDate, setApprovalStartDate] = useState('');
  const [approvalEndDate, setApprovalEndDate] = useState('');

  // Permission Requests state
  const [permissions, setPermissions] = useState([]);
  const [permLoading, setPermLoading] = useState(false);
  const [permFilter, setPermFilter] = useState('All');
  const [permForm, setPermForm] = useState({
    date: new Date().toISOString().split('T')[0],
    startTime: '15:00',
    endTime: '17:00',
    permissionType: 'personal',
    reason: ''
  });
  const [permSubmitting, setPermSubmitting] = useState(false);

  // Balances state
  const [balances, setBalances] = useState([]);
  const [balancesLoading, setBalancesLoading] = useState(false);

  // Policies state
  const [policies, setPolicies] = useState([]);
  const [policiesLoading, setPoliciesLoading] = useState(false);

  // Application form state
  const [applyForm, setApplyForm] = useState({
    leavePolicyId: '',
    startDate: '',
    endDate: '',
    reason: '',
    attachmentName: '',
    isHalfDay: false,
    halfDayType: 'first_half'
  });
  const [calculatedDays, setCalculatedDays] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  // My leaves state
  const [myLeaves, setMyLeaves] = useState([]);
  const [myLeavesLoading, setMyLeavesLoading] = useState(false);

  // Approval inbox state
  const [approvals, setApprovals] = useState([]);
  const [approvalsLoading, setApprovalsLoading] = useState(false);
  const [approvalFilter, setApprovalFilter] = useState('Pending');

  // Team calendar state
  const currentMonthStr = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  const [calendarMonth, setCalendarMonth] = useState(currentMonthStr);
  const [teamCalendarLeaves, setTeamCalendarLeaves] = useState([]);
  const [calendarLoading, setCalendarLoading] = useState(false);

  // Ledger state
  const [transactions, setTransactions] = useState([]);
  const [transactionsLoading, setTransactionsLoading] = useState(false);

  // Modal dialog states
  const [reviewDialog, setReviewDialog] = useState({ open: false, leaveId: null, action: null, comments: '' });
  const [policyModal, setPolicyModal] = useState({ open: false, policy: null });
  const [adjustModal, setAdjustModal] = useState({ open: false, employeeId: currentUser._id, leavePolicyId: '', amount: 1, reason: '' });

  // ── Calculate working days between two dates excluding weekends ──
  const calculateDays = (startStr, endStr) => {
    if (!startStr || !endStr) return 0;
    const start = new Date(startStr);
    const end = new Date(endStr);
    if (start > end) return 0;
    let count = 0;
    const cur = new Date(start);
    while (cur <= end) {
      const d = cur.getDay();
      if (d !== 0 && d !== 6) count++;
      cur.setDate(cur.getDate() + 1);
    }
    return Math.max(1, count);
  };

  useEffect(() => {
    setCalculatedDays(calculateDays(applyForm.startDate, applyForm.endDate));
  }, [applyForm.startDate, applyForm.endDate]);

  // ── Fetchers ──
  const fetchBalances = useCallback(async () => {
    setBalancesLoading(true);
    try {
      const res = await getLeaveBalances();
      if (res.data?.success) {
        setBalances(res.data.balances || []);
        if (res.data.balances?.length > 0 && !applyForm.leavePolicyId) {
          setApplyForm(prev => ({ ...prev, leavePolicyId: res.data.balances[0].policyId }));
        }
      }
    } catch (err) {
      console.error('Error fetching balances:', err);
    } finally {
      setBalancesLoading(false);
    }
  }, [applyForm.leavePolicyId]);

  const fetchPolicies = useCallback(async () => {
    setPoliciesLoading(true);
    try {
      const res = await getLeavePolicies();
      if (res.data?.success) {
        setPolicies(res.data.policies || []);
      }
    } catch (err) {
      console.error('Error fetching policies:', err);
    } finally {
      setPoliciesLoading(false);
    }
  }, []);

  const fetchMyLeaves = useCallback(async () => {
    setMyLeavesLoading(true);
    try {
      const res = await getMyLeaves();
      if (res.data?.success) {
        setMyLeaves(res.data.leaves || []);
      }
    } catch (err) {
      console.error('Error fetching my leaves:', err);
    } finally {
      setMyLeavesLoading(false);
    }
  }, []);

  const fetchApprovals = useCallback(async () => {
    setApprovalsLoading(true);
    try {
      const res = await getLeaves({
        status: approvalFilter !== 'All' ? approvalFilter : undefined,
        search: approvalSearch.trim() || undefined,
        startDate: approvalStartDate || undefined,
        endDate: approvalEndDate || undefined
      });
      setApprovals(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Error fetching approvals:', err);
    } finally {
      setApprovalsLoading(false);
    }
  }, [approvalFilter, approvalSearch, approvalStartDate, approvalEndDate]);

  const fetchPermissions = useCallback(async () => {
    setPermLoading(true);
    try {
      const res = await getPermissionRequests({
        status: permFilter !== 'All' ? permFilter : undefined
      });
      setPermissions(res.data?.permissions || []);
    } catch (err) {
      console.error('Error fetching permissions:', err);
    } finally {
      setPermLoading(false);
    }
  }, [permFilter]);

  const fetchTeamCalendar = useCallback(async (month) => {
    setCalendarLoading(true);
    try {
      const res = await getTeamLeaveCalendar({ month });
      if (res.data?.success) {
        setTeamCalendarLeaves(res.data.leaves || []);
      }
    } catch (err) {
      console.error('Error fetching team calendar:', err);
    } finally {
      setCalendarLoading(false);
    }
  }, []);

  const fetchTransactions = useCallback(async () => {
    setTransactionsLoading(true);
    try {
      const res = await getLeaveTransactions();
      if (res.data?.success) {
        setTransactions(res.data.transactions || []);
      }
    } catch (err) {
      console.error('Error fetching ledger transactions:', err);
    } finally {
      setTransactionsLoading(false);
    }
  }, []);

  // Initial load
  useEffect(() => {
    fetchBalances();
    fetchPolicies();
    fetchMyLeaves();
  }, [fetchBalances, fetchPolicies, fetchMyLeaves]);

  // Tab switch effect
  useEffect(() => {
    if (activeTab === 'approvals' && isManagerOrAdmin) {
      fetchApprovals();
    } else if (activeTab === 'permissions') {
      fetchPermissions();
    } else if (activeTab === 'team_calendar') {
      fetchTeamCalendar(calendarMonth);
    } else if (activeTab === 'ledger') {
      fetchTransactions();
    }
  }, [activeTab, calendarMonth, isManagerOrAdmin, fetchApprovals, fetchPermissions, fetchTeamCalendar, fetchTransactions]);

  const handleSubmitPermission = async (e) => {
    e.preventDefault();
    if (!permForm.reason.trim()) {
      toast.error('Reason is required for permission request.');
      return;
    }
    setPermSubmitting(true);
    try {
      await submitPermissionRequest(permForm);
      toast.success('Permission request submitted.');
      setPermForm(p => ({ ...p, reason: '' }));
      fetchPermissions();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Permission submission failed.');
    } finally {
      setPermSubmitting(false);
    }
  };

  const handleReviewPermission = async (id, decision) => {
    let comments = 'Approved by Manager';
    if (decision === 'Rejected') {
      comments = window.prompt('Enter rejection reason:');
      if (!comments || !comments.trim()) return;
    }
    try {
      await reviewPermissionRequest(id, { decision, comments });
      toast.success(`Permission request ${decision.toLowerCase()}.`);
      fetchPermissions();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Permission review failed.');
    }
  };

  // ── Handlers ──
  const handleApply = async (e) => {
    e.preventDefault();
    if (!applyForm.leavePolicyId || !applyForm.startDate || !applyForm.endDate || !applyForm.reason.trim()) {
      toast.error('Please complete all required fields.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await applyLeave(applyForm);
      toast.success(res.data.message || 'Leave request submitted successfully.');
      setApplyForm({
        leavePolicyId: policies[0]?._id || '',
        startDate: '',
        endDate: '',
        reason: '',
        attachmentName: ''
      });
      fetchBalances();
      fetchMyLeaves();
      setActiveTab('my_leaves');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit leave request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReviewAction = async () => {
    const { leaveId, action, comments } = reviewDialog;
    if (!leaveId || !action) return;

    try {
      if (action === 'approve') {
        await approveLeave(leaveId, { comments });
        toast.success('Leave request approved.');
      } else if (action === 'reject') {
        await rejectLeave(leaveId, { comments });
        toast.success('Leave request rejected.');
      } else if (action === 'request-info') {
        await requestInfoLeave(leaveId, { comments });
        toast.success('Additional information requested.');
      }
      setReviewDialog({ open: false, leaveId: null, action: null, comments: '' });
      fetchApprovals();
      fetchBalances();
    } catch (err) {
      toast.error(err.response?.data?.message || `Failed to ${action} leave.`);
    }
  };

  const handleCancelLeave = async (id) => {
    if (!window.confirm('Are you sure you want to cancel this leave? If approved, days will be restored to your balance.')) return;
    try {
      const res = await cancelLeave(id, { reason: 'Cancelled by employee' });
      toast.success(res.data.message || 'Leave cancelled.');
      fetchMyLeaves();
      fetchBalances();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to cancel leave.');
    }
  };

  const handleTriggerAccrual = async () => {
    try {
      const res = await processLeaveAccruals({});
      toast.success(res.data.message || 'Accruals processed successfully.');
      fetchBalances();
      fetchTransactions();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to process accruals.');
    }
  };

  const handleAdjustBalance = async (e) => {
    e.preventDefault();
    try {
      await adjustLeaveBalance(adjustModal);
      toast.success('Manual balance adjustment saved to ledger.');
      setAdjustModal({ open: false, employeeId: currentUser._id, leavePolicyId: '', amount: 1, reason: '' });
      fetchBalances();
      fetchTransactions();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Adjustment failed.');
    }
  };

  const handleTogglePolicyStatus = async (id, newActive) => {
    try {
      const res = await toggleLeavePolicyStatus(id, newActive);
      toast.success(res.data.message || 'Policy status updated.');
      fetchPolicies();
      fetchBalances();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update policy status.');
    }
  };

  const handleSavePolicy = async (e) => {
    e.preventDefault();
    try {
      await upsertLeavePolicy(policyModal.policy);
      toast.success('Leave policy saved.');
      setPolicyModal({ open: false, policy: null });
      fetchPolicies();
      fetchBalances();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save policy.');
    }
  };

  // Helper: Month navigation
  const handleCalendarMonthChange = (offset) => {
    const [year, month] = calendarMonth.split('-').map(Number);
    const d = new Date(year, month - 1 + offset, 1);
    const mStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    setCalendarMonth(mStr);
  };

  // Selected policy details for apply form
  const selectedPolicy = policies.find(p => p._id === applyForm.leavePolicyId);
  const selectedBalance = balances.find(b => b.policyId === applyForm.leavePolicyId);

  return (
    <div>
      {/* ── Page Header ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 800, color: 'var(--text-primary)' }}>
            Leave Management & Balance Ledger
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 4 }}>
            Configurable corporate policies, immutable ledger-based balance accounting, multi-level approvals, and synchronized calendar tracking
          </p>
        </div>

        {/* Tab Navigation Bar */}
        <div style={{ display: 'flex', gap: 6, background: '#f1f5f9', padding: 4, borderRadius: 10, flexWrap: 'wrap' }}>
          {[
            { id: 'overview', label: 'Overview', icon: IconCalendar },
            { id: 'apply', label: 'Apply Leave', icon: IconPlus },
            { id: 'my_leaves', label: 'My Requests', icon: IconHistory },
            { id: 'permissions', label: 'Permissions', icon: IconClock },
            { id: 'team_calendar', label: 'Team Calendar', icon: IconUserCheck },
            ...(isManagerOrAdmin ? [{ id: 'approvals', label: 'Approval Inbox', icon: IconCheckCircle }] : []),
            ...(isAdminOrHR ? [{ id: 'policies', label: 'Policies', icon: IconSettings }] : []),
            { id: 'ledger', label: 'Balance Ledger', icon: IconFileText }
          ].map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '7px 12px',
                  fontSize: 12,
                  fontWeight: 600,
                  borderRadius: 6,
                  border: 'none',
                  cursor: 'pointer',
                  background: isActive ? '#ffffff' : 'transparent',
                  color: isActive ? '#2563eb' : '#475569',
                  boxShadow: isActive ? '0 1px 3px rgba(0,0,0,0.08)' : 'none'
                }}
              >
                <Icon size={14} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── TAB 1: OVERVIEW & BALANCE CARDS ── */}
      {activeTab === 'overview' && (
        <>
          {/* Balance Cards Grid */}
          <div style={{ marginBottom: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                  Available Leave Entitlements
                </h3>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  Calculated from persistent ledger transactions for {currentUser.name || 'Verified Employee'}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                {isAdminOrHR && (
                  <button
                    onClick={handleTriggerAccrual}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '6px 12px',
                      borderRadius: 6,
                      background: '#f8fafc',
                      border: '1px solid #cbd5e1',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    <IconRefreshCw size={13} />
                    Process Accruals
                  </button>
                )}
                <button
                  onClick={() => setActiveTab('apply')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 14px',
                    borderRadius: 6,
                    background: '#2563eb',
                    color: '#ffffff',
                    border: 'none',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  <IconPlus size={14} />
                  Request Leave
                </button>
              </div>
            </div>

            {balancesLoading ? (
              <div style={{ textAlign: 'center', padding: '40px 0', color: '#64748b' }}>
                Computing balances from transaction ledger...
              </div>
            ) : balances.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: '30px 0', color: '#64748b' }}>
                No active leave policies configured.
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
                {balances.map(b => (
                  <div key={b.policyId} className="card" style={{ background: '#ffffff', border: '1px solid #e2e8f0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                      <div>
                        <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 4, background: '#eff6ff', color: '#2563eb' }}>
                          {b.code}
                        </span>
                        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', marginTop: 6 }}>
                          {b.name}
                        </div>
                      </div>
                      <span style={{ fontSize: 11, color: b.isPaid ? '#059669' : '#64748b', fontWeight: 600 }}>
                        {b.isPaid ? 'Paid' : 'Unpaid'}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 14 }}>
                      <span style={{ fontFamily: 'var(--font-display)', fontSize: 30, fontWeight: 800, color: b.available > 0 ? '#059669' : '#dc2626' }}>
                        {b.available}
                      </span>
                      <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>days remaining</span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, borderTop: '1px solid #f1f5f9', paddingTop: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b' }}>
                        <span>Total Credited:</span>
                        <strong style={{ color: '#0f172a' }}>{b.credited} d</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b' }}>
                        <span>Consumed:</span>
                        <strong style={{ color: '#0f172a' }}>{b.consumed} d</strong>
                      </div>
                      {b.pending > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', color: '#d97706' }}>
                          <span>In Pipeline:</span>
                          <strong>{b.pending} d</strong>
                        </div>
                      )}
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b' }}>
                        <span>Accrual Cycle:</span>
                        <span style={{ textTransform: 'capitalize' }}>{b.accrualFrequency}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Requests Section */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                Recent Personal Requests
              </h3>
              <button
                onClick={() => setActiveTab('my_leaves')}
                style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
              >
                View Full History →
              </button>
            </div>

            {myLeaves.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '30px 0', color: '#64748b', fontSize: 13 }}>
                No leave requests filed yet. Click "Request Leave" above to apply.
              </div>
            ) : (
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Leave Type</th>
                      <th>Dates</th>
                      <th>Days</th>
                      <th>Reason</th>
                      <th>Status</th>
                      <th>Applied On</th>
                    </tr>
                  </thead>
                  <tbody>
                    {myLeaves.slice(0, 5).map(l => (
                      <tr key={l._id}>
                        <td style={{ fontWeight: 600 }}>{l.leaveType}</td>
                        <td style={{ fontSize: 12 }}>
                          {new Date(l.startDate).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })} – {new Date(l.endDate).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
                        </td>
                        <td style={{ fontWeight: 600 }}>{l.days} working day(s)</td>
                        <td style={{ fontSize: 12, maxWidth: 220 }}>{l.reason}</td>
                        <td>
                          <span className={`status-badge status-${l.status.toLowerCase()}`}>
                            {l.status}
                          </span>
                        </td>
                        <td style={{ fontSize: 12, color: '#64748b' }}>
                          {new Date(l.createdAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* ── TAB 2: APPLY FOR LEAVE ── */}
      {activeTab === 'apply' && (
        <div style={{ maxWidth: 640, margin: '0 auto' }}>
          <div className="card">
            <h3 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)', marginTop: 0, marginBottom: 4 }}>
              Submit Leave Application
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 20 }}>
              Working days are automatically calculated excluding scheduled weekends. Balances are validated against your ledger.
            </p>

            <form onSubmit={handleApply}>
              {/* Policy selector */}
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#334155', marginBottom: 6 }}>
                  Leave Policy:
                </label>
                <select
                  required
                  value={applyForm.leavePolicyId}
                  onChange={(e) => setApplyForm(prev => ({ ...prev, leavePolicyId: e.target.value }))}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                >
                  {policies.map(p => {
                    const b = balances.find(item => item.policyId === p._id);
                    return (
                      <option key={p._id} value={p._id}>
                        {p.name} ({p.code}) — {b ? `${b.available} days available` : `${p.annualEntitlement}d annual`}
                      </option>
                    );
                  })}
                </select>
                {selectedBalance && (
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                    Remaining ledger balance: <strong style={{ color: '#059669' }}>{selectedBalance.available} days</strong> • Max consecutive: {selectedPolicy?.maxConsecutiveDays || 14} days
                  </div>
                )}
              </div>

              {/* Date pickers */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 16 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#334155', marginBottom: 6 }}>
                    Start Date:
                  </label>
                  <input
                    type="date"
                    required
                    value={applyForm.startDate}
                    onChange={(e) => setApplyForm(prev => ({ ...prev, startDate: e.target.value }))}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#334155', marginBottom: 6 }}>
                    End Date:
                  </label>
                  <input
                    type="date"
                    required
                    disabled={applyForm.isHalfDay}
                    value={applyForm.endDate}
                    onChange={(e) => setApplyForm(prev => ({ ...prev, endDate: e.target.value }))}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13, background: applyForm.isHalfDay ? '#f1f5f9' : '#fff' }}
                  />
                </div>
              </div>

              {/* Half-Day Toggle */}
              <div style={{ marginBottom: 16, padding: '10px 14px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={applyForm.isHalfDay}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setApplyForm(prev => ({
                        ...prev,
                        isHalfDay: checked,
                        endDate: checked ? prev.startDate : prev.endDate
                      }));
                      setCalculatedDays(checked ? 0.5 : calculateDays(applyForm.startDate, applyForm.endDate));
                    }}
                  />
                  Request as Half-Day Leave (0.5 day)
                </label>
                {applyForm.isHalfDay && (
                  <select
                    value={applyForm.halfDayType}
                    onChange={(e) => setApplyForm(prev => ({ ...prev, halfDayType: e.target.value }))}
                    style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12 }}
                  >
                    <option value="first_half">First Half (Morning)</option>
                    <option value="second_half">Second Half (Afternoon)</option>
                  </select>
                )}
              </div>

              {/* Working days pill */}
              {calculatedDays > 0 && (
                <div style={{ padding: '10px 14px', background: '#eff6ff', borderRadius: 8, border: '1px solid #bfdbfe', marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 13, color: '#1e40af', fontWeight: 600 }}>
                    Calculated Working Duration (Excluding Weekends):
                  </span>
                  <strong style={{ fontSize: 15, color: '#1d4ed8' }}>{calculatedDays} working day(s)</strong>
                </div>
              )}

              {/* Reason */}
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#334155', marginBottom: 6 }}>
                  Reason for Leave:
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Provide detailed justification for your leave request..."
                  value={applyForm.reason}
                  onChange={(e) => setApplyForm(prev => ({ ...prev, reason: e.target.value }))}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                />
              </div>

              {/* Optional attachment indicator */}
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#334155', marginBottom: 6 }}>
                  Supporting Document / Medical Proof (Optional):
                </label>
                <input
                  type="text"
                  placeholder="e.g. Medical_Certificate_Hospital_Nov2026.pdf"
                  value={applyForm.attachmentName}
                  onChange={(e) => setApplyForm(prev => ({ ...prev, attachmentName: e.target.value }))}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setActiveTab('overview')}
                  style={{ padding: '9px 16px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', fontSize: 13, cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ padding: '9px 20px', borderRadius: 6, border: 'none', background: '#2563eb', color: '#fff', fontSize: 13, fontWeight: 700, cursor: submitting ? 'not-allowed' : 'pointer' }}
                >
                  {submitting ? 'Submitting...' : 'Submit Leave Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── TAB 3: MY LEAVE REQUESTS & CANCEL ── */}
      {activeTab === 'my_leaves' && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                Personal Leave Request Pipeline
              </h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                Track approval stage progress, reviewer feedback, and cancellation options
              </div>
            </div>

            <button
              onClick={() => setActiveTab('apply')}
              style={{ padding: '6px 14px', borderRadius: 6, background: '#2563eb', color: '#fff', border: 'none', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
            >
              + Apply New Leave
            </button>
          </div>

          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Leave Type</th>
                  <th>Dates</th>
                  <th>Working Days</th>
                  <th>Reason</th>
                  <th>Status</th>
                  <th>Approval Level</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {myLeavesLoading ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '30px 0', color: '#64748b' }}>
                      Loading leave requests...
                    </td>
                  </tr>
                ) : myLeaves.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '30px 0', color: '#64748b' }}>
                      No leave requests filed yet.
                    </td>
                  </tr>
                ) : (
                  myLeaves.map(l => (
                    <tr key={l._id}>
                      <td style={{ fontWeight: 600 }}>{l.leaveType}</td>
                      <td style={{ fontSize: 12 }}>
                        {new Date(l.startDate).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })} – {new Date(l.endDate).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
                      </td>
                      <td style={{ fontWeight: 600 }}>{l.days} days</td>
                      <td style={{ fontSize: 12, maxWidth: 220 }}>
                        {l.reason}
                        {l.comments && (
                          <div style={{ color: '#64748b', fontSize: 11, marginTop: 4, fontStyle: 'italic' }}>
                            Note: {l.comments}
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={`status-badge status-${l.status.toLowerCase()}`}>
                          {l.status}
                        </span>
                      </td>
                      <td style={{ fontSize: 11, color: '#64748b' }}>
                        {l.status === 'Approved' ? `Approved by ${l.reviewedBy || 'HR'}` :
                         l.status === 'Rejected' ? `Rejected by ${l.reviewedBy || 'Management'}` :
                         l.status === 'Cancelled' ? 'Cancelled' :
                         `Pending: ${l.approvalWorkflow?.requiredLevels?.[l.approvalWorkflow?.currentLevelIndex || 0] || 'Management'}`}
                      </td>
                      <td>
                        {['Pending', 'Approved'].includes(l.status) && (
                          <button
                            onClick={() => handleCancelLeave(l._id)}
                            style={{ padding: '4px 8px', background: '#fee2e2', color: '#991b1b', border: '1px solid #fecaca', borderRadius: 4, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                          >
                            Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 4: TEAM LEAVE CALENDAR ── */}
      {activeTab === 'team_calendar' && (
        <div>
          <div className="card" style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <button
                  onClick={() => handleCalendarMonthChange(-1)}
                  style={{ width: 32, height: 32, borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <IconChevronLeft size={16} />
                </button>
                <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)' }}>
                  {new Date(`${calendarMonth}-01T00:00:00`).toLocaleString('en-US', { month: 'long', year: 'numeric' })}
                </div>
                <button
                  onClick={() => handleCalendarMonthChange(1)}
                  style={{ width: 32, height: 32, borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <IconChevronRight size={16} />
                </button>
              </div>

              <div style={{ fontSize: 13, color: '#64748b' }}>
                Total Scheduled Team Leaves: <strong>{teamCalendarLeaves.length}</strong>
              </div>
            </div>
          </div>

          <div className="card">
            <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 14 }}>
              Department Scheduled Leaves
            </h3>

            {calendarLoading ? (
              <div style={{ textAlign: 'center', padding: '40px 0', color: '#64748b' }}>
                Loading team schedule...
              </div>
            ) : teamCalendarLeaves.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '30px 0', color: '#64748b', fontSize: 13 }}>
                No colleagues scheduled on leave during {calendarMonth}.
              </div>
            ) : (
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Department</th>
                      <th>Leave Type</th>
                      <th>Leave Dates</th>
                      <th>Days</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {teamCalendarLeaves.map(l => (
                      <tr key={l._id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{l.employee?.name || l.employeeName}</div>
                          <div style={{ fontSize: 11, color: '#64748b' }}>{l.employee?.email}</div>
                        </td>
                        <td>{l.department}</td>
                        <td style={{ fontWeight: 600 }}>{l.leaveType}</td>
                        <td style={{ fontSize: 12 }}>
                          {new Date(l.startDate).toLocaleDateString([], { month: 'short', day: 'numeric' })} – {new Date(l.endDate).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
                        </td>
                        <td style={{ fontWeight: 600 }}>{l.days} days</td>
                        <td>
                          <span className={`status-badge status-${l.status.toLowerCase()}`}>
                            {l.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── TAB: PERMISSIONS (Short / Hourly Permissions) ── */}
      {activeTab === 'permissions' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <h3 style={{ marginTop: 0, fontSize: 16, fontWeight: 700 }}>Submit Short / Hourly Permission Request</h3>
            <form onSubmit={handleSubmitPermission} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, alignItems: 'end' }}>
              <div>
                <label className="form-label">Date</label>
                <input type="date" className="form-input" value={permForm.date} onChange={e => setPermForm(p => ({ ...p, date: e.target.value }))} required />
              </div>
              <div>
                <label className="form-label">Start Time</label>
                <input type="time" className="form-input" value={permForm.startTime} onChange={e => setPermForm(p => ({ ...p, startTime: e.target.value }))} required />
              </div>
              <div>
                <label className="form-label">End Time</label>
                <input type="time" className="form-input" value={permForm.endTime} onChange={e => setPermForm(p => ({ ...p, endTime: e.target.value }))} required />
              </div>
              <div>
                <label className="form-label">Type</label>
                <select className="form-input" value={permForm.permissionType} onChange={e => setPermForm(p => ({ ...p, permissionType: e.target.value }))}>
                  <option value="personal">Personal</option>
                  <option value="early_leave">Early Leave</option>
                  <option value="late_arrival">Late Arrival</option>
                  <option value="mid_day_break">Mid-day Break</option>
                  <option value="official_errand">Official Errand</option>
                </select>
              </div>
              <div style={{ gridColumn: 'span 2' }}>
                <label className="form-label">Reason *</label>
                <input type="text" className="form-input" placeholder="Brief reason for permission..." value={permForm.reason} onChange={e => setPermForm(p => ({ ...p, reason: e.target.value }))} required />
              </div>
              <button type="submit" className="btn-primary" disabled={permSubmitting}>
                {permSubmitting ? 'Submitting...' : 'Submit Permission'}
              </button>
            </form>
          </div>

          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                {isManagerOrAdmin ? 'Department Permission Requests' : 'My Permission Requests'} ({permissions.length})
              </h3>
              <div style={{ display: 'flex', gap: 6 }}>
                {['All', 'Pending', 'Approved', 'Rejected'].map(st => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setPermFilter(st)}
                    style={{
                      padding: '5px 11px', fontSize: 12, fontWeight: 600, borderRadius: 6, border: 'none', cursor: 'pointer',
                      background: permFilter === st ? '#2563eb' : '#f1f5f9',
                      color: permFilter === st ? '#ffffff' : '#475569'
                    }}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
            {permLoading ? (
              <p style={{ color: 'var(--text-muted)' }}>Loading permission requests...</p>
            ) : permissions.length === 0 ? (
              <p style={{ color: 'var(--text-muted)' }}>No permission requests found.</p>
            ) : (
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr><th>Employee</th><th>Date</th><th>Time Window</th><th>Type</th><th>Reason</th><th>Status</th>{isManagerOrAdmin && <th>Actions</th>}</tr>
                  </thead>
                  <tbody>
                    {permissions.map(pm => (
                      <tr key={pm._id}>
                        <td><strong>{pm.employee?.name || pm.employeeName}</strong></td>
                        <td>{pm.date}</td>
                        <td>{pm.startTime} – {pm.endTime} ({pm.durationMinutes}m)</td>
                        <td style={{ textTransform: 'capitalize' }}>{String(pm.permissionType || '').replace(/_/g, ' ')}</td>
                        <td>{pm.reason}{pm.decisionComments ? <div style={{ fontSize: 11, color: '#64748b' }}>Note: {pm.decisionComments}</div> : null}</td>
                        <td><span className={`status-badge status-${String(pm.status).toLowerCase()}`}>{pm.status}</span></td>
                        {isManagerOrAdmin && (
                          <td>
                            {pm.status === 'Pending' && String(pm.employee?._id || pm.employee) !== String(currentUser.id || currentUser._id) ? (
                              <div style={{ display: 'flex', gap: 6 }}>
                                <button type="button" onClick={() => handleReviewPermission(pm._id, 'Approved')} style={{ padding: '4px 9px', background: '#059669', color: '#fff', border: 'none', borderRadius: 4, fontSize: 11, cursor: 'pointer' }}>Approve</button>
                                <button type="button" onClick={() => handleReviewPermission(pm._id, 'Rejected')} style={{ padding: '4px 9px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: 4, fontSize: 11, cursor: 'pointer' }}>Reject</button>
                              </div>
                            ) : (
                              <span style={{ fontSize: 11, color: '#64748b' }}>{pm.reviewedByName ? `By ${pm.reviewedByName}` : '—'}</span>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── TAB 5: APPROVAL INBOX (Manager / HR / Admin) ── */}
      {activeTab === 'approvals' && isManagerOrAdmin && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                Leave Requests Approval Queue
              </h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                Review, approve, or reject employee leave requests with automatic balance deduction and alerts
              </div>
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="text"
                className="form-input"
                placeholder="Search employee..."
                value={approvalSearch}
                onChange={e => setApprovalSearch(e.target.value)}
                style={{ width: 160, padding: '5px 10px', fontSize: 12 }}
              />
              <input
                type="date"
                className="form-input"
                value={approvalStartDate}
                onChange={e => setApprovalStartDate(e.target.value)}
                style={{ width: 'auto', padding: '5px 8px', fontSize: 12 }}
                aria-label="Filter from date"
              />
              <input
                type="date"
                className="form-input"
                value={approvalEndDate}
                onChange={e => setApprovalEndDate(e.target.value)}
                style={{ width: 'auto', padding: '5px 8px', fontSize: 12 }}
                aria-label="Filter to date"
              />
              {['Pending', 'Approved', 'Rejected', 'All'].map(st => (
                <button
                  key={st}
                  onClick={() => setApprovalFilter(st)}
                  style={{
                    padding: '6px 12px',
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: 6,
                    border: 'none',
                    cursor: 'pointer',
                    background: approvalFilter === st ? '#2563eb' : '#f1f5f9',
                    color: approvalFilter === st ? '#ffffff' : '#475569'
                  }}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Leave Type</th>
                  <th>Dates</th>
                  <th>Days</th>
                  <th>Reason</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {approvalsLoading ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '30px 0', color: '#64748b' }}>
                      Loading approval queue...
                    </td>
                  </tr>
                ) : approvals.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '30px 0', color: '#64748b' }}>
                      No {approvalFilter.toLowerCase()} leave requests found.
                    </td>
                  </tr>
                ) : (
                  approvals.map(l => (
                    <tr key={l._id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{l.employee?.name || l.employeeName}</div>
                        <div style={{ fontSize: 11, color: '#64748b' }}>{l.employee?.email} • {l.department}</div>
                      </td>
                      <td style={{ fontWeight: 600 }}>{l.leaveType}</td>
                      <td style={{ fontSize: 12 }}>
                        {new Date(l.startDate).toLocaleDateString([], { month: 'short', day: 'numeric' })} – {new Date(l.endDate).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
                      </td>
                      <td style={{ fontWeight: 600 }}>{l.days} days</td>
                      <td style={{ fontSize: 12, maxWidth: 220 }}>
                        {l.reason}
                        {l.attachmentName && (
                          <div style={{ color: '#2563eb', fontSize: 11, marginTop: 2 }}>
                            📎 {l.attachmentName}
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={`status-badge status-${l.status.toLowerCase()}`}>
                          {l.status}
                        </span>
                      </td>
                      <td>
                        {l.status === 'Pending' || l.status === 'Info_Requested' ? (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              onClick={() => setReviewDialog({ open: true, leaveId: l._id, action: 'approve', comments: 'Approved' })}
                              style={{ padding: '4px 10px', background: '#059669', color: '#fff', border: 'none', borderRadius: 4, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                            >
                              Approve
                            </button>
                            <button
                              onClick={() => setReviewDialog({ open: true, leaveId: l._id, action: 'reject', comments: '' })}
                              style={{ padding: '4px 10px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: 4, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                            >
                              Reject
                            </button>
                            <button
                              onClick={() => setReviewDialog({ open: true, leaveId: l._id, action: 'request-info', comments: '' })}
                              style={{ padding: '4px 8px', background: '#f8fafc', color: '#334155', border: '1px solid #cbd5e1', borderRadius: 4, fontSize: 11, cursor: 'pointer' }}
                            >
                              Info
                            </button>
                          </div>
                        ) : (
                          <span style={{ fontSize: 11, color: '#64748b' }}>Reviewed</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 6: POLICY SETTINGS (HR / Admin) ── */}
      {activeTab === 'policies' && isAdminOrHR && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                Corporate Leave Policies
              </h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                Configure statutory entitlements, accrual frequencies, carry-forward limits, and approval chains
              </div>
            </div>

            <button
              onClick={() => setPolicyModal({
                open: true,
                policy: {
                  name: '',
                  code: '',
                  description: '',
                  annualEntitlement: 10,
                  accrualFrequency: 'annual',
                  carryForwardLimit: 0,
                  maxConsecutiveDays: 7,
                  isPaid: true,
                  active: true
                }
              })}
              style={{ padding: '6px 14px', borderRadius: 6, background: '#2563eb', color: '#fff', border: 'none', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
            >
              + Create Policy
            </button>
          </div>

          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Policy Name</th>
                  <th>Code</th>
                  <th>Annual Entitlement</th>
                  <th>Accrual Frequency</th>
                  <th>Carry Forward</th>
                  <th>Max Consecutive</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {policiesLoading ? (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: '30px 0', color: '#64748b' }}>
                      Loading policies...
                    </td>
                  </tr>
                ) : policies.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: '30px 0', color: '#64748b' }}>
                      No policies configured.
                    </td>
                  </tr>
                ) : (
                  policies.map(p => (
                    <tr key={p._id}>
                      <td style={{ fontWeight: 600 }}>{p.name}</td>
                      <td>
                        <span style={{ padding: '2px 6px', background: '#f1f5f9', borderRadius: 4, fontWeight: 700, fontSize: 11 }}>
                          {p.code}
                        </span>
                      </td>
                      <td style={{ fontWeight: 600 }}>{p.annualEntitlement} days</td>
                      <td style={{ textTransform: 'capitalize' }}>{p.accrualFrequency}</td>
                      <td>{p.carryForwardLimit} days max</td>
                      <td>{p.maxConsecutiveDays} days</td>
                      <td>{p.isPaid ? 'Paid' : 'Unpaid'}</td>
                      <td>
                        <span className={`status-badge status-${p.active ? 'active' : 'inactive'}`}>
                          {p.active ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            onClick={() => handleTogglePolicyStatus(p._id, !p.active)}
                            style={{
                              padding: '4px 8px',
                              background: p.active ? '#fee2e2' : '#d1fae5',
                              color: p.active ? '#991b1b' : '#065f46',
                              border: 'none',
                              borderRadius: 4,
                              fontSize: 11,
                              fontWeight: 600,
                              cursor: 'pointer'
                            }}
                          >
                            {p.active ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            onClick={() => setPolicyModal({ open: true, policy: { ...p } })}
                            style={{ padding: '4px 8px', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 4, fontSize: 11, cursor: 'pointer' }}
                          >
                            Edit
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 7: LEAVE BALANCE LEDGER ── */}
      {activeTab === 'ledger' && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                Persistent Leave Transaction Ledger
              </h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                Immutable audit record of all accruals, consumptions, cancellations, and HR adjustments
              </div>
            </div>

            {isAdminOrHR && (
              <button
                onClick={() => setAdjustModal({ open: true, employeeId: currentUser._id, leavePolicyId: policies[0]?._id || '', amount: 1, reason: '' })}
                style={{ padding: '6px 14px', borderRadius: 6, background: '#0f172a', color: '#fff', border: 'none', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
              >
                + Manual HR Adjustment
              </button>
            )}
          </div>

          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Transaction Type</th>
                  <th>Policy</th>
                  <th>Change (Days)</th>
                  <th>Reason / Details</th>
                  <th>Authorized By</th>
                </tr>
              </thead>
              <tbody>
                {transactionsLoading ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '30px 0', color: '#64748b' }}>
                      Loading ledger transactions...
                    </td>
                  </tr>
                ) : transactions.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '30px 0', color: '#64748b' }}>
                      No ledger transactions recorded yet.
                    </td>
                  </tr>
                ) : (
                  transactions.map(t => (
                    <tr key={t._id}>
                      <td style={{ fontSize: 12, color: '#64748b' }}>
                        {new Date(t.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                      </td>
                      <td>
                        <span style={{
                          padding: '3px 8px',
                          borderRadius: 4,
                          fontSize: 11,
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          background: t.transactionType.includes('consumption') ? '#fee2e2' :
                                      t.transactionType.includes('reversal') ? '#ecfdf5' : '#eff6ff',
                          color: t.transactionType.includes('consumption') ? '#991b1b' :
                                 t.transactionType.includes('reversal') ? '#065f46' : '#1e40af'
                        }}>
                          {t.transactionType.replace('_', ' ')}
                        </span>
                      </td>
                      <td style={{ fontWeight: 600 }}>{t.leaveType}</td>
                      <td>
                        <strong style={{ color: t.amount > 0 ? '#059669' : '#dc2626' }}>
                          {t.amount > 0 ? `+${t.amount}` : t.amount} d
                        </strong>
                      </td>
                      <td style={{ fontSize: 12, maxWidth: 280 }}>{t.reason}</td>
                      <td style={{ fontSize: 12, color: '#475569' }}>
                        {t.performedByName || 'System Automation'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── MODAL: Review Comment Dialog ── */}
      {reviewDialog.open && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(15, 23, 42, 0.6)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999
        }}>
          <div style={{ background: '#ffffff', borderRadius: 12, padding: 24, width: '100%', maxWidth: 420 }}>
            <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 8px 0', textTransform: 'capitalize' }}>
              {reviewDialog.action.replace('-', ' ')} Leave Request
            </h3>
            <p style={{ fontSize: 13, color: '#64748b', marginBottom: 14 }}>
              Enter reviewer comments for the employee. An automated email notification will be dispatched.
            </p>

            <textarea
              rows={3}
              placeholder="Comments or notes on decision..."
              value={reviewDialog.comments}
              onChange={(e) => setReviewDialog(prev => ({ ...prev, comments: e.target.value }))}
              style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13, marginBottom: 16 }}
            />

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                onClick={() => setReviewDialog({ open: false, leaveId: null, action: null, comments: '' })}
                style={{ padding: '8px 14px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', fontSize: 13, cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleReviewAction}
                style={{
                  padding: '8px 18px',
                  borderRadius: 6,
                  border: 'none',
                  background: reviewDialog.action === 'approve' ? '#059669' : reviewDialog.action === 'reject' ? '#dc2626' : '#2563eb',
                  color: '#fff',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                Confirm {reviewDialog.action.replace('-', ' ')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: Configure Policy ── */}
      {policyModal.open && policyModal.policy && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(15, 23, 42, 0.6)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999
        }}>
          <div style={{ background: '#ffffff', borderRadius: 12, padding: 24, width: '100%', maxWidth: 480 }}>
            <h3 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 16px 0' }}>
              {policyModal.policy._id ? 'Edit Leave Policy' : 'Create Leave Policy'}
            </h3>

            <form onSubmit={handleSavePolicy}>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12, marginBottom: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Policy Name:</label>
                  <input
                    type="text"
                    required
                    value={policyModal.policy.name}
                    onChange={(e) => setPolicyModal(prev => ({ ...prev, policy: { ...prev.policy, name: e.target.value } }))}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Code:</label>
                  <input
                    type="text"
                    required
                    value={policyModal.policy.code}
                    onChange={(e) => setPolicyModal(prev => ({ ...prev, policy: { ...prev.policy, code: e.target.value.toUpperCase() } }))}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Annual Entitlement (Days):</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={policyModal.policy.annualEntitlement}
                    onChange={(e) => setPolicyModal(prev => ({ ...prev, policy: { ...prev.policy, annualEntitlement: Number(e.target.value) } }))}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Accrual Frequency:</label>
                  <select
                    value={policyModal.policy.accrualFrequency}
                    onChange={(e) => setPolicyModal(prev => ({ ...prev, policy: { ...prev.policy, accrualFrequency: e.target.value } }))}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                  >
                    <option value="annual">Annual (All at Start)</option>
                    <option value="monthly">Monthly (1/12th each month)</option>
                    <option value="none">None (Ad-hoc / Unpaid)</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Carry-forward Limit:</label>
                  <input
                    type="number"
                    min="0"
                    value={policyModal.policy.carryForwardLimit}
                    onChange={(e) => setPolicyModal(prev => ({ ...prev, policy: { ...prev.policy, carryForwardLimit: Number(e.target.value) } }))}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Max Consecutive Days:</label>
                  <input
                    type="number"
                    min="1"
                    value={policyModal.policy.maxConsecutiveDays}
                    onChange={(e) => setPolicyModal(prev => ({ ...prev, policy: { ...prev.policy, maxConsecutiveDays: Number(e.target.value) } }))}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setPolicyModal({ open: false, policy: null })}
                  style={{ padding: '8px 14px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', fontSize: 13, cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ padding: '8px 18px', borderRadius: 6, border: 'none', background: '#2563eb', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                >
                  Save Policy
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: Manual HR Adjustment ── */}
      {adjustModal.open && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(15, 23, 42, 0.6)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999
        }}>
          <div style={{ background: '#ffffff', borderRadius: 12, padding: 24, width: '100%', maxWidth: 440 }}>
            <h3 style={{ fontSize: 17, fontWeight: 700, margin: '0 0 14px 0' }}>
              Manual Leave Balance Adjustment
            </h3>

            <form onSubmit={handleAdjustBalance}>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Policy:</label>
                <select
                  required
                  value={adjustModal.leavePolicyId}
                  onChange={(e) => setAdjustModal(prev => ({ ...prev, leavePolicyId: e.target.value }))}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                >
                  {policies.map(p => (
                    <option key={p._id} value={p._id}>{p.name} ({p.code})</option>
                  ))}
                </select>
              </div>

              <div style={{ marginBottom: 12 }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Adjustment Amount (+ for credit, - for debit):</label>
                <input
                  type="number"
                  step="0.5"
                  required
                  value={adjustModal.amount}
                  onChange={(e) => setAdjustModal(prev => ({ ...prev, amount: Number(e.target.value) }))}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                />
              </div>

              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Official Reason / Justification:</label>
                <textarea
                  required
                  rows={2}
                  placeholder="e.g. Prorated mid-year joining allocation or compensatory off."
                  value={adjustModal.reason}
                  onChange={(e) => setAdjustModal(prev => ({ ...prev, reason: e.target.value }))}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setAdjustModal({ open: false, employeeId: currentUser._id, leavePolicyId: '', amount: 1, reason: '' })}
                  style={{ padding: '8px 14px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', fontSize: 13, cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ padding: '8px 18px', borderRadius: 6, border: 'none', background: '#0f172a', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                >
                  Record Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Leave;
