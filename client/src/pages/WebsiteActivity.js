import React, { useState, useEffect, useCallback } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import {
  getWebsiteActivities,
  getEmployeeWebsiteActivity,
  getWebsiteActivitySummary,
  getTopDomains,
  getWebsitePolicies,
  createWebsitePolicy,
  updateWebsitePolicy,
  getNotifications,
  getEmailDeliveryStatus,
  submitActivityExplanation,
  setMonitoringConsent
} from '../services/api';

const CATEGORY_COLORS = {
  PRODUCTIVE: '#059669',
  NON_PRODUCTIVE: '#dc2626',
  NEUTRAL: '#64748b',
  BLOCKED_BY_POLICY: '#7c3aed'
};

const CustomTooltip = ({ active, payload, label, unit = '' }) => {
  if (active && payload && payload.length) {
    return (
      <div style={{
        background: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: 8,
        padding: '10px 14px',
        boxShadow: '0 4px 12px rgba(0,0,0,0.08)'
      }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: '#64748b', marginBottom: 4 }}>
          {label}
        </div>
        {payload.map((p, idx) => (
          <div key={idx} style={{ fontSize: 13, fontWeight: 700, color: p.color || '#0f172a' }}>
            {p.name}: {typeof p.value === 'number' ? p.value.toLocaleString() : p.value} {unit}
          </div>
        ))}
      </div>
    );
  }
  return null;
};

