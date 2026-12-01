import React, { useState } from 'react';
import AgentToolActivity from './AgentToolActivity';
import AgentRecommendationCard from './AgentRecommendationCard';

const QUICK_PROMPTS = [
  'Analyse my department and identify employees who are overloaded.',
  'Find all overdue tasks.',
  'Suggest employees for unassigned tasks.',
  'Prepare a workload redistribution plan.'
];

const AgentChatPanel = ({ messages, loading, onSendMessage }) => {
  const [input, setInput] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!input.trim() || loading) return;
    onSendMessage(input.trim());
    setInput('');
  };

  return (
    <div className="card" style={{ padding: '16px', marginBottom: '16px' }}>
      <h3 style={{ marginTop: 0, marginBottom: '10px' }}>Agentic Workforce Operations Chat</h3>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
        {QUICK_PROMPTS.map((qp) => (
          <button
            key={qp}
            type="button"
            className="btn btn-secondary"
            style={{ fontSize: '12px', padding: '5px 10px' }}
            disabled={loading}
            onClick={() => onSendMessage(qp)}
          >
            {qp}
          </button>
        ))}
      </div>

      <div
        style={{
          maxHeight: '340px',
          overflowY: 'auto',
          border: '1px solid #e2e8f0',
          borderRadius: '8px',
          padding: '12px',
          marginBottom: '12px',
          backgroundColor: '#f8fafc'
        }}
      >
        {messages.length === 0 ? (
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0 }}>
            Ask a workforce operations question or trigger a quick prompt above. All mutations require explicit human approval.
          </p>
        ) : (
          messages.map((m, idx) => (
            <div key={idx} style={{ marginBottom: '12px' }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: m.role === 'user' ? '#1e293b' : '#4f46e5' }}>
                {m.role === 'user' ? 'You' : `Workforce Agent (${m.intent || 'assistant'})`}
              </div>
              <div style={{ fontSize: '13px', marginTop: '3px' }}>{m.text}</div>
              {m.toolsUsed && <AgentToolActivity toolsUsed={m.toolsUsed} />}
              {m.recommendations && m.recommendations.length > 0 && (
                <div style={{ marginTop: '8px' }}>
                  {m.recommendations.map((rec, rIdx) => (
                    <AgentRecommendationCard key={rIdx} action={rec} />
                  ))}
                </div>
              )}
            </div>
          ))
        )}
        {loading && <AgentToolActivity loading />}
      </div>

      <form onSubmit={handleSubmit} style={{ display: 'flex', gap: '8px' }}>
        <input
          type="text"
          className="form-control"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about overloaded employees, overdue tasks, or request a rebalance plan..."
          style={{ flex: 1, padding: '10px' }}
          disabled={loading}
        />
        <button type="submit" className="btn btn-primary" disabled={loading || !input.trim()}>
          {loading ? 'Analyzing...' : 'Send'}
        </button>
      </form>
    </div>
  );
};

export default AgentChatPanel;
