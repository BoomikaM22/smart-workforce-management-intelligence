import React from 'react';

const AgentRecommendationCard = ({ action }) => {
  if (!action) return null;
  return (
    <div className="card" style={{ padding: '14px', marginBottom: '10px', borderLeft: '4px solid #4f46e5' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <strong style={{ fontSize: '14px' }}>{action.taskTitle}</strong>
        {typeof action.suitabilityScore === 'number' && (
          <span className="badge" style={{ backgroundColor: '#dcfce7', color: '#166534', padding: '2px 8px', borderRadius: '10px', fontSize: '12px' }}>
            Suitability: {action.suitabilityScore}/100
          </span>
        )}
      </div>
      <div style={{ fontSize: '13px', marginTop: '6px', color: 'var(--text-secondary)' }}>
        <span>{action.currentAssigneeName || 'Unassigned'}</span>
        {' -> '}
        <strong>{action.proposedAssigneeName}</strong>
      </div>
      <div style={{ fontSize: '12px', marginTop: '6px' }}>
        <strong>Reason:</strong> {action.reason}
      </div>
      <div style={{ display: 'flex', gap: '16px', marginTop: '6px', fontSize: '12px', color: 'var(--text-secondary)' }}>
        <span>
          ML Duration:{' '}
          {action.predictedDurationHours !== null && action.predictedDurationHours !== undefined
            ? `${action.predictedDurationHours}h (HistGradientBoosting)`
            : 'Unavailable'}
        </span>
        {action.plannedHours ? <span>Planned: {action.plannedHours}h</span> : null}
      </div>
      {action.expectedImprovement && (
        <div style={{ fontSize: '12px', marginTop: '4px', color: '#0369a1' }}>
          {action.expectedImprovement}
        </div>
      )}
    </div>
  );
};

export default AgentRecommendationCard;
