import React from 'react';
import AgentRiskIndicator from './AgentRiskIndicator';
import AgentRecommendationCard from './AgentRecommendationCard';

const AgentPlanViewer = ({ proposal, onOpenApproval }) => {
  if (!proposal) return null;
  return (
    <div className="card" style={{ padding: '16px', marginBottom: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h4 style={{ margin: 0 }}>{proposal.title}</h4>
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>
            ID: <code>{proposal.proposalId}</code> | Dept: <strong>{proposal.department}</strong> | Status:{' '}
            <strong>{proposal.status}</strong>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <AgentRiskIndicator level={proposal.riskLevel} />
          {['PENDING_APPROVAL', 'APPROVED'].includes(proposal.status) && (
            <button type="button" className="btn btn-primary" onClick={() => onOpenApproval(proposal)}>
              {proposal.status === 'PENDING_APPROVAL' ? 'Review & Approve' : 'Execute Approved Plan'}
            </button>
          )}
        </div>
      </div>
      {proposal.description && (
        <p style={{ fontSize: '13px', marginTop: '10px', marginBottom: '12px' }}>{proposal.description}</p>
      )}
      <div>
        {(proposal.proposedActions || []).map((act, idx) => (
          <AgentRecommendationCard key={`${act.taskId}-${idx}`} action={act} />
        ))}
      </div>
    </div>
  );
};

export default AgentPlanViewer;
