import React, { useState } from 'react';
import AgentRiskIndicator from './AgentRiskIndicator';

const AgentApprovalDialog = ({ proposal, busy, onApprove, onReject, onExecute, onClose }) => {
  const [rejectReason, setRejectReason] = useState('');
  if (!proposal) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        padding: '16px'
      }}
    >
      <div className="card" style={{ maxWidth: '720px', width: '100%', maxHeight: '85vh', overflowY: 'auto', padding: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <h3 style={{ margin: 0 }}>Human-in-the-Loop Proposal Review</h3>
          <AgentRiskIndicator level={proposal.riskLevel} />
        </div>

        <div style={{ fontSize: '13px', marginBottom: '12px', color: 'var(--text-secondary)' }}>
          <div><strong>Proposal ID:</strong> <code>{proposal.proposalId}</code></div>
          <div><strong>Department:</strong> {proposal.department} | <strong>Status:</strong> {proposal.status}</div>
          <div><strong>Integrity Hash:</strong> <code>{String(proposal.integrityHash || '').slice(0, 16)}...</code></div>
        </div>

        <div style={{ marginBottom: '16px' }}>
          <h4 style={{ marginBottom: '8px' }}>Proposed Changes</h4>
          {(proposal.proposedActions || []).map((a, i) => (
            <div key={`${a.taskId}-${i}`} style={{ padding: '10px', border: '1px solid #e2e8f0', borderRadius: '8px', marginBottom: '8px' }}>
              <div><strong>Task:</strong> {a.taskTitle}</div>
              <div style={{ fontSize: '13px', marginTop: '4px' }}>
                <strong>Current Assignment:</strong> {a.currentAssigneeName || 'Unassigned'} &rarr;{' '}
                <strong>Proposed Assignment:</strong> {a.proposedAssigneeName}
              </div>
              <div style={{ fontSize: '12px', marginTop: '4px', color: 'var(--text-secondary)' }}>
                <strong>Reason:</strong> {a.reason}
              </div>
              <div style={{ fontSize: '12px', marginTop: '4px' }}>
                <strong>Predicted Duration:</strong>{' '}
                {a.predictedDurationHours !== null && a.predictedDurationHours !== undefined ? `${a.predictedDurationHours}h` : 'Unavailable'}
                {a.expectedImprovement ? ` | Impact: ${a.expectedImprovement}` : ''}
              </div>
            </div>
          ))}
        </div>

        {proposal.status === 'PENDING_APPROVAL' && (
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
              Optional Rejection Reason
            </label>
            <input
              type="text"
              className="form-control"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Enter reason if rejecting..."
              style={{ width: '100%', padding: '8px' }}
            />
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
            Close
          </button>
          {proposal.status === 'PENDING_APPROVAL' && (
            <>
              <button
                type="button"
                className="btn"
                style={{ backgroundColor: '#dc2626', color: '#fff' }}
                disabled={busy}
                onClick={() => onReject(proposal.proposalId, rejectReason)}
              >
                Reject
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => onApprove(proposal.proposalId)}
              >
                {busy ? 'Processing...' : 'Confirm Approval'}
              </button>
            </>
          )}
          {proposal.status === 'APPROVED' && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => onExecute(proposal.proposalId)}
            >
              {busy ? 'Executing...' : 'Execute Approved Actions'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default AgentApprovalDialog;