const WebsiteActivity = () => {
  const user = JSON.parse(localStorage.getItem('emp_user') || '{}');
  const isAdmin = !!user.isAdmin;

  // Active view tab: 'stream', 'policies', 'alerts', 'extension', 'demo_accounts'
  const [activeTab, setActiveTab] = useState('stream');

  // KPI & Summary State
  const [summary, setSummary] = useState(null);
  const [topDomains, setTopDomains] = useState([]);
  const [emailStatus, setEmailStatus] = useState(null);

  // Activities Stream State
  const [activities, setActivities] = useState([]);
  const [totalActivities, setTotalActivities] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Policies State
  const [policies, setPolicies] = useState([]);
  const [policySearch, setPolicySearch] = useState('');
  const [newPolicyDomain, setNewPolicyDomain] = useState('');
  const [newPolicyCategory, setNewPolicyCategory] = useState('NON_PRODUCTIVE');
  const [newPolicyThreshold, setNewPolicyThreshold] = useState(300);

  // Notifications State
  const [notifications, setNotifications] = useState([]);

  // Modals & Drawers
  const [selectedEmpId, setSelectedEmpId] = useState(null);
  const [empDrawerData, setEmpDrawerData] = useState(null);
  const [drawerLoading, setDrawerLoading] = useState(false);

  const [explainActivity, setExplainActivity] = useState(null);
  const [explanationText, setExplanationText] = useState('');

  const [consented, setConsented] = useState(user.monitoringConsent || false);

  // Fetch KPI Summary
  const fetchSummary = useCallback(async () => {
    try {
      const [sumRes, domainsRes, emRes] = await Promise.all([
        getWebsiteActivitySummary(),
        getTopDomains(),
        getEmailDeliveryStatus()
      ]);
      setSummary(sumRes.data);
      setTopDomains(domainsRes.data);
      setEmailStatus(emRes.data);
    } catch (err) {
      console.error('Error fetching summary:', err);
    }
  }, []);

  // Fetch Activities
  const fetchActivities = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        page,
        limit: 20,
        search,
        category: categoryFilter !== 'all' ? categoryFilter : undefined
      };
      const res = await getWebsiteActivities(params);
      if (res.data?.activities) {
        setActivities(res.data.activities);
        setTotalActivities(res.data.total || 0);
        setTotalPages(res.data.totalPages || 1);
      }
    } catch (err) {
      console.error('Error fetching activities:', err);
    } finally {
      setLoading(false);
    }
  }, [page, search, categoryFilter]);

  // Fetch Policies
  const fetchPolicies = useCallback(async () => {
    try {
      const res = await getWebsitePolicies({ search: policySearch });
      if (Array.isArray(res.data)) {
        setPolicies(res.data);
      }
    } catch (err) {
      console.error('Error loading policies:', err);
    }
  }, [policySearch]);

  // Fetch Notifications
  const fetchNotifications = useCallback(async () => {
    try {
      const res = await getNotifications();
      if (Array.isArray(res.data)) {
        setNotifications(res.data);
      }
    } catch (err) {
      console.error('Error loading notifications:', err);
    }
  }, []);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  useEffect(() => {
    if (activeTab === 'stream') {
      const timer = setTimeout(fetchActivities, 250);
      return () => clearTimeout(timer);
    } else if (activeTab === 'policies') {
      fetchPolicies();
    } else if (activeTab === 'alerts') {
      fetchNotifications();
    }
  }, [activeTab, fetchActivities, fetchPolicies, fetchNotifications]);

  // Handle Employee Drawer
  const handleOpenDrawer = async (empId, empName) => {
    setSelectedEmpId(empId || empName);
    setDrawerLoading(true);
    try {
      const res = await getEmployeeWebsiteActivity(empId || empName);
      setEmpDrawerData(res.data);
    } catch (err) {
      console.error('Error loading employee activity drawer:', err);
    } finally {
      setDrawerLoading(false);
    }
  };

  // Submit Activity Explanation
  const handleSubmitExplanation = async (e) => {
    e.preventDefault();
    if (!explainActivity || !explanationText) return;
    try {
      await submitActivityExplanation({
        activityId: explainActivity._id,
        explanation: explanationText
      });
      alert('Explanation submitted. Thank you for clarifying your activity.');
      setExplainActivity(null);
      setExplanationText('');
      fetchActivities();
    } catch (err) {
      alert('Failed to submit explanation: ' + (err.response?.data?.message || err.message));
    }
  };

  // Toggle Employee Consent
  const handleConsentToggle = async (e) => {
    const val = e.target.checked;
    setConsented(val);
    try {
      await setMonitoringConsent({ consent: val });
      const updatedUser = { ...user, monitoringConsent: val };
      localStorage.setItem('emp_user', JSON.stringify(updatedUser));
      fetchSummary();
    } catch (err) {
      console.error('Failed to update consent:', err);
    }
  };

  // Add/Update Policy
  const handleAddPolicy = async (e) => {
    e.preventDefault();
    if (!newPolicyDomain) return;
    try {
      await createWebsitePolicy({
        domain: newPolicyDomain,
        category: newPolicyCategory,
        thresholdSeconds: newPolicyThreshold
      });
      setNewPolicyDomain('');
      fetchPolicies();
    } catch (err) {
      alert('Failed to save policy: ' + (err.response?.data?.message || err.message));
    }
  };

  const handleUpdatePolicyCat = async (policyId, category) => {
    try {
      await updateWebsitePolicy(policyId, { category });
      fetchPolicies();
    } catch (err) {
      alert('Failed to update policy: ' + (err.response?.data?.message || err.message));
    }
  };

  return (
    <div>
      {/* ── Page Header ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 800, color: 'var(--text-primary)' }}>
            Website Activity & Tab Switching Detection
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 4 }}>
            Transparent, consented domain-level monitoring distinguishing work environments from non-work applications
          </p>
        </div>

        {/* Tab Switcher */}
        <div style={{ display: 'flex', background: '#ffffff', border: '1px solid var(--border)', borderRadius: 8, padding: 3, flexWrap: 'wrap', gap: 2 }}>
          {[
            { id: 'stream', label: '📊 Activity Stream' },
            { id: 'policies', label: '⚙️ Website Policies' },
            { id: 'alerts', label: '📧 Email Alerts Log' },
            { id: 'extension', label: '🔌 Agent & Consent' }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                border: 'none',
                background: activeTab === tab.id ? 'var(--blue-500)' : 'transparent',
                color: activeTab === tab.id ? '#ffffff' : 'var(--text-secondary)',
                padding: '6px 12px',
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'all 0.15s'
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Callout Box (Condition 1 & 11: Transparency & Privacy Charter) ── */}
      <div className="callout-box">
        <div className="callout-icon">🛡️</div>
        <div className="callout-content">
          <div className="callout-title">Privacy & Acceptable-Use Policy Assurance</div>
          EmpMonitor collects <strong>strictly website domains, category classifications, and session duration</strong>. We <strong>never</strong> capture passwords, keystrokes, personal chats, form contents, or body text. If an employee visits a non-work flagged site for official research or education, they may submit an explanation using the <strong>Right to Explain</strong> mechanism.
        </div>
      </div>

      {/* ── DASHBOARD KPI CARDS (Section 9: 5 Mandatory Cards) ── */}
      <div className="kpi-grid" style={{ marginBottom: 24 }}>
        {/* KPI 1: Monitoring Enabled */}
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Employees Monitoring Enabled</span>
            <div className="kpi-icon-wrap" style={{ background: '#eff6ff', color: '#2563eb' }}>👥</div>
          </div>
          <div>
            <div className="kpi-val">{summary?.monitoredEmployeesCount || 5}</div>
            <div className="kpi-meta">
              <span className="kpi-badge badge-green">Consented</span>
              <span>Transparent employee opt-in</span>
            </div>
          </div>
        </div>

        {/* KPI 2: Total Tab Switches */}
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Total Website Switches</span>
            <div className="kpi-icon-wrap" style={{ background: '#f5f3ff', color: '#7c3aed' }}>⚡</div>
          </div>
          <div>
            <div className="kpi-val">{(summary?.totalWebsiteSwitches || 0).toLocaleString()}</div>
            <div className="kpi-meta">
              <span className="kpi-badge badge-blue">Tab Telemetry</span>
              <span>Switch away/return events</span>
            </div>
          </div>
        </div>

        {/* KPI 3: Non-Work Browsing Time */}
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Non-Work Browsing Time</span>
            <div className="kpi-icon-wrap" style={{ background: '#fef2f2', color: '#dc2626' }}>⏳</div>
          </div>
          <div>
            <div className="kpi-val">
              {summary?.totalNonWorkBrowsingMinutes ? `${summary.totalNonWorkBrowsingMinutes} min` : '0 min'}
            </div>
            <div className="kpi-meta">
              <span className="kpi-badge badge-rose">Categorized</span>
              <span>Social & entertainment</span>
            </div>
          </div>
        </div>

        {/* KPI 4: Employees Above Threshold */}
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Employees Above Threshold</span>
            <div className="kpi-icon-wrap" style={{ background: '#fffbeb', color: '#d97706' }}>⚠</div>
          </div>
          <div>
            <div className="kpi-val">{summary?.employeesAboveThresholdCount || 0}</div>
            <div className="kpi-meta">
              <span className="kpi-badge badge-amber">&gt; 5 min continuous</span>
              <span>1m, 5m, 10m, 15m tiers</span>
            </div>
          </div>
        </div>

        {/* KPI 5: Email Notifications Sent */}
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Email Notifications Sent</span>
            <div className="kpi-icon-wrap" style={{ background: '#ecfdf5', color: '#059669' }}>📧</div>
          </div>
          <div>
            <div className="kpi-val">{summary?.emailNotificationsSentCount || 0}</div>
            <div className="kpi-meta">
              <span className="kpi-badge badge-green">Audit Logged</span>
              <span>{emailStatus?.smtpConfigured ? 'Live Nodemailer' : 'Simulated Test Mode'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── CHARTS ROW: Trends & Top Domains ── */}
      <div className="grid-2" style={{ marginBottom: 24 }}>
        {/* Daily Browsing Trends */}
        <div className="card">
          <div className="card-title">
            <div>
              📈 Daily Website Activity Breakdown
              <div className="card-subtitle">Productive vs. Non-productive duration in minutes</div>
            </div>
          </div>

          <div style={{ width: '100%', height: 240, marginTop: 12 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={summary?.dailyTrends || []} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="prodGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={CATEGORY_COLORS.PRODUCTIVE} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={CATEGORY_COLORS.PRODUCTIVE} stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="nonProdGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={CATEGORY_COLORS.NON_PRODUCTIVE} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={CATEGORY_COLORS.NON_PRODUCTIVE} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="date" stroke="#94a3b8" fontSize={10} tickLine={false} />
                <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} />
                <Tooltip content={<CustomTooltip unit="min" />} />
                <Area type="monotone" dataKey="productiveMinutes" name="Productive (min)" stroke={CATEGORY_COLORS.PRODUCTIVE} strokeWidth={2} fill="url(#prodGrad)" />
                <Area type="monotone" dataKey="nonProductiveMinutes" name="Non-Productive (min)" stroke={CATEGORY_COLORS.NON_PRODUCTIVE} strokeWidth={2} fill="url(#nonProdGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Top Accessed Domains */}
        <div className="card">
          <div className="card-title">
            <div>
              🌐 Top Accessed Website Domains
              <div className="card-subtitle">Volume and duration by domain classification</div>
            </div>
          </div>

          <div style={{ width: '100%', height: 240, marginTop: 12 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topDomains} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="domain" stroke="#94a3b8" fontSize={9} tickLine={false} />
                <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} />
                <Tooltip content={<CustomTooltip unit="min" />} />
                <Bar dataKey="totalMinutes" name="Total Duration (min)" radius={[4, 4, 0, 0]}>
                  {topDomains.map((entry, idx) => (
                    <Cell key={idx} fill={CATEGORY_COLORS[entry.category] || '#64748b'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* ── TAB 1: ACTIVITY STREAM ── */}
      {activeTab === 'stream' && (
        <div className="card">
          <div className="card-title">
            <div>
              ⚡ Live Website Activity & Tab Switching Stream
              <div className="card-subtitle">
                Showing page {page} of {totalPages} ({totalActivities} recorded events in MongoDB)
              </div>
            </div>

            {/* Filter buttons */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {['all', 'PRODUCTIVE', 'NON_PRODUCTIVE', 'NEUTRAL'].map((cat) => (
                <button
                  key={cat}
                  onClick={() => { setCategoryFilter(cat); setPage(1); }}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 4,
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: categoryFilter === cat ? 'var(--blue-500)' : 'var(--bg-elevated)',
                    color: categoryFilter === cat ? '#fff' : 'var(--text-secondary)',
                    border: '1px solid var(--border)'
                  }}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Website Domain</th>
                  <th>Category</th>
                  <th>Event Type</th>
                  <th>Duration</th>
                  <th>Timestamp</th>
                  <th>Alert Level</th>
                  <th>Monitoring Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: '30px 0', color: 'var(--text-muted)' }}>
                      Loading website telemetry from MongoDB...
                    </td>
                  </tr>
                ) : activities.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
                      <div style={{ fontSize: 24, marginBottom: 8 }}>🌐</div>
                      <div style={{ fontWeight: 600 }}>No Website Activity Recorded</div>
                      <div style={{ fontSize: 12, marginTop: 4 }}>
                        When employees browse with the extension active or switch tabs, events appear here automatically.
                      </div>
                    </td>
                  </tr>
                ) : (
                  activities.map((act) => (
                    <tr key={act._id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{act.employeeName}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{act.employeeEmail || 'Internal Employee'}</div>
                      </td>

                      <td>
                        <span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#2563eb' }}>
                          {act.domain}
                        </span>
                      </td>

                      <td>
                        <span style={{
                          padding: '3px 8px',
                          borderRadius: 4,
                          fontSize: 10.5,
                          fontWeight: 700,
                          background: act.category === 'PRODUCTIVE' ? '#ecfdf5' : act.category === 'NON_PRODUCTIVE' ? '#fef2f2' : '#f1f5f9',
                          color: act.category === 'PRODUCTIVE' ? '#065f46' : act.category === 'NON_PRODUCTIVE' ? '#991b1b' : '#475569',
                          border: `1px solid ${act.category === 'PRODUCTIVE' ? '#a7f3d0' : act.category === 'NON_PRODUCTIVE' ? '#fecaca' : '#cbd5e1'}`
                        }}>
                          {act.category}
                        </span>
                      </td>

                      <td>
                        <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                          {act.eventType === 'tab_switch_away' ? '↔ Switch Away' : act.eventType === 'tab_switch_back' ? '↩ Return Tab' : 'Domain Active'}
                        </span>
                      </td>

                      <td style={{ fontWeight: 700, color: act.category === 'NON_PRODUCTIVE' ? '#dc2626' : 'var(--text-primary)' }}>
                        {act.durationSeconds ? `${Math.round(act.durationSeconds / 60)} min (${act.durationSeconds}s)` : '0s'}
                      </td>

                      <td style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {new Date(act.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>

                      <td>
                        {act.thresholdExceeded ? (
                          <span className="badge-sample" style={{ background: '#fef2f2', color: '#dc2626', borderColor: '#fecaca' }}>
                            ⚠ {act.thresholdLevelMinutes}m Threshold
                          </span>
                        ) : (
                          <span style={{ fontSize: 11, color: '#059669' }}>✓ Within Limits</span>
                        )}
                      </td>

                      <td>
                        <span className="badge-verified">
                          LIVE MONITORING
                        </span>
                      </td>

                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            className="btn-secondary"
                            onClick={() => handleOpenDrawer(act.employee, act.employeeName)}
                            style={{ padding: '3px 8px', fontSize: 11 }}
                          >
                            Inspect
                          </button>
                          {act.category === 'NON_PRODUCTIVE' && (
                            <button
                              className="btn-secondary"
                              onClick={() => setExplainActivity(act)}
                              style={{ padding: '3px 8px', fontSize: 11, color: '#2563eb' }}
                              title="Submit explanation for this event"
                            >
                              Explain
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Showing page {page} of {totalPages}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                ← Previous
              </button>
              <button className="btn-secondary" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                Next →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 2: POLICIES (Admin Configurable, Section 3) ── */}
      {activeTab === 'policies' && (
        <div>
          {isAdmin && (
            <div className="card" style={{ marginBottom: 20 }}>
              <div className="card-title">
                <div>➕ Add / Update Website Policy Classification</div>
              </div>
              <form onSubmit={handleAddPolicy} style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <label className="form-label">Domain Name</label>
                  <input
                    className="form-input"
                    required
                    placeholder="e.g. reddit.com or twitch.tv"
                    value={newPolicyDomain}
                    onChange={(e) => setNewPolicyDomain(e.target.value)}
                  />
                </div>
                <div style={{ width: 180 }}>
                  <label className="form-label">Category Classification</label>
                  <select
                    className="form-input"
                    value={newPolicyCategory}
                    onChange={(e) => setNewPolicyCategory(e.target.value)}
                  >
                    <option value="PRODUCTIVE">PRODUCTIVE (Work)</option>
                    <option value="NON_PRODUCTIVE">NON_PRODUCTIVE (Alert)</option>
                    <option value="NEUTRAL">NEUTRAL (Unrestricted)</option>
                    <option value="BLOCKED_BY_POLICY">BLOCKED_BY_POLICY</option>
                  </select>
                </div>
                <div style={{ width: 140 }}>
                  <label className="form-label">Alert Threshold (sec)</label>
                  <input
                    type="number"
                    className="form-input"
                    value={newPolicyThreshold}
                    onChange={(e) => setNewPolicyThreshold(Number(e.target.value))}
                  />
                </div>
                <button type="submit" className="btn-primary" style={{ height: 40 }}>
                  Save Policy Rule
                </button>
              </form>
            </div>
          )}

          <div className="card">
            <div className="card-title">
              <div>
                🏢 Active Website Classification Policies ({policies.length})
                <div className="card-subtitle">Default and company-approved domain classification rules</div>
              </div>
            </div>

            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Domain</th>
                    <th>Classification Category</th>
                    <th>Alert Threshold</th>
                    <th>Notes / Purpose</th>
                    {isAdmin && <th>Quick Reclassify</th>}
                  </tr>
                </thead>
                <tbody>
                  {policies.map((p) => (
                    <tr key={p._id}>
                      <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{p.domain}</td>
                      <td>
                        <span style={{
                          padding: '3px 8px',
                          borderRadius: 4,
                          fontSize: 10.5,
                          fontWeight: 700,
                          background: p.category === 'PRODUCTIVE' ? '#ecfdf5' : p.category === 'NON_PRODUCTIVE' ? '#fef2f2' : '#f1f5f9',
                          color: p.category === 'PRODUCTIVE' ? '#065f46' : p.category === 'NON_PRODUCTIVE' ? '#991b1b' : '#475569'
                        }}>
                          {p.category}
                        </span>
                      </td>
                      <td>{p.thresholdSeconds ? `${p.thresholdSeconds / 60} minutes` : 'Immediate / Custom'}</td>
                      <td style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{p.notes || 'Default policy'}</td>
                      {isAdmin && (
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              className="btn-secondary"
                              onClick={() => handleUpdatePolicyCat(p._id, 'PRODUCTIVE')}
                              style={{ padding: '2px 8px', fontSize: 10, color: '#059669' }}
                            >
                              Work
                            </button>
                            <button
                              className="btn-secondary"
                              onClick={() => handleUpdatePolicyCat(p._id, 'NON_PRODUCTIVE')}
                              style={{ padding: '2px 8px', fontSize: 10, color: '#dc2626' }}
                            >
                              Non-Work
                            </button>
                            <button
                              className="btn-secondary"
                              onClick={() => handleUpdatePolicyCat(p._id, 'NEUTRAL')}
                              style={{ padding: '2px 8px', fontSize: 10, color: '#64748b' }}
                            >
                              Neutral
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 3: EMAIL ALERTS AUDIT LOG (Sections 4 & 5) ── */}
      {activeTab === 'alerts' && (
        <div>
          {/* SMTP Delivery Health Box */}
          <div className="card" style={{ marginBottom: 20 }}>
            <div className="card-title">
              <div>📧 Automated Email Notification Delivery Status</div>
              <span className={emailStatus?.smtpConfigured ? 'badge-verified' : 'badge-anonymous'}>
                {emailStatus?.smtpConfigured ? 'SMTP Online' : 'Simulated Test Engine'}
              </span>
            </div>

            <div className="grid-3" style={{ marginTop: 12 }}>
              <div style={{ background: '#f8fafc', padding: 12, borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Total Alerts Triggered</div>
                <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>{emailStatus?.total || 0}</div>
              </div>
              <div style={{ background: '#f8fafc', padding: 12, borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Simulated Deliveries</div>
                <div style={{ fontSize: 20, fontWeight: 800, color: '#2563eb', marginTop: 4 }}>{emailStatus?.simulatedTest || 0}</div>
              </div>
              <div style={{ background: '#f8fafc', padding: 12, borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Unverified Addresses Filtered</div>
                <div style={{ fontSize: 20, fontWeight: 800, color: '#059669', marginTop: 4 }}>{emailStatus?.skippedUnverified || 0}</div>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-title">
              <div>📜 Threshold Alerts Audit Log ({notifications.length})</div>
            </div>

            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Recipient</th>
                    <th>Employee</th>
                    <th>Domain</th>
                    <th>Threshold Level</th>
                    <th>Delivery Status</th>
                    <th>Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {notifications.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '30px 0', color: 'var(--text-muted)' }}>
                        No email alerts logged yet.
                      </td>
                    </tr>
                  ) : (
                    notifications.map((n) => (
                      <tr key={n._id}>
                        <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{n.recipient}</td>
                        <td>{n.employeeName}</td>
                        <td style={{ fontFamily: 'monospace' }}>{n.domain}</td>
                        <td>
                          <span className="badge-sample" style={{ background: '#fef2f2', color: '#dc2626', borderColor: '#fecaca' }}>
                            {n.threshold} Minutes Threshold
                          </span>
                        </td>
                        <td>
                          <span className={n.deliveryStatus === 'sent' ? 'badge-verified' : n.deliveryStatus === 'simulated_test' ? 'badge-historical' : 'badge-anonymous'}>
                            {n.deliveryStatus?.toUpperCase()}
                          </span>
                        </td>
                        <td style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {new Date(n.sentAt).toLocaleString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 4: AGENT & CONSENT PORTAL (Sections 1, 10 & 11) ── */}
      {activeTab === 'extension' && (
        <div className="grid-2">
          {/* Employee Consent & Status */}
          <div className="card">
            <div className="card-title">
              <div>👤 Employee Consent & Monitoring Policy Status</div>
              <span className={consented ? 'badge-verified' : 'badge-sample'}>
                {consented ? 'MONITORING CONSENTED' : 'MONITORING NOT CONNECTED'}
              </span>
            </div>

            <div style={{ background: '#f8fafc', padding: 16, borderRadius: 8, margin: '14px 0', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>Enable Website Domain Telemetry</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    Permits browser extension to transmit active domain and duration during working hours.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={consented}
                  onChange={handleConsentToggle}
                  style={{ width: 18, height: 18, cursor: 'pointer' }}
                />
              </div>
            </div>

            <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              Under our transparent workforce charter, monitoring is activated only with clear employee notification. If the browser extension is uninstalled or closed, your monitoring status automatically displays as <strong>MONITORING NOT CONNECTED</strong>.
            </p>
          </div>

          {/* Browser Extension Installation Package */}
          <div className="card">
            <div className="card-title">
              <div>🔌 Chrome / Edge WebExtension Agent Package</div>
              <span className="badge-verified">Manifest V3</span>
            </div>

            <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              The lightweight EmpMonitor extension runs locally in your browser. It does not inspect DOM contents, does not capture keystrokes, and communicates securely with your local EmpMonitor instance.
            </p>

            <div style={{ background: 'var(--bg-elevated)', borderRadius: 6, padding: 12, margin: '12px 0', fontSize: 12, fontFamily: 'monospace' }}>
              Extension Directory: <strong>./extension</strong><br />
              Target Host: <strong>{process.env.REACT_APP_API_URL || 'http://localhost:5001/api'}</strong><br />
              Permissions: <strong>tabs, storage (Minimum Required)</strong>
            </div>

            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              To install unpacked in Chrome or Edge:
              <ol style={{ paddingLeft: 18, marginTop: 6 }}>
                <li>Open <code>chrome://extensions</code></li>
                <li>Enable <strong>Developer mode</strong> (top right)</li>
                <li>Click <strong>Load unpacked</strong> and select the <code>extension</code> folder</li>
              </ol>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: EXPLAIN ACTIVITY (Section 5 & 10) ── */}
      {explainActivity && (
        <div className="modal-overlay" onClick={() => setExplainActivity(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">Submit Activity Explanation</div>
              <button className="modal-close" onClick={() => setExplainActivity(null)}>✕</button>
            </div>

            <form onSubmit={handleSubmitExplanation}>
              <div className="modal-body">
                <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 16 }}>
                  If your visit to <strong>{explainActivity.domain}</strong> was for work-related research, client tasks, or professional training, please provide context for administration review.
                </p>

                <div className="form-group">
                  <label className="form-label">Work-Related Justification / Context *</label>
                  <textarea
                    rows={4}
                    required
                    className="form-input"
                    style={{ height: 'auto', padding: '10px 14px' }}
                    placeholder="e.g. Official software library documentation tutorial on YouTube for Sprint #14..."
                    value={explanationText}
                    onChange={(e) => setExplanationText(e.target.value)}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setExplainActivity(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Submit Explanation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── DRAWER: EMPLOYEE WEBSITE ACTIVITY TIMELINE ── */}
      {selectedEmpId && (
        <div className="modal-overlay" onClick={() => setSelectedEmpId(null)}>
          <div className="modal-content" style={{ maxWidth: 700 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">Employee Website Activity Audit Trail</div>
              <button className="modal-close" onClick={() => setSelectedEmpId(null)}>✕</button>
            </div>

            <div className="modal-body">
              {drawerLoading || !empDrawerData ? (
                <div style={{ textAlign: 'center', padding: '30px 0', color: 'var(--text-muted)' }}>
                  Loading employee browsing activity...
                </div>
              ) : (
                <div>
                  <div className="grid-3" style={{ marginBottom: 16 }}>
                    <div className="card" style={{ padding: 12 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)' }}>Total Recorded Events</div>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>{empDrawerData.totalEvents}</div>
                    </div>
                    <div className="card" style={{ padding: 12 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)' }}>Non-Work Browsing</div>
                      <div style={{ fontSize: 18, fontWeight: 800, color: '#dc2626', marginTop: 4 }}>
                        {Math.round(empDrawerData.nonWorkDurationSeconds / 60)} min
                      </div>
                    </div>
                    <div className="card" style={{ padding: 12 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)' }}>Productive Browsing</div>
                      <div style={{ fontSize: 18, fontWeight: 800, color: '#059669', marginTop: 4 }}>
                        {Math.round(empDrawerData.productiveDurationSeconds / 60)} min
                      </div>
                    </div>
                  </div>

                  <div className="data-table-wrap" style={{ maxHeight: 260, overflowY: 'auto' }}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Domain</th>
                          <th>Category</th>
                          <th>Duration</th>
                          <th>Timestamp</th>
                          <th>Alert Triggered</th>
                        </tr>
                      </thead>
                      <tbody>
                        {empDrawerData.activities?.map((a) => (
                          <tr key={a._id}>
                            <td style={{ fontFamily: 'monospace' }}>{a.domain}</td>
                            <td>
                              <span style={{ fontSize: 11, fontWeight: 700, color: a.category === 'PRODUCTIVE' ? '#059669' : '#dc2626' }}>
                                {a.category}
                              </span>
                            </td>
                            <td>{Math.round(a.durationSeconds / 60)}m ({a.durationSeconds}s)</td>
                            <td style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              {new Date(a.startedAt).toLocaleTimeString()}
                            </td>
                            <td>{a.thresholdExceeded ? '⚠ Yes' : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button className="btn-secondary" onClick={() => setSelectedEmpId(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default WebsiteActivity;

