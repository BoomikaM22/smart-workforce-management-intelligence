import React from 'react';

const AgentExecutionHistory = ({ executions = [] }) => {
  return (
    <div className="card" style={{ padding: '16px' }}>
      <h3 style={{ marginTop: 0, marginBottom: '12px' }}>Agent Execution History</h3>
      {executions.length === 0 ? (
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>No agent executions recorded yet.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%', fontSize: '13px' }}>
            <thead>
              <tr>
                <th>Proposal ID</th>
                <th>Approved By</th>
                <th>Executed By</th>
                <th>Status</th>
                <th>Timestamp</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {executions.map((ex) => (
                <tr key={ex.executionId}>
                  <td><code>{ex.proposalId}</code></td>
                  <td>{ex.approvedBy?.name || 'Manager/Admin'}</td>
                  <td>{ex.initiatedBy?.name || 'Manager/Admin'}</td>
                  <td>
                    <span
                      className="badge"
                      style={{
                        backgroundColor: ex.executionStatus === 'EXECUTED' ? '#dcfce7' : '#fee2e2',
                        color: ex.executionStatus === 'EXECUTED' ? '#166534' : '#991b1b',
                        padding: '2px 8px',
                        borderRadius: '10px'
                      }}
                    >
                      {ex.executionStatus}
                    </span>
                  </td>
                  <td>{ex.executionCompletedAt ? new Date(ex.executionCompletedAt).toLocaleString() : '—'}</td>
                  <td>
                    {ex.executionStatus === 'EXECUTED'
                      ? `${(ex.actionResults || []).length} action(s) applied`
                      : ex.failureReason || 'Failed'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default AgentExecutionHistory;
