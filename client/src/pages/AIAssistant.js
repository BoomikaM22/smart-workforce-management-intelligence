import React, { useState, useEffect } from 'react';
import { askAIAnalyst, getAICapabilities } from '../services/api';
import SectionCard from '../components/ui/SectionCard';
import StatusBadge from '../components/ui/StatusBadge';
import { ErrorState } from '../components/ui/StateFeedback';

const AIAssistant = () => {
  const [capabilities, setCapabilities] = useState(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [history, setHistory] = useState([]);

  useEffect(() => {
    getAICapabilities()
      .then(res => setCapabilities(res.data))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e, overrideQuery = null) => {
    if (e) e.preventDefault();
    const q = (overrideQuery || query).trim();
    if (!q) return;

    setLoading(true);
    setError(null);
    try {
      const res = await askAIAnalyst(q);
      setHistory(prev => [
        {
          id: Date.now(),
          query: q,
          response: res.data?.response || 'No response returned.',
          provider: res.data?.provider || 'grounded-local',
          authorizationNotice: res.data?.authorizationNotice || null,
          data: res.data?.data || null,
          timestamp: new Date().toLocaleTimeString()
        },
        ...prev
      ]);
      if (!overrideQuery) setQuery('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to process AI workforce query.');
    } finally {
      setLoading(false);
    }
  };

  const scopeLabel = capabilities?.scope
    ? capabilities.scope.scopeType === 'self'
      ? 'Personal Scope (Self Only)'
      : capabilities.scope.scopeType === 'department'
        ? `Department Scope (${capabilities.scope.department})`
        : 'Organization-Wide Admin Scope'
    : 'Authorized RBAC Scope';

  return (
    <div>
      <div className="ds-page-header">
        <div>
          <h1 className="ds-page-title">AI Workforce Analytics Assistant</h1>
          <p className="ds-page-subtitle">
            Natural-language workforce intelligence strictly grounded in authorized MongoDB aggregations
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <StatusBadge variant="info">{scopeLabel}</StatusBadge>
          <StatusBadge variant={capabilities?.externalConfigured ? 'success' : 'purple'}>
            Provider: {capabilities?.provider || 'grounded-local'}
          </StatusBadge>
        </div>
      </div>

      <SectionCard
        title="Ask a Workforce Question"
        subtitle="Queries are validated against prompt injection and isolated to your RBAC role and department"
        style={{ marginBottom: 20 }}
      >
        <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <label htmlFor="ai-query-input" className="sr-only" style={{ position: 'absolute', left: -9999 }}>
            Workforce analytics question
          </label>
          <input
            id="ai-query-input"
            type="text"
            className="form-input ds-input"
            placeholder="e.g., Summarize task completion, attendance trends, and top productivity..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={1000}
            style={{ flex: 1, minWidth: 260 }}
            disabled={loading}
          />
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="ds-btn"
            style={{
              padding: '10px 20px',
              borderRadius: 8,
              border: 'none',
              background: '#2563eb',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: 13,
              cursor: loading ? 'wait' : 'pointer',
              opacity: loading || !query.trim() ? 0.6 : 1
            }}
          >
            {loading ? 'Analyzing...' : 'Analyze →'}
          </button>
        </form>

        {capabilities?.supportedQueries && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            {capabilities.supportedQueries.map((sq, idx) => (
              <button
                key={idx}
                type="button"
                disabled={loading}
                onClick={() => handleSubmit(null, sq)}
                style={{
                  fontSize: 11,
                  padding: '5px 10px',
                  borderRadius: 9999,
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  color: '#334155',
                  cursor: 'pointer'
                }}
              >
                {sq}
              </button>
            ))}
          </div>
        )}
      </SectionCard>

      {error && (
        <div style={{ marginBottom: 16 }}>
          <ErrorState message={error} />
        </div>
      )}

      {history.map((item) => (
        <SectionCard
          key={item.id}
          title={`Q: ${item.query}`}
          subtitle={`Answered at ${item.timestamp} via ${item.provider}`}
          style={{ marginBottom: 16 }}
        >
          {item.authorizationNotice && (
            <div style={{
              marginBottom: 10,
              padding: '8px 12px',
              borderRadius: 8,
              background: '#fffbeb',
              border: '1px solid #fde68a',
              color: '#92400e',
              fontSize: 12,
              fontWeight: 600
            }}>
              🛡️ {item.authorizationNotice}
            </div>
          )}
          <pre style={{
            whiteSpace: 'pre-wrap',
            fontFamily: 'inherit',
            fontSize: 13,
            lineHeight: 1.6,
            margin: 0,
            color: 'var(--text-primary, #0f172a)'
          }}>
            {item.response}
          </pre>
        </SectionCard>
      ))}
    </div>
  );
};

export default AIAssistant;
