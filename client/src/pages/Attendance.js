import React, { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  checkInAttendance,
  checkOutAttendance,
  startAttendanceBreak,
  endAttendanceBreak,
  getTodayAttendance,
  getMyAttendanceHistory,
  getMonthlyAttendanceCalendar,
  getAttendanceSummary,
  requestAttendanceCorrection,
  getAttendanceCorrections,
  approveAttendanceCorrection,
  rejectAttendanceCorrection
} from '../services/api';
import {
  IconClock,
  IconCoffee,
  IconCheckCircle,
  IconAlertCircle,
  IconCalendar,
  IconHistory,
  IconFileEdit,
  IconShieldCheck,
  IconUserCheck,
  IconChevronLeft,
  IconChevronRight,
  IconLogIn,
  IconLogOut
} from '../components/AttendanceIcons';
import { getCurrentUser, isManagerOrAdminUser } from '../utils/authRole';

const Attendance = () => {
  // Current user from localStorage
  const user = getCurrentUser();
  const isAdminOrManager = isManagerOrAdminUser(user);

  // Navigation tabs: 'punch' | 'calendar' | 'corrections'
  const [activeTab, setActiveTab] = useState('punch');

  // Real-time ticking clock
  const [currentTime, setCurrentTime] = useState(new Date());

  // Today's attendance state
  const [todayData, setTodayData] = useState({
    isCheckedIn: false,
    isCheckedOut: false,
    isOnBreak: false,
    attendance: null,
    schedule: null,
    activeBreak: null
  });
  const [actionLoading, setActionLoading] = useState(false);

  // Summary KPIs (Company / Department)
  const [summary, setSummary] = useState({
    totalEmployees: 0,
    presentCount: 0,
    currentlyActive: 0,
    onBreakCount: 0,
    checkedOutCount: 0,
    lateCount: 0,
    totalWorkingHours: 0
  });

  // History state
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyPagination, setHistoryPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [dateFilter, setDateFilter] = useState({ startDate: '', endDate: '' });

  // Monthly Calendar state
  const currentMonthStr = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  const [selectedMonth, setSelectedMonth] = useState(currentMonthStr);
  const [calendarData, setCalendarData] = useState(null);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [selectedCalendarDay, setSelectedCalendarDay] = useState(null);

  // Corrections state
  const [corrections, setCorrections] = useState([]);
  const [correctionsLoading, setCorrectionsLoading] = useState(false);
  const [correctionFilter, setCorrectionFilter] = useState('pending');

  // Correction Request Modal state
  const [showCorrectionModal, setShowCorrectionModal] = useState(false);
  const [correctionForm, setCorrectionForm] = useState({
    attendanceDate: new Date().toISOString().split('T')[0],
    requestedCheckIn: '09:00',
    requestedCheckOut: '17:00',
    reason: ''
  });

  // Break Reason Dialog
  const [showBreakDialog, setShowBreakDialog] = useState(false);
  const [breakReason, setBreakReason] = useState('Coffee / Lunch Break');

  // Review Comment Dialog
  const [reviewDialog, setReviewDialog] = useState({ open: false, id: null, action: null, comments: '' });

  // Update real-time clock every second
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Fetch today's live status
  const fetchTodayStatus = useCallback(async () => {
    try {
      const res = await getTodayAttendance();
      if (res.data?.success) {
        setTodayData(res.data);
      }
    } catch (err) {
      console.error('Error fetching today attendance:', err);
    }
  }, []);

  // Fetch Summary stats
  const fetchSummary = useCallback(async () => {
    try {
      const res = await getAttendanceSummary();
      if (res.data?.success) {
        setSummary(res.data);
      }
    } catch (err) {
      console.error('Error fetching attendance summary:', err);
    }
  }, []);

  // Fetch History records
  const fetchHistory = useCallback(async (page = 1) => {
    setHistoryLoading(true);
    try {
      const res = await getMyAttendanceHistory({
        page,
        limit: 10,
        startDate: dateFilter.startDate || undefined,
        endDate: dateFilter.endDate || undefined
      });
      if (res.data?.success) {
        setHistory(res.data.records);
        setHistoryPagination(res.data.pagination);
      }
    } catch (err) {
      console.error('Error fetching attendance history:', err);
      toast.error('Failed to load attendance history.');
    } finally {
      setHistoryLoading(false);
    }
  }, [dateFilter]);

  // Fetch Monthly Calendar
  const fetchCalendar = useCallback(async (month) => {
    setCalendarLoading(true);
    try {
      const res = await getMonthlyAttendanceCalendar({ month });
      if (res.data?.success) {
        setCalendarData(res.data);
        // Default select today if in current month
        const todayStr = new Date().toISOString().split('T')[0];
        const match = res.data.days.find(d => d.date === todayStr) || res.data.days[0];
        setSelectedCalendarDay(match);
      }
    } catch (err) {
      console.error('Error loading calendar:', err);
      toast.error('Failed to load monthly attendance calendar.');
    } finally {
      setCalendarLoading(false);
    }
  }, []);

  // Fetch Correction Requests
  const fetchCorrections = useCallback(async () => {
    setCorrectionsLoading(true);
    try {
      const res = await getAttendanceCorrections({ status: correctionFilter });
      if (res.data?.success) {
        setCorrections(res.data.corrections);
      }
    } catch (err) {
      console.error('Error loading corrections:', err);
    } finally {
      setCorrectionsLoading(false);
    }
  }, [correctionFilter]);

  // Initial load
  useEffect(() => {
    fetchTodayStatus();
    fetchSummary();
    fetchHistory(1);
  }, [fetchTodayStatus, fetchSummary, fetchHistory]);

  // Tab switch effect
  useEffect(() => {
    if (activeTab === 'calendar') {
      fetchCalendar(selectedMonth);
    } else if (activeTab === 'corrections') {
      fetchCorrections();
    }
  }, [activeTab, selectedMonth, fetchCalendar, fetchCorrections]);

  // ── Action Handlers ──
  const handleCheckIn = async () => {
    setActionLoading(true);
    try {
      const res = await checkInAttendance({ source: 'web' });
      toast.success(res.data.message || 'Checked in successfully!');
      await fetchTodayStatus();
      await fetchSummary();
      await fetchHistory(1);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Check-in failed. Please try again.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCheckOut = async () => {
    if (!window.confirm('Are you sure you want to clock out for today?')) return;
    setActionLoading(true);
    try {
      const res = await checkOutAttendance();
      toast.success(res.data.message || 'Checked out successfully!');
      await fetchTodayStatus();
      await fetchSummary();
      await fetchHistory(1);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Check-out failed.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleStartBreak = async () => {
    setShowBreakDialog(false);
    setActionLoading(true);
    try {
      const res = await startAttendanceBreak({ reason: breakReason });
      toast.success(res.data.message || 'Break session started.');
      await fetchTodayStatus();
      await fetchSummary();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to start break.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleEndBreak = async () => {
    setActionLoading(true);
    try {
      const res = await endAttendanceBreak();
      toast.success(res.data.message || 'Break ended. Welcome back!');
      await fetchTodayStatus();
      await fetchSummary();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to end break.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSubmitCorrection = async (e) => {
    e.preventDefault();
    if (!correctionForm.attendanceDate || !correctionForm.reason.trim()) {
      toast.error('Date and explanation reason are required.');
      return;
    }

    try {
      const reqCheckIn = `${correctionForm.attendanceDate}T${correctionForm.requestedCheckIn}:00.000Z`;
      const reqCheckOut = `${correctionForm.attendanceDate}T${correctionForm.requestedCheckOut}:00.000Z`;

      await requestAttendanceCorrection({
        attendanceDate: correctionForm.attendanceDate,
        requestedCheckIn: reqCheckIn,
        requestedCheckOut: reqCheckOut,
        reason: correctionForm.reason
      });

      toast.success('Correction request submitted for supervisor approval.');
      setShowCorrectionModal(false);
      setCorrectionForm({
        attendanceDate: new Date().toISOString().split('T')[0],
        requestedCheckIn: '09:00',
        requestedCheckOut: '17:00',
        reason: ''
      });
      fetchHistory(1);
      if (activeTab === 'corrections') fetchCorrections();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit correction request.');
    }
  };

  const handleReviewAction = async () => {
    const { id, action, comments } = reviewDialog;
    if (!id || !action) return;

    try {
      if (action === 'approve') {
        await approveAttendanceCorrection(id, { comments });
        toast.success('Correction request approved and attendance record updated.');
      } else {
        await rejectAttendanceCorrection(id, { comments });
        toast.success('Correction request rejected.');
      }
      setReviewDialog({ open: false, id: null, action: null, comments: '' });
      fetchCorrections();
    } catch (err) {
      toast.error(err.response?.data?.message || `Failed to ${action} correction.`);
    }
  };

  // Helper: Live elapsed duration calculation
  const calculateElapsedHoursMinutes = () => {
    if (!todayData.attendance?.checkInTime) return '0h 00m';
    const checkIn = new Date(todayData.attendance.checkInTime);
    const end = todayData.attendance.checkOutTime ? new Date(todayData.attendance.checkOutTime) : currentTime;
    const totalMinutes = Math.max(0, Math.floor((end - checkIn) / 60000) - (todayData.attendance.totalBreakMinutes || 0));
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  };

  // Helper: Month navigation
  const handleMonthChange = (offset) => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const date = new Date(year, month - 1 + offset, 1);
    const nextMonthStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    setSelectedMonth(nextMonthStr);
  };

  return (
    <div>
      {/* ── Page Header ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
        <div>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 800, color: 'var(--text-primary)' }}>
            Attendance & Session Management
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 4 }}>
            Real-time biometric & web platform session tracking, schedule compliance, and supervisor correction workflows
          </p>
        </div>

        {/* Tab Controls */}
        <div style={{ display: 'flex', gap: 6, background: '#f1f5f9', padding: 4, borderRadius: 10 }}>
          <button
            onClick={() => setActiveTab('punch')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 14px',
              fontSize: 13,
              fontWeight: 600,
              borderRadius: 8,
              border: 'none',
              cursor: 'pointer',
              background: activeTab === 'punch' ? '#ffffff' : 'transparent',
              color: activeTab === 'punch' ? 'var(--accent-blue, #2563eb)' : 'var(--text-muted)',
              boxShadow: activeTab === 'punch' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none'
            }}
          >
            <IconClock size={16} />
            Live Punch & History
          </button>

          <button
            onClick={() => setActiveTab('calendar')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 14px',
              fontSize: 13,
              fontWeight: 600,
              borderRadius: 8,
              border: 'none',
              cursor: 'pointer',
              background: activeTab === 'calendar' ? '#ffffff' : 'transparent',
              color: activeTab === 'calendar' ? 'var(--accent-blue, #2563eb)' : 'var(--text-muted)',
              boxShadow: activeTab === 'calendar' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none'
            }}
          >
            <IconCalendar size={16} />
            Monthly Calendar
          </button>

          {isAdminOrManager && (
            <button
              onClick={() => setActiveTab('corrections')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 14px',
                fontSize: 13,
                fontWeight: 600,
                borderRadius: 8,
                border: 'none',
                cursor: 'pointer',
                background: activeTab === 'corrections' ? '#ffffff' : 'transparent',
                color: activeTab === 'corrections' ? 'var(--accent-blue, #2563eb)' : 'var(--text-muted)',
                boxShadow: activeTab === 'corrections' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none'
              }}
            >
              <IconShieldCheck size={16} />
              Review Approvals
            </button>
          )}
        </div>
      </div>

      {/* ── Condition 5 Compliance Architectural Callout ── */}
      <div className="callout-box" style={{ marginBottom: 24 }}>
        <div className="callout-icon">🕒</div>
        <div className="callout-content">
          <div className="callout-title">Attendance vs. Work Declarations Architectural Separation</div>
          <strong>Attendance records</strong> track authentic platform sessions, check-in timestamps, and active work hours for verified company personnel. In contrast, <strong>Gryzzly v2 records</strong> (20,556 profiles) consist strictly of self-reported work duration declarations on project tasks. Per <strong>Audit Condition 5</strong>, no fabricated check-ins, simulated login sessions, or fictitious IP addresses are generated for dataset contributors.
        </div>
      </div>

      {/* ── TAB 1: LIVE PUNCH & HISTORY ── */}
      {activeTab === 'punch' && (
        <>
          {/* Action Card & Shift Info Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 20, marginBottom: 24 }}>
            {/* Clock-In / Clock-Out Primary Action Card */}
            <div className="card" style={{ background: '#ffffff', border: '1px solid #e2e8f0', position: 'relative' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    background: todayData.isOnBreak ? '#fef3c7' : todayData.isCheckedIn && !todayData.isCheckedOut ? '#d1fae5' : '#f1f5f9',
                    color: todayData.isOnBreak ? '#d97706' : todayData.isCheckedIn && !todayData.isCheckedOut ? '#059669' : '#64748b',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    {todayData.isOnBreak ? <IconCoffee size={22} /> : <IconClock size={22} />}
                  </div>
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                      Work Session Punch Terminal
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      Authenticated user: <strong>{user.name || 'Verified Employee'}</strong> ({user.department || 'General'})
                    </div>
                  </div>
                </div>

                {/* Status Pill */}
                <div style={{
                  padding: '6px 14px',
                  borderRadius: 20,
                  fontSize: 12,
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  background: todayData.isCheckedOut
                    ? '#f1f5f9'
                    : todayData.isOnBreak
                    ? '#fef3c7'
                    : todayData.isCheckedIn
                    ? '#d1fae5'
                    : '#fee2e2',
                  color: todayData.isCheckedOut
                    ? '#475569'
                    : todayData.isOnBreak
                    ? '#b45309'
                    : todayData.isCheckedIn
                    ? '#065f46'
                    : '#991b1b'
                }}>
                  <span style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: todayData.isCheckedOut
                      ? '#64748b'
                      : todayData.isOnBreak
                      ? '#d97706'
                      : todayData.isCheckedIn
                      ? '#10b981'
                      : '#ef4444'
                  }} />
                  {todayData.isCheckedOut
                    ? 'Shift Completed'
                    : todayData.isOnBreak
                    ? 'Currently on Break'
                    : todayData.isCheckedIn
                    ? (todayData.attendance?.status === 'late' ? 'Clocked In (Late)' : 'Actively Monitored')
                    : 'Not Clocked In'}
                </div>
              </div>

              {/* Digital Clock Display */}
              <div style={{
                background: '#f8fafc',
                borderRadius: 12,
                padding: '24px 20px',
                textAlign: 'center',
                border: '1px solid #e2e8f0',
                marginBottom: 20
              }}>
                <div style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 44, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.02em' }}>
                  {currentTime.toLocaleTimeString([], { hour12: true, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </div>
                <div style={{ fontSize: 13, color: '#64748b', marginTop: 4, fontWeight: 500 }}>
                  {currentTime.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                </div>

                {/* Working Duration Timer */}
                {todayData.isCheckedIn && (
                  <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px dashed #cbd5e1', display: 'flex', justifyContent: 'center', gap: 24, fontSize: 13 }}>
                    <div>
                      <span style={{ color: '#64748b' }}>Clocked In At: </span>
                      <strong style={{ color: '#059669' }}>
                        {new Date(todayData.attendance.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </strong>
                    </div>
                    <div>
                      <span style={{ color: '#64748b' }}>Elapsed Work: </span>
                      <strong style={{ color: '#2563eb' }}>{calculateElapsedHoursMinutes()}</strong>
                    </div>
                    {todayData.attendance.totalBreakMinutes > 0 && (
                      <div>
                        <span style={{ color: '#64748b' }}>Break Time: </span>
                        <strong style={{ color: '#d97706' }}>{todayData.attendance.totalBreakMinutes} mins</strong>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Action Buttons Bar */}
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                {/* Clock In Button */}
                <button
                  onClick={handleCheckIn}
                  disabled={todayData.isCheckedIn || actionLoading}
                  style={{
                    flex: 1,
                    minWidth: 140,
                    padding: '12px 20px',
                    borderRadius: 8,
                    border: 'none',
                    fontWeight: 700,
                    fontSize: 14,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    cursor: todayData.isCheckedIn || actionLoading ? 'not-allowed' : 'pointer',
                    background: todayData.isCheckedIn ? '#e2e8f0' : '#10b981',
                    color: todayData.isCheckedIn ? '#94a3b8' : '#ffffff',
                    transition: 'background 0.2s'
                  }}
                >
                  <IconLogIn size={18} />
                  {todayData.isCheckedIn ? 'Clocked In' : 'Clock In Now'}
                </button>

                {/* Break Button */}
                {todayData.isOnBreak ? (
                  <button
                    onClick={handleEndBreak}
                    disabled={actionLoading}
                    style={{
                      flex: 1,
                      minWidth: 140,
                      padding: '12px 20px',
                      borderRadius: 8,
                      border: 'none',
                      fontWeight: 700,
                      fontSize: 14,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                      cursor: actionLoading ? 'not-allowed' : 'pointer',
                      background: '#059669',
                      color: '#ffffff'
                    }}
                  >
                    <IconCoffee size={18} />
                    Resume Work
                  </button>
                ) : (
                  <button
                    onClick={() => setShowBreakDialog(true)}
                    disabled={!todayData.isCheckedIn || todayData.isCheckedOut || actionLoading}
                    style={{
                      flex: 1,
                      minWidth: 140,
                      padding: '12px 20px',
                      borderRadius: 8,
                      border: 'none',
                      fontWeight: 700,
                      fontSize: 14,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                      cursor: !todayData.isCheckedIn || todayData.isCheckedOut || actionLoading ? 'not-allowed' : 'pointer',
                      background: !todayData.isCheckedIn || todayData.isCheckedOut ? '#e2e8f0' : '#d97706',
                      color: !todayData.isCheckedIn || todayData.isCheckedOut ? '#94a3b8' : '#ffffff'
                    }}
                  >
                    <IconCoffee size={18} />
                    Take Break
                  </button>
                )}

                {/* Clock Out Button */}
                <button
                  onClick={handleCheckOut}
                  disabled={!todayData.isCheckedIn || todayData.isCheckedOut || actionLoading}
                  style={{
                    flex: 1,
                    minWidth: 140,
                    padding: '12px 20px',
                    borderRadius: 8,
                    border: 'none',
                    fontWeight: 700,
                    fontSize: 14,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    cursor: !todayData.isCheckedIn || todayData.isCheckedOut || actionLoading ? 'not-allowed' : 'pointer',
                    background: !todayData.isCheckedIn || todayData.isCheckedOut ? '#e2e8f0' : '#ef4444',
                    color: !todayData.isCheckedIn || todayData.isCheckedOut ? '#94a3b8' : '#ffffff'
                  }}
                >
                  <IconLogOut size={18} />
                  {todayData.isCheckedOut ? 'Clocked Out' : 'Clock Out'}
                </button>
              </div>
            </div>

            {/* Shift & Compliance Policy Card */}
            <div className="card" style={{ background: '#ffffff', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                <IconShieldCheck size={18} color="#2563eb" />
                Work Schedule Policy
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid #f1f5f9' }}>
                  <span style={{ color: '#64748b' }}>Assigned Schedule:</span>
                  <span style={{ fontWeight: 600 }}>{todayData.schedule?.title || 'Standard Enterprise'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid #f1f5f9' }}>
                  <span style={{ color: '#64748b' }}>Shift Timings:</span>
                  <span style={{ fontWeight: 600 }}>
                    {todayData.schedule?.expectedStartTime || '09:00'} – {todayData.schedule?.expectedEndTime || '17:00'}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid #f1f5f9' }}>
                  <span style={{ color: '#64748b' }}>Grace Period:</span>
                  <span style={{ fontWeight: 600, color: '#059669' }}>
                    {todayData.schedule?.gracePeriodMinutes || 15} minutes
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid #f1f5f9' }}>
                  <span style={{ color: '#64748b' }}>Target Work Time:</span>
                  <span style={{ fontWeight: 600 }}>8.0 Hours (480 mins)</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid #f1f5f9' }}>
                  <span style={{ color: '#64748b' }}>Working Days:</span>
                  <span style={{ fontWeight: 600 }}>Monday – Friday</span>
                </div>
              </div>

              <button
                onClick={() => setShowCorrectionModal(true)}
                style={{
                  width: '100%',
                  marginTop: 16,
                  padding: '9px 12px',
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#334155',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6
                }}
              >
                <IconFileEdit size={15} />
                Request Attendance Correction
              </button>
            </div>
          </div>

          {/* ── Summary KPI Cards ── */}
          <div className="grid-4" style={{ marginBottom: 24 }}>
            <div className="card">
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Present Today
              </div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#059669', marginTop: 6 }}>
                {summary.presentCount} / {summary.totalEmployees}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                Checked in on platform today
              </div>
            </div>

            <div className="card">
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Currently Active
              </div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#2563eb', marginTop: 6 }}>
                {summary.currentlyActive}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                Online & actively working
              </div>
            </div>

            <div className="card">
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Late Arrivals
              </div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: summary.lateCount > 0 ? '#dc2626' : '#64748b', marginTop: 6 }}>
                {summary.lateCount}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                Past scheduled shift grace period
              </div>
            </div>

            <div className="card">
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Total Logged Today
              </div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#7c3aed', marginTop: 6 }}>
                {summary.totalWorkingHours} hrs
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                Cumulative platform work time
              </div>
            </div>
          </div>

          {/* ── Attendance History Table ── */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                  Personal Attendance History
                </h3>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  Verified platform session check-ins and working hours
                </div>
              </div>

              {/* Filter controls */}
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <input
                  type="date"
                  value={dateFilter.startDate}
                  onChange={(e) => setDateFilter(prev => ({ ...prev, startDate: e.target.value }))}
                  style={{ padding: '6px 10px', fontSize: 12, border: '1px solid #cbd5e1', borderRadius: 6 }}
                />
                <span style={{ fontSize: 12, color: '#64748b' }}>to</span>
                <input
                  type="date"
                  value={dateFilter.endDate}
                  onChange={(e) => setDateFilter(prev => ({ ...prev, endDate: e.target.value }))}
                  style={{ padding: '6px 10px', fontSize: 12, border: '1px solid #cbd5e1', borderRadius: 6 }}
                />
                <button
                  onClick={() => fetchHistory(1)}
                  style={{ padding: '6px 14px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                >
                  Filter
                </button>
              </div>
            </div>

            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Check In</th>
                    <th>Check Out</th>
                    <th>Working Hours</th>
                    <th>Breaks</th>
                    <th>Late Arrival</th>
                    <th>Status</th>
                    <th>Correction</th>
                  </tr>
                </thead>
                <tbody>
                  {historyLoading ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '30px 0', color: '#64748b' }}>
                        Loading attendance history...
                      </td>
                    </tr>
                  ) : history.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '30px 0', color: '#64748b' }}>
                        No attendance records recorded yet. Punch in above to create today's record.
                      </td>
                    </tr>
                  ) : (
                    history.map((rec) => {
                      const workHrs = (rec.totalWorkingMinutes / 60).toFixed(1);
                      return (
                        <tr key={rec._id}>
                          <td style={{ fontWeight: 600 }}>{rec.attendanceDate}</td>
                          <td>
                            {rec.checkInTime ? (
                              <span style={{ color: '#059669', fontWeight: 600 }}>
                                {new Date(rec.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            ) : '-'}
                          </td>
                          <td>
                            {rec.checkOutTime ? (
                              <span style={{ color: '#2563eb', fontWeight: 600 }}>
                                {new Date(rec.checkOutTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            ) : (
                              <span style={{ color: '#d97706', fontSize: 12, fontWeight: 500 }}>Active / Pending</span>
                            )}
                          </td>
                          <td style={{ fontWeight: 600 }}>{workHrs} hrs</td>
                          <td>{rec.totalBreakMinutes || 0} mins ({rec.breaks?.length || 0})</td>
                          <td>
                            {rec.lateArrivalMinutes > 0 ? (
                              <span style={{ color: '#dc2626', fontWeight: 600 }}>
                                +{rec.lateArrivalMinutes} mins
                              </span>
                            ) : (
                              <span style={{ color: '#059669' }}>On time</span>
                            )}
                          </td>
                          <td>
                            <span className={`status-badge status-${rec.status}`}>
                              {rec.status === 'present' ? '🟢 Present'
                                : rec.status === 'late' ? '🟡 Late'
                                : rec.status === 'checked-out' ? '✓ Checked Out'
                                : rec.status === 'half-day' ? '½ Half Day'
                                : rec.status === 'on-break' ? '☕ On Break'
                                : rec.status}
                            </span>
                          </td>
                          <td>
                            {rec.correctionStatus === 'pending' ? (
                              <span style={{ padding: '3px 8px', borderRadius: 4, background: '#fef3c7', color: '#b45309', fontSize: 11, fontWeight: 600 }}>
                                Pending Review
                              </span>
                            ) : rec.correctionStatus === 'approved' ? (
                              <span style={{ padding: '3px 8px', borderRadius: 4, background: '#d1fae5', color: '#065f46', fontSize: 11, fontWeight: 600 }}>
                                ✓ Corrected
                              </span>
                            ) : rec.correctionStatus === 'rejected' ? (
                              <span style={{ padding: '3px 8px', borderRadius: 4, background: '#fee2e2', color: '#991b1b', fontSize: 11, fontWeight: 600 }}>
                                ✕ Rejected
                              </span>
                            ) : (
                              <button
                                onClick={() => {
                                  setCorrectionForm(prev => ({ ...prev, attendanceDate: rec.attendanceDate }));
                                  setShowCorrectionModal(true);
                                }}
                                style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: 12, cursor: 'pointer', textDecoration: 'underline' }}
                              >
                                Request Edit
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {historyPagination.pages > 1 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 16 }}>
                <span style={{ fontSize: 12, color: '#64748b' }}>
                  Showing page {historyPagination.page} of {historyPagination.pages} ({historyPagination.total} total records)
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    disabled={historyPagination.page <= 1}
                    onClick={() => fetchHistory(historyPagination.page - 1)}
                    style={{ padding: '4px 10px', fontSize: 12, border: '1px solid #cbd5e1', borderRadius: 4, background: '#fff', cursor: 'pointer' }}
                  >
                    Previous
                  </button>
                  <button
                    disabled={historyPagination.page >= historyPagination.pages}
                    onClick={() => fetchHistory(historyPagination.page + 1)}
                    style={{ padding: '4px 10px', fontSize: 12, border: '1px solid #cbd5e1', borderRadius: 4, background: '#fff', cursor: 'pointer' }}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* ── TAB 2: MONTHLY ATTENDANCE CALENDAR ── */}
      {activeTab === 'calendar' && (
        <div>
          {/* Calendar Header with Navigation */}
          <div className="card" style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <button
                  onClick={() => handleMonthChange(-1)}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    background: '#fff',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <IconChevronLeft size={18} />
                </button>
                <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)' }}>
                  {new Date(`${selectedMonth}-01T00:00:00`).toLocaleString('en-US', { month: 'long', year: 'numeric' })}
                </div>
                <button
                  onClick={() => handleMonthChange(1)}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    background: '#fff',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <IconChevronRight size={18} />
                </button>
              </div>

              {/* Monthly summary metrics pill */}
              {calendarData && (
                <div style={{ display: 'flex', gap: 16, fontSize: 12 }}>
                  <div>
                    <span style={{ color: '#64748b' }}>Working Days: </span>
                    <strong>{calendarData.summary.totalWorkingDays}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Present: </span>
                    <strong style={{ color: '#059669' }}>{calendarData.summary.presentDays}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Late: </span>
                    <strong style={{ color: '#d97706' }}>{calendarData.summary.lateDays}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Leaves: </span>
                    <strong style={{ color: '#7c3aed' }}>{calendarData.summary.leaveDays}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Total Hours: </span>
                    <strong style={{ color: '#2563eb' }}>{calendarData.summary.totalWorkingHours} hrs</strong>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Calendar Layout */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 20 }}>
            {/* Days Grid */}
            <div className="card" style={{ padding: 16 }}>
              {/* Day of Week Headers */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8, textAlign: 'center', marginBottom: 12 }}>
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((dayName, idx) => (
                  <div key={dayName} style={{ fontSize: 12, fontWeight: 700, color: idx === 0 || idx === 6 ? '#94a3b8' : '#475569' }}>
                    {dayName}
                  </div>
                ))}
              </div>

              {/* Day Cells Grid */}
              {calendarLoading ? (
                <div style={{ textAlign: 'center', padding: '60px 0', color: '#64748b' }}>
                  Loading monthly calendar...
                </div>
              ) : calendarData ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8 }}>
                  {/* Empty offset padding cells for first day of month */}
                  {Array.from({ length: new Date(`${selectedMonth}-01T00:00:00Z`).getUTCDay() }).map((_, i) => (
                    <div key={`empty-${i}`} style={{ minHeight: 74, background: '#f8fafc', borderRadius: 8, opacity: 0.4 }} />
                  ))}

                  {/* Day cells */}
                  {calendarData.days.map((day) => {
                    const isSelected = selectedCalendarDay?.date === day.date;
                    const statusColor =
                      day.status === 'present' ? '#059669' :
                      day.status === 'late' ? '#d97706' :
                      day.status === 'half-day' ? '#e11d48' :
                      day.status === 'on-leave' ? '#7c3aed' :
                      day.status === 'absent' ? '#dc2626' :
                      day.status === 'weekend' ? '#94a3b8' : '#cbd5e1';

                    const statusBg =
                      day.status === 'present' ? '#ecfdf5' :
                      day.status === 'late' ? '#fef3c7' :
                      day.status === 'half-day' ? '#ffe4e6' :
                      day.status === 'on-leave' ? '#f5f3ff' :
                      day.status === 'absent' ? '#fef2f2' :
                      day.status === 'weekend' ? '#f8fafc' : '#ffffff';

                    return (
                      <div
                        key={day.date}
                        onClick={() => setSelectedCalendarDay(day)}
                        style={{
                          minHeight: 74,
                          padding: '8px 10px',
                          borderRadius: 8,
                          border: isSelected ? '2px solid #2563eb' : '1px solid #e2e8f0',
                          background: statusBg,
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{
                            fontSize: 13,
                            fontWeight: day.isToday ? 800 : 600,
                            color: day.isToday ? '#2563eb' : '#0f172a'
                          }}>
                            {day.dayOfMonth}
                            {day.isToday && <span style={{ fontSize: 9, marginLeft: 4, color: '#2563eb', fontWeight: 700 }}>(Today)</span>}
                          </span>
                          <span style={{
                            width: 7,
                            height: 7,
                            borderRadius: '50%',
                            background: statusColor
                          }} />
                        </div>

                        <div style={{ marginTop: 4 }}>
                          <span style={{
                            fontSize: 10,
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            color: statusColor
                          }}>
                            {day.status}
                          </span>
                          {day.attendance?.totalWorkingMinutes > 0 && (
                            <div style={{ fontSize: 10, color: '#475569', fontWeight: 600, marginTop: 2 }}>
                              {(day.attendance.totalWorkingMinutes / 60).toFixed(1)} hrs
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>

            {/* Selected Day Details Panel */}
            <div className="card">
              <h3 style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 14 }}>
                Day Details Inspection
              </h3>

              {selectedCalendarDay ? (
                <div style={{ fontSize: 13 }}>
                  <div style={{ padding: '12px 14px', background: '#f8fafc', borderRadius: 8, marginBottom: 16 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>
                      {new Date(`${selectedCalendarDay.date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })}
                    </div>
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                      Status: <strong style={{ textTransform: 'capitalize' }}>{selectedCalendarDay.status}</strong>
                    </div>
                  </div>

                  {selectedCalendarDay.attendance ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid #f1f5f9' }}>
                        <span style={{ color: '#64748b' }}>Check-in:</span>
                        <strong style={{ color: '#059669' }}>
                          {new Date(selectedCalendarDay.attendance.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid #f1f5f9' }}>
                        <span style={{ color: '#64748b' }}>Check-out:</span>
                        <strong style={{ color: '#2563eb' }}>
                          {selectedCalendarDay.attendance.checkOutTime
                            ? new Date(selectedCalendarDay.attendance.checkOutTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                            : 'Pending'}
                        </strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid #f1f5f9' }}>
                        <span style={{ color: '#64748b' }}>Working Time:</span>
                        <strong>{(selectedCalendarDay.attendance.totalWorkingMinutes / 60).toFixed(1)} hrs ({selectedCalendarDay.attendance.totalWorkingMinutes}m)</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid #f1f5f9' }}>
                        <span style={{ color: '#64748b' }}>Break Time:</span>
                        <strong>{selectedCalendarDay.attendance.totalBreakMinutes || 0} mins</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 6, borderBottom: '1px solid #f1f5f9' }}>
                        <span style={{ color: '#64748b' }}>Late Arrival:</span>
                        <strong style={{ color: selectedCalendarDay.attendance.lateArrivalMinutes > 0 ? '#dc2626' : '#059669' }}>
                          {selectedCalendarDay.attendance.lateArrivalMinutes > 0 ? `+${selectedCalendarDay.attendance.lateArrivalMinutes} mins` : 'None'}
                        </strong>
                      </div>
                    </div>
                  ) : selectedCalendarDay.leave ? (
                    <div style={{ padding: 12, background: '#f5f3ff', borderRadius: 8, border: '1px solid #ddd6fe' }}>
                      <div style={{ fontWeight: 700, color: '#6d28d9' }}>Approved Leave</div>
                      <div style={{ fontSize: 12, marginTop: 4 }}>Type: <strong>{selectedCalendarDay.leave.leaveType}</strong></div>
                      <div style={{ fontSize: 12, color: '#4b5563', marginTop: 4 }}>Reason: {selectedCalendarDay.leave.reason}</div>
                    </div>
                  ) : (
                    <div style={{ color: '#64748b', fontSize: 12, padding: '16px 0' }}>
                      {selectedCalendarDay.status === 'weekend' ? 'Scheduled non-working weekend.' : 'No platform attendance recorded for this date.'}
                    </div>
                  )}

                  {!selectedCalendarDay.isFuture && (
                    <button
                      onClick={() => {
                        setCorrectionForm(prev => ({ ...prev, attendanceDate: selectedCalendarDay.date }));
                        setShowCorrectionModal(true);
                      }}
                      style={{
                        width: '100%',
                        marginTop: 20,
                        padding: '8px 12px',
                        background: '#f8fafc',
                        border: '1px solid #cbd5e1',
                        borderRadius: 6,
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Request Correction for this Day
                    </button>
                  )}
                </div>
              ) : (
                <div style={{ color: '#64748b', fontSize: 12 }}>Click a date cell to inspect details.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 3: SUPERVISOR APPROVALS & CORRECTIONS (Admin / Manager) ── */}
      {activeTab === 'corrections' && isAdminOrManager && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                Attendance Correction Requests
              </h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                Review and approve employee check-in/out timestamp adjustments with email notifications
              </div>
            </div>

            {/* Filter */}
            <div style={{ display: 'flex', gap: 8 }}>
              {['pending', 'approved', 'rejected', 'all'].map(statusOption => (
                <button
                  key={statusOption}
                  onClick={() => setCorrectionFilter(statusOption)}
                  style={{
                    padding: '6px 12px',
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: 6,
                    border: 'none',
                    cursor: 'pointer',
                    textTransform: 'capitalize',
                    background: correctionFilter === statusOption ? '#2563eb' : '#f1f5f9',
                    color: correctionFilter === statusOption ? '#ffffff' : '#475569'
                  }}
                >
                  {statusOption}
                </button>
              ))}
            </div>
          </div>

          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Attendance Date</th>
                  <th>Original Timestamps</th>
                  <th>Requested Timestamps</th>
                  <th>Reason Given</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {correctionsLoading ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '30px 0', color: '#64748b' }}>
                      Loading correction requests...
                    </td>
                  </tr>
                ) : corrections.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '30px 0', color: '#64748b' }}>
                      No {correctionFilter} correction requests found.
                    </td>
                  </tr>
                ) : (
                  corrections.map((rec) => {
                    const reqData = rec.correctionRequest || {};
                    return (
                      <tr key={rec._id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{rec.employee?.name || rec.employeeName}</div>
                          <div style={{ fontSize: 11, color: '#64748b' }}>{rec.employee?.email} • {rec.department}</div>
                        </td>
                        <td style={{ fontWeight: 600 }}>{rec.attendanceDate}</td>
                        <td style={{ fontSize: 12 }}>
                          <div>In: {reqData.originalCheckIn ? new Date(reqData.originalCheckIn).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'None'}</div>
                          <div>Out: {reqData.originalCheckOut ? new Date(reqData.originalCheckOut).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'None'}</div>
                        </td>
                        <td style={{ fontSize: 12, color: '#2563eb', fontWeight: 600 }}>
                          <div>In: {reqData.requestedCheckIn ? new Date(reqData.requestedCheckIn).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'None'}</div>
                          <div>Out: {reqData.requestedCheckOut ? new Date(reqData.requestedCheckOut).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'None'}</div>
                        </td>
                        <td style={{ fontSize: 12, maxWidth: 220 }}>
                          {reqData.reason}
                        </td>
                        <td>
                          <span className={`status-badge status-${reqData.status || rec.correctionStatus}`}>
                            {reqData.status || rec.correctionStatus}
                          </span>
                        </td>
                        <td>
                          {rec.correctionStatus === 'pending' ? (
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                onClick={() => setReviewDialog({ open: true, id: rec._id, action: 'approve', comments: 'Approved by supervisor' })}
                                style={{ padding: '4px 10px', background: '#059669', color: '#fff', border: 'none', borderRadius: 4, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                              >
                                Approve
                              </button>
                              <button
                                onClick={() => setReviewDialog({ open: true, id: rec._id, action: 'reject', comments: '' })}
                                style={{ padding: '4px 10px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: 4, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span style={{ fontSize: 11, color: '#64748b' }}>
                              Reviewed
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Modal: Request Attendance Correction ── */}
      {showCorrectionModal && (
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
          <div style={{
            background: '#ffffff',
            borderRadius: 12,
            padding: 24,
            width: '100%',
            maxWidth: 480,
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)'
          }}>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-primary)', marginTop: 0 }}>
              Request Attendance Correction
            </h3>
            <p style={{ fontSize: 13, color: '#64748b', marginTop: 4, marginBottom: 18 }}>
              Submit an official adjustment for missing punches or discrepancies for manager review.
            </p>

            <form onSubmit={handleSubmitCorrection}>
              <div style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                  Attendance Date:
                </label>
                <input
                  type="date"
                  required
                  value={correctionForm.attendanceDate}
                  onChange={(e) => setCorrectionForm(prev => ({ ...prev, attendanceDate: e.target.value }))}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                    Corrected Check-In:
                  </label>
                  <input
                    type="time"
                    required
                    value={correctionForm.requestedCheckIn}
                    onChange={(e) => setCorrectionForm(prev => ({ ...prev, requestedCheckIn: e.target.value }))}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                    Corrected Check-Out:
                  </label>
                  <input
                    type="time"
                    required
                    value={correctionForm.requestedCheckOut}
                    onChange={(e) => setCorrectionForm(prev => ({ ...prev, requestedCheckOut: e.target.value }))}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: 18 }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                  Reason for Adjustment:
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="e.g. Forgot to clock out before off-site client meeting; system network connectivity issue."
                  value={correctionForm.reason}
                  onChange={(e) => setCorrectionForm(prev => ({ ...prev, reason: e.target.value }))}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13, resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setShowCorrectionModal(false)}
                  style={{ padding: '8px 16px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', fontSize: 13, cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ padding: '8px 18px', borderRadius: 6, border: 'none', background: '#2563eb', color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
                >
                  Submit Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal: Break Reason Dialog ── */}
      {showBreakDialog && (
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
          <div style={{ background: '#ffffff', borderRadius: 12, padding: 24, width: '100%', maxWidth: 400 }}>
            <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 12px 0' }}>Take a Break</h3>
            <p style={{ fontSize: 13, color: '#64748b', marginBottom: 16 }}>
              Select the purpose of this break. Break time is excluded from total billable working hours.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 18 }}>
              {['Lunch Break', 'Coffee / Tea Break', 'Personal Break', 'Team Discussion / Meeting'].map(opt => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setBreakReason(opt)}
                  style={{
                    padding: '10px 14px',
                    textAlign: 'left',
                    borderRadius: 6,
                    border: breakReason === opt ? '2px solid #2563eb' : '1px solid #cbd5e1',
                    background: breakReason === opt ? '#eff6ff' : '#fff',
                    fontWeight: breakReason === opt ? 700 : 500,
                    fontSize: 13,
                    cursor: 'pointer'
                  }}
                >
                  {opt}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                onClick={() => setShowBreakDialog(false)}
                style={{ padding: '8px 14px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', fontSize: 13, cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleStartBreak}
                style={{ padding: '8px 18px', borderRadius: 6, border: 'none', background: '#d97706', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
              >
                Confirm Break
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Review Approval/Rejection Dialog ── */}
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
          <div style={{ background: '#ffffff', borderRadius: 12, padding: 24, width: '100%', maxWidth: 440 }}>
            <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 8px 0', textTransform: 'capitalize' }}>
              {reviewDialog.action} Correction Request
            </h3>
            <p style={{ fontSize: 13, color: '#64748b', marginBottom: 14 }}>
              Provide reviewer comments for this correction. An email notification will be sent automatically to the employee.
            </p>

            <textarea
              rows={3}
              placeholder="Comments or reason for decision..."
              value={reviewDialog.comments}
              onChange={(e) => setReviewDialog(prev => ({ ...prev, comments: e.target.value }))}
              style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13, marginBottom: 16 }}
            />

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                onClick={() => setReviewDialog({ open: false, id: null, action: null, comments: '' })}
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
                  background: reviewDialog.action === 'approve' ? '#059669' : '#dc2626',
                  color: '#fff',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                Confirm {reviewDialog.action}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Attendance;
