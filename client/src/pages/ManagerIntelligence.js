import React, { useState, useEffect, useCallback } from 'react';
import MLIntelligenceSection from '../components/MLIntelligenceSection';
import { getManagerTeam, getWorkloadAnomaly, getWorkforceInsights } from '../services/api';
import { getCurrentUser } from '../utils/authRole';

const ManagerIntelligence = () => {
  const user = getCurrentUser();
  const department = user.department || 'Engineering';

  const [team, setTeam] = useState([]);
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [empAnomaly, setEmpAnomaly] = useState(null);
  const [empLoading, setEmpLoading] = useState(false);
  const [empError, setEmpError] = useState('');

  const [insights, setInsights] = useState([]);
  const [insightsError, setInsightsError] = useState('');

  const loadBase = useCallback(async () => {
    try {
      const [tRes, iRes] = await Promise.all([
        getManagerTeam().catch(() => ({ data: { employees: [] } })),
        getWorkforceInsights().catch(err => ({ error: err.response?.data?.message || 'Unable to load department insights.' }))
      ]);
      const emps = tRes.data?.employees || [];
      setTeam(emps);
      if (emps.length > 0) setSelectedEmpId(emps[0]._id);
      if (iRes.error) setInsightsError(iRes.error);
      else setInsights(iRes.data?.insights || []);
    } catch {
      // handled gracefully
    }
  }, []);

  useEffect(() => {
    loadBase();
  }, [loadBase]);

  const loadEmployeeAnomaly = useCallback(async (empId) => {
    if (!empId) return;
    setEmpLoading(true);
    setEmpError('');
    try {
      const res = await getWorkloadAnomaly(empId);
      setEmpAnomaly(res.data);
    } catch (err) {
      setEmpError(err.response?.data?.message || 'ML service unavailable or insufficient employee data.');
      setEmpAnomaly(null);
    } finally {
      setEmpLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedEmpId) loadEmployeeAnomaly(selectedEmpId);
  }, [selectedEmpId, loadEmployeeAnomaly]);

  return (
    <div style={{ maxWidth: 1280, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div className="ds-page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="ds-page-title">{department} Workforce Intelligence</h1>
          <p className="ds-page-subtitle">
            ML task duration predictions, statistical workload anomaly indicators, and department productivity patterns
          </p>
        </div>
      </div>

      {/* Existing ML Module */}
      <MLIntelligenceSection department={department} />

      {/* Individual Employee Workload Anomaly Drill-Down */}
      <div className="ds-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Individual Employee Workload Pattern Analysis</h3>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
              Inspect statistical Isolation Forest output and contributing indicators per {department} team member
            </p>
          </div>
          <select
            className="form-input"
            value={selectedEmpId}
            onChange={e => setSelectedEmpId(e.target.value)}
            style={{ width: 'auto', minWidth: 240, padding: '7px 12px', fontSize: 13 }}
          >
            {team.map(m => (
              <option key={m._id} value={m._id}>{m.name} ({m.designation || m.role})</option>
            ))}
          </select>
        </div>

        {empLoading ? (
          <div style={{ padding: 20, color: 'var(--text-muted)', fontSize: 13 }}>Evaluating employee workload telemetry...</div>
        ) : empError ? (
          <div style={{ padding: 14, background: 'var(--yellow-bg)', border: '1px solid var(--yellow-border)', borderRadius: 8, fontSize: 12.5, color: '#92400e' }}>
            ⚠️ {empError}
          </div>
        ) : empAnomaly?.workloadAnomaly ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
            <div style={{ padding: 14, background: 'var(--bg-base)', borderRadius: 8, border: '1px solid var(--border)' }}>
              <div className="ds-stat-label">Classification</div>
              <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>{empAnomaly.workloadAnomaly.anomaly_category}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                Anomaly Score: <strong>{empAnomaly.workloadAnomaly.anomaly_score}%</strong>
              </div>
            </div>
            <div style={{ padding: 14, background: 'var(--bg-base)', borderRadius: 8, border: '1px solid var(--border)' }}>
              <div className="ds-stat-label">Explanation &amp; Calibration</div>
              <div style={{ fontSize: 12.5, marginTop: 4, color: 'var(--text-secondary)' }}>
                {empAnomaly.workloadAnomaly.fallback_reason || empAnomaly.workloadAnomaly.explanation || 'Evaluated using logged attendance session hours.'}
              </div>
            </div>
            <div style={{ padding: 14, background: 'var(--bg-base)', borderRadius: 8, border: '1px solid var(--border)' }}>
              <div className="ds-stat-label">Contributing Indicators</div>
              <ul style={{ margin: '6px 0 0 16px', padding: 0, fontSize: 12, color: 'var(--text-secondary)' }}>
                {(empAnomaly.workloadAnomaly.contributing_indicators || ['Baseline attendance hours within normal range']).map((ind, idx) => (
                  <li key={idx}>{ind}</li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <div style={{ padding: 14, color: 'var(--text-muted)', fontSize: 13 }}>No employee selected or insufficient telemetry data.</div>
        )}

        <div style={{ marginTop: 12, padding: '8px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid var(--border)', fontSize: 11.5, color: 'var(--text-muted)' }}>
          🛡️ Disclaimer: Statistical workload anomaly indicators evaluate work-hour variance and task allocation only. They are never a medical burnout diagnosis or psychological assessment.
        </div>
      </div>

      {/* Department Operational Patterns */}
      <div className="ds-card">
        <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700 }}>Department Productivity &amp; Task Completion Patterns</h3>
        {insightsError ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{insightsError}</div>
        ) : insights.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No operational pattern insights available for current records.</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
            {insights.map(ins => (
              <div key={ins.id} style={{ padding: 14, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-base)' }}>
                <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 4 }}>{ins.title}</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 6 }}>{ins.summary}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Formula: <code>{ins.calculationFormula}</code></div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default ManagerIntelligence;
