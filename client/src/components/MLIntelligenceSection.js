import React, { useState, useEffect } from 'react';
import { predictTaskDuration, getDepartmentWorkloadML, getMLModelMetrics } from '../services/api';

const MLIntelligenceSection = ({ department = 'Engineering' }) => {
  // ── Task Duration Predictor State ──
  const [taskTitle, setTaskTitle]       = useState('Backend Microservice API');
  const [plannedHours, setPlannedHours] = useState('4.0');
  const [projectId, setProjectId]       = useState('');
  const [isContainer, setIsContainer]   = useState(false);
  const [predicting, setPredicting]     = useState(false);
  const [prediction, setPrediction]     = useState(null);
  const [predError, setPredError]       = useState(null);

  // ── Workload Anomaly State ──
  const [workloadData, setWorkloadData] = useState(null);
  const [workloadLoading, setWorkloadLoading] = useState(true);

  // ── Model Metrics State ──
  const [metricsData, setMetricsData]   = useState(null);
  const [metricsLoading, setMetricsLoading] = useState(true);

  // Load Department Workload & Model Metrics on Mount
  useEffect(() => {
    let isMounted = true;

    async function loadData() {
      try {
        const [wRes, mRes] = await Promise.all([
          getDepartmentWorkloadML().catch(() => ({ data: null })),
          getMLModelMetrics().catch(() => ({ data: null }))
        ]);
        if (isMounted) {
          if (wRes?.data?.success) setWorkloadData(wRes.data);
          if (mRes?.data?.success) setMetricsData(mRes.data.metrics);
        }
      } finally {
        if (isMounted) {
          setWorkloadLoading(false);
          setMetricsLoading(false);
        }
      }
    }

    loadData();
    return () => { isMounted = false; };
  }, [department]);

  const handlePredict = async (e) => {
    e.preventDefault();
    setPredicting(true);
    setPredError(null);
    try {
      const res = await predictTaskDuration({
        task_title: taskTitle,
        planned_hours: parseFloat(plannedHours) || 0,
        project_id: projectId.trim() || null,
        is_container: isContainer,
        department
      });
      if (res.data?.success) {
        setPrediction(res.data.prediction);
      } else {
        setPredError(res.data?.message || 'Prediction failed.');
      }
    } catch (err) {
      setPredError(err.response?.data?.message || err.message || 'Error communicating with ML microservice.');
    } finally {
      setPredicting(false);
    }
  };

  const getCategoryBadge = (category) => {
    switch (category) {
      case 'High Workload Anomaly':
        return { label: 'High Anomaly', bg: '#fef2f2', color: '#dc2626', border: '#fecaca' };
      case 'Elevated Workload':
        return { label: 'Elevated Workload', bg: '#fffbeb', color: '#d97706', border: '#fde68a' };
      default:
        return { label: 'Normal Workload', bg: '#ecfdf5', color: '#059669', border: '#a7f3d0' };
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* ── Section Header ── */}
      <div style={{
        background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
        color: '#ffffff',
        padding: '24px 28px',
        borderRadius: 14,
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 16
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <span style={{ fontSize: 22 }}>🧠</span>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
              Machine Learning Workforce Intelligence
            </h2>
            <span style={{
              background: 'rgba(56,189,248,0.2)',
              color: '#38bdf8',
              border: '1px solid rgba(56,189,248,0.4)',
              fontSize: 11,
              fontWeight: 700,
              padding: '2px 8px',
              borderRadius: 6
            }}>
              Port 8000 (FastAPI)
            </span>
          </div>
          <p style={{ margin: 0, fontSize: 13, color: '#94a3b8', maxWidth: 700 }}>
            Locally trained supervised regression for task completion duration and unsupervised Isolation Forest for team workload anomaly detection.
          </p>
        </div>

        <div style={{
          background: 'rgba(255,255,255,0.06)',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: 8,
          padding: '10px 16px',
          textAlign: 'right'
        }}>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>Champion Regressor</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#38bdf8' }}>
            {metricsData?.task_duration_regression?.champion_model
              ? `${metricsData.task_duration_regression.champion_model} (R²: ${metricsData.task_duration_regression.evaluation_metrics?.[metricsData.task_duration_regression.champion_model]?.R2_score ?? 'N/A'})`
              : 'ML Benchmark Pending / Unavailable'}
          </div>
        </div>
      </div>

      {/* ── 2-Column Layout: Task Duration Predictor & Workload Anomaly Summary ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 20 }}>
        
        {/* ── Module 1: Interactive Task Duration Predictor ── */}
        <div style={{
          background: '#ffffff',
          borderRadius: 12,
          padding: '20px 24px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <span style={{ fontSize: 18 }}>⏱️</span>
            <div>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
                Task Duration Prediction (Supervised Regression)
              </h3>
              <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>
                Estimates actual completion time using gradient-boosted trees
              </p>
            </div>
          </div>

          <form onSubmit={handlePredict} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 2 }}>
                Task Title / Description
              </label>
              <span style={{ display: 'block', fontSize: 11, color: '#64748b', marginBottom: 6 }}>
                Organizational tracking label (ML duration inference is computed from planned hours, task structure, and project telemetry)
              </span>
              <input
                type="text"
                value={taskTitle}
                onChange={e => setTaskTitle(e.target.value)}
                placeholder="e.g. Implement User Authentication"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  fontSize: 13,
                  boxSizing: 'border-box'
                }}
                required
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                  Planned Hours (Estimate)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={plannedHours}
                  onChange={e => setPlannedHours(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    fontSize: 13,
                    boxSizing: 'border-box'
                  }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                  Project UUID (Optional)
                </label>
                <input
                  type="text"
                  value={projectId}
                  onChange={e => setProjectId(e.target.value)}
                  placeholder="e.g. prj_alpha_01"
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    fontSize: 13,
                    boxSizing: 'border-box'
                  }}
                />
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <input
                type="checkbox"
                id="containerCheck"
                checked={isContainer}
                onChange={e => setIsContainer(e.target.checked)}
              />
              <label htmlFor="containerCheck" style={{ fontSize: 12, color: '#475569', cursor: 'pointer' }}>
                Major milestone / container task (aggregate of sub-tasks)
              </label>
            </div>

            <button
              type="submit"
              disabled={predicting}
              style={{
                marginTop: 8,
                background: '#2563eb',
                color: '#ffffff',
                border: 'none',
                padding: '10px 16px',
                borderRadius: 8,
                fontWeight: 600,
                fontSize: 13,
                cursor: predicting ? 'not-allowed' : 'pointer',
                transition: 'background 0.15s'
              }}
            >
              {predicting ? 'Calculating ML Inference...' : 'Predict Completion Duration'}
            </button>
          </form>

          {predError && (
            <div style={{ marginTop: 12, padding: '10px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, color: '#dc2626', fontSize: 12 }}>
              {predError}
            </div>
          )}

          {prediction && (
            <div style={{
              marginTop: 16,
              padding: '14px 16px',
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 10
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                <div>
                  <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                    Predicted Duration
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 800, color: '#0f172a' }}>
                    {prediction.predicted_duration_hours} <span style={{ fontSize: 14, fontWeight: 500, color: '#64748b' }}>hrs ({prediction.predicted_duration_minutes} mins)</span>
                  </div>
                </div>

                <span style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '3px 8px',
                  borderRadius: 6,
                  background: prediction.is_cold_start_fallback ? '#fffbeb' : '#eff6ff',
                  color: prediction.is_cold_start_fallback ? '#b45309' : '#2563eb',
                  border: `1px solid ${prediction.is_cold_start_fallback ? '#fde68a' : '#bfdbfe'}`
                }}>
                  {prediction.is_cold_start_fallback ? 'Global Baseline Prior' : 'Project Prior Active'}
                </span>
              </div>

              <div style={{ fontSize: 12, color: '#475569', marginBottom: 6 }}>
                <strong>Estimated Planning Window (Expected Variance):</strong> {prediction.confidence_interval_hours[0]}h – {prediction.confidence_interval_hours[1]}h
              </div>

              {prediction.fallback_reason && (
                <div style={{ fontSize: 11, color: '#b45309', background: '#fffbeb', padding: '6px 8px', borderRadius: 4, marginTop: 4 }}>
                  ℹ️ {prediction.fallback_reason}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── Module 2: Department Workload Anomaly Summary ── */}
        <div style={{
          background: '#ffffff',
          borderRadius: 12,
          padding: '20px 24px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <span style={{ fontSize: 18 }}>🛡️</span>
            <div>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
                Department Workload Anomaly (Isolation Forest)
              </h3>
              <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>
                Statistical detection of chronic overtime and irregular hours
              </p>
            </div>
          </div>

          {workloadLoading ? (
            <div style={{ textAlign: 'center', padding: '32px', color: '#64748b', fontSize: 13 }}>
              Evaluating team workload patterns...
            </div>
          ) : !workloadData ? (
            <div style={{ textAlign: 'center', padding: '32px', color: '#64748b', fontSize: 13 }}>
              Unable to load workload anomaly telemetry.
            </div>
          ) : (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 16 }}>
                <div style={{ padding: '12px', background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 8, textAlign: 'center' }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#065f46' }}>NORMAL LOAD</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: '#059669' }}>
                    {workloadData.summary?.normalCount || 0}
                  </div>
                </div>

                <div style={{ padding: '12px', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, textAlign: 'center' }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#92400e' }}>ELEVATED LOAD</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: '#d97706' }}>
                    {workloadData.summary?.elevatedCount || 0}
                  </div>
                </div>

                <div style={{ padding: '12px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, textAlign: 'center' }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#991b1b' }}>HIGH ANOMALY</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: '#dc2626' }}>
                    {workloadData.summary?.highAnomalyCount || 0}
                  </div>
                </div>
              </div>

              {/* Team Evaluations List */}
              <div style={{ maxHeight: 220, overflowY: 'auto' }}>
                {workloadData.evaluations?.map(ev => {
                  const badge = getCategoryBadge(ev.anomalyCategory);
                  return (
                    <div key={ev.employeeId} style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                      borderBottom: '1px solid #f1f5f9',
                      fontSize: 13
                    }}>
                      <div>
                        <div style={{ fontWeight: 600, color: '#0f172a' }}>{ev.name}</div>
                        <div style={{ fontSize: 11, color: '#64748b' }}>
                          {ev.isColdStartFallback ? '⚠️ Calibrated prior (<5 days)' : `${ev.daysLogged} operational days evaluated`}
                        </div>
                      </div>

                      <div style={{ textAlign: 'right' }}>
                        <span style={{
                          fontSize: 11,
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: 4,
                          background: badge.bg,
                          color: badge.color,
                          border: `1px solid ${badge.border}`
                        }}>
                          {badge.label} ({ev.anomalyScore}%)
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div style={{ marginTop: 12, padding: '8px 10px', background: '#f8fafc', borderRadius: 6, fontSize: 11, color: '#64748b', border: '1px solid #e2e8f0' }}>
                🛡️ <em>{workloadData.disclaimer}</em>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Model Evaluation Benchmarks & Comparative Transparency ── */}
      <div style={{
        background: '#ffffff',
        borderRadius: 12,
        padding: '20px 24px',
        border: '1px solid #e2e8f0'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
              Empirical Machine Learning Benchmarks & Model Evaluation
            </h3>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: '#64748b' }}>
              Chronological 80/20 train/test evaluation on 80,000 completed software engineering tasks
            </p>
          </div>
          <span style={{ fontSize: 11, fontWeight: 600, background: '#f1f5f9', padding: '4px 8px', borderRadius: 4, color: '#334155' }}>
            Zero Simulated Data
          </span>
        </div>

        {metricsLoading || !metricsData ? (
          <div style={{ padding: '20px', textAlign: 'center', color: '#64748b', fontSize: 13 }}>
            Loading empirical model metrics...
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, textAlign: 'left' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', textTransform: 'uppercase', fontSize: 11 }}>
                  <th style={{ padding: '10px 14px' }}>Model Architecture</th>
                  <th style={{ padding: '10px 14px' }}>MAE (Hours)</th>
                  <th style={{ padding: '10px 14px' }}>RMSE (Hours)</th>
                  <th style={{ padding: '10px 14px' }}>R² Coefficient</th>
                  <th style={{ padding: '10px 14px' }}>Training Time</th>
                  <th style={{ padding: '10px 14px' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(metricsData.task_duration_regression?.evaluation_metrics || {}).map(([mName, m]) => {
                  const isChamp = mName === metricsData.task_duration_regression?.champion_model;
                  return (
                    <tr key={mName} style={{ borderBottom: '1px solid #f1f5f9', background: isChamp ? '#f0fdf4' : 'transparent' }}>
                      <td style={{ padding: '10px 14px', fontWeight: isChamp ? 700 : 500, color: isChamp ? '#15803d' : '#0f172a' }}>
                        {mName}
                      </td>
                      <td style={{ padding: '10px 14px', color: '#334155' }}>{m.MAE_hours} hrs</td>
                      <td style={{ padding: '10px 14px', color: '#334155' }}>{m.RMSE_hours} hrs</td>
                      <td style={{ padding: '10px 14px', fontWeight: 700, color: m.R2_score > 0 ? '#15803d' : '#b91c1c' }}>
                        {m.R2_score}
                      </td>
                      <td style={{ padding: '10px 14px', color: '#64748b' }}>{m.training_time_sec}s</td>
                      <td style={{ padding: '10px 14px' }}>
                        {isChamp ? (
                          <span style={{ fontSize: 10, fontWeight: 700, background: '#dcfce7', color: '#166534', padding: '2px 6px', borderRadius: 4 }}>
                            Selected Champion
                          </span>
                        ) : (
                          <span style={{ fontSize: 10, color: '#94a3b8' }}>Evaluated</span>
                        )}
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
  );
};

export default MLIntelligenceSection;
