import React, { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import { askAIAnalyst, getAICapabilities } from '../services/api';
import SectionCard from '../components/ui/SectionCard';
import { ErrorState } from '../components/ui/StateFeedback';
import {
  IconSparkles,
  IconSend,
  IconDownload,
  IconFileText,
  IconBarChart,
  IconShieldCheck,
  IconCheck
} from '../components/AttendanceIcons';

function renderFormattedLine(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={idx} style={{ color: 'var(--text-primary)' }}>{part.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function FormattedAIResponse({ text }) {
  const lines = String(text || '').split('\n').filter((l) => l.trim().length > 0);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13.5, lineHeight: 1.6, color: 'var(--text-secondary)' }}>
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
          return (
            <div key={idx} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', paddingLeft: 4 }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#6366f1', marginTop: 8, flexShrink: 0 }} />
              <div>{renderFormattedLine(trimmed.slice(2))}</div>
            </div>
          );
        }
        return <div key={idx}>{renderFormattedLine(trimmed)}</div>;
      })}
    </div>
  );
}

function downloadBlob(blob, filename) {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}

function exportPngFromSvgDataUri(svgDataUri, filename) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 2160;
        canvas.height = 1120;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          if (!blob) return reject(new Error('PNG generation failed.'));
          downloadBlob(blob, filename);
          resolve();
        }, 'image/png');
      } catch (e) {
        reject(e);
      }
    };
    img.onerror = () => reject(new Error('Failed to decode SVG report image.'));
    img.src = svgDataUri;
  });
}

const AIAssistant = () => {
  const [capabilities, setCapabilities] = useState(null);
  const [query, setQuery] = useState('');
  const [outputFormat, setOutputFormat] = useState('auto'); // 'auto' | 'image' | 'text' | 'table'
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [history, setHistory] = useState([]);
  const [activeViews, setActiveViews] = useState({});
  const [copiedId, setCopiedId] = useState(null);

  useEffect(() => {
    getAICapabilities()
      .then(res => setCapabilities(res.data))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e, overrideQuery = null, overrideFormat = null) => {
    if (e) e.preventDefault();
    const q = (overrideQuery || query).trim();
    if (!q) return;

    const chosenFormat = overrideFormat || outputFormat;
    setLoading(true);
    setError(null);
    try {
      const res = await askAIAnalyst(q, undefined, { outputFormat: chosenFormat });
      const id = Date.now();
      const card = res.data?.reportCard || null;
      const defaultView = chosenFormat !== 'auto'
        ? chosenFormat
        : (card?.recommendedView === 'image' ? 'image' : 'smart');

      setHistory(prev => [
        {
          id,
          query: q,
          response: res.data?.response || 'No response returned.',
          provider: res.data?.provider || 'grounded-local',
          authorizationNotice: res.data?.authorizationNotice || null,
          data: res.data?.data || null,
          reportCard: card,
          timestamp: new Date().toLocaleTimeString()
        },
        ...prev
      ]);
      setActiveViews(prev => ({ ...prev, [id]: defaultView }));
      if (!overrideQuery) setQuery('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to process AI workforce query.');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadPng = async (item) => {
    if (!item.reportCard?.imageDataUri) return;
    try {
      await exportPngFromSvgDataUri(item.reportCard.imageDataUri, `swmi-ai-report-${item.id}.png`);
      toast.success('Report image (PNG) downloaded.');
    } catch {
      toast.error('Unable to export PNG image.');
    }
  };

  const handleDownloadSvg = (item) => {
    if (!item.reportCard?.imageDataUri) return;
    const base64 = item.reportCard.imageDataUri.replace(/^data:image\/svg\+xml;base64,/, '');
    const svgText = atob(base64);
    downloadBlob(new Blob([svgText], { type: 'image/svg+xml' }), `swmi-ai-report-${item.id}.svg`);
    toast.success('Report SVG downloaded.');
  };

  const handleDownloadCsv = (item) => {
    const table = item.reportCard?.table;
    if (!table || !table.columns?.length) {
      const lines = ['Metric,Value', ...(item.reportCard?.kpis || []).map(k => `"${k.label}","${k.value}"`)];
      downloadBlob(new Blob([lines.join('\n')], { type: 'text/csv' }), `swmi-ai-report-${item.id}.csv`);
      toast.success('KPI summary CSV exported.');
      return;
    }
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csvRows = [
      table.columns.map(esc).join(','),
      ...(table.rows || []).map(r => r.map(esc).join(','))
    ];
    downloadBlob(new Blob([csvRows.join('\n')], { type: 'text/csv' }), `swmi-ai-report-${item.id}.csv`);
    toast.success('Report CSV exported.');
  };

  const handleDownloadMarkdown = (item) => {
    const md = [
      `# ${item.reportCard?.title || 'SWMI AI Workforce Report'}`,
      `> Query: ${item.query}`,
      `> Generated: ${item.timestamp} (${item.provider})`,
      '',
      item.response,
      '',
      ...(item.reportCard?.kpis || []).map(k => `- **${k.label}:** ${k.value} (${k.sub})`)
    ].join('\n');
    downloadBlob(new Blob([md], { type: 'text/markdown' }), `swmi-ai-report-${item.id}.md`);
    toast.success('Markdown report downloaded.');
  };

  const handleCopyText = async (item) => {
    try {
      await navigator.clipboard.writeText(item.response);
      setCopiedId(item.id);
      toast.success('Copied response text.');
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      toast.error('Clipboard permission unavailable.');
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
    <div style={{ maxWidth: 1240, margin: '0 auto' }}>
      <div className="dash-hero-banner" style={{ marginBottom: 20 }}>
        <div className="dash-hero-content">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 className="dash-hero-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                <IconSparkles size={22} color="#a5b4fc" />
                <span>Advanced AI Workforce Assistant</span>
              </h1>
              <span className="dash-pill-glass">{scopeLabel}</span>
              <span className="dash-pill-glass" style={{ color: '#86efac', borderColor: 'rgba(134, 239, 172, 0.35)' }}>
                {capabilities?.externalConfigured ? `LLM: ${capabilities.provider}` : 'Grounded Multi-Modal Engine'}
              </span>
            </div>
            <p className="dash-hero-subtitle">
              Ask any question about jobs, tasks, completion timing, productivity, attendance, leaves, permissions, projects, or documents — receive structured text, live charts, downloadable PNG/SVG report images, and CSV/Markdown exports.
            </p>
          </div>
        </div>
      </div>

      <SectionCard
        title="Ask Anything About Your Workforce, Jobs, or Dashboard"
        subtitle="Select your preferred output format or ask naturally (e.g. 'send as image', 'full report', 'task completion timing')"
        style={{ marginBottom: 20 }}
      >
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <label htmlFor="ai-query-input" className="sr-only" style={{ position: 'absolute', left: -9999 }}>
              Workforce analytics question
            </label>
            <input
              id="ai-query-input"
              type="text"
              className="form-input ds-input"
              placeholder="Ask anything: 'Generate a dashboard report image', 'Show task completion timing & overdue jobs', 'Leave & permission summary'..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              maxLength={1000}
              style={{ flex: 1, minWidth: 260 }}
              disabled={loading}
            />
            <button
              type="submit"
              disabled={loading || !query.trim()}
              className="btn-primary"
              style={{ padding: '10px 20px', opacity: loading || !query.trim() ? 0.6 : 1 }}
            >
              <IconSend size={15} />
              <span>{loading ? 'Generating...' : 'Generate Answer'}</span>
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Output Mode:
              </span>
              {[
                { id: 'auto', label: 'Smart (All Formats)' },
                { id: 'image', label: 'Visual Image (PNG/SVG)' },
                { id: 'text', label: 'Text Summary' },
                { id: 'table', label: 'Data Table + CSV' }
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setOutputFormat(m.id)}
                  className="btn-secondary"
                  style={{
                    padding: '5px 11px',
                    fontSize: 12,
                    borderColor: outputFormat === m.id ? '#5267d9' : 'var(--border)',
                    background: outputFormat === m.id ? 'var(--blue-50)' : 'var(--bg-surface)',
                    color: outputFormat === m.id ? '#4f46e5' : 'var(--text-secondary)',
                    fontWeight: outputFormat === m.id ? 700 : 500
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </form>

        {capabilities?.supportedQueries && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
            {capabilities.supportedQueries.map((sq, idx) => (
              <button
                key={idx}
                type="button"
                disabled={loading}
                onClick={() => handleSubmit(null, sq)}
                className="btn-secondary"
                style={{ fontSize: 11.5, padding: '5px 11px', borderRadius: 9999 }}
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

      {history.map((item) => {
        const card = item.reportCard;
        const view = activeViews[item.id] || 'smart';
        const showChart = view === 'smart' || view === 'chart';
        const showImage = view === 'image' || view === 'smart';
        const showTable = view === 'smart' || view === 'table';

        return (
          <SectionCard
            key={item.id}
            title={card?.title || `Q: ${item.query}`}
            subtitle={`Prompt: "${item.query}" · Answered at ${item.timestamp} via ${item.provider}`}
            action={
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" className="btn-secondary" style={{ fontSize: 11.5, padding: '5px 10px' }} onClick={() => handleCopyText(item)}>
                  {copiedId === item.id ? <IconCheck size={13} color="#10b981" /> : <IconFileText size={13} />}
                  <span>{copiedId === item.id ? 'Copied' : 'Copy Text'}</span>
                </button>
                {card?.imageDataUri && (
                  <>
                    <button type="button" className="btn-primary" style={{ fontSize: 11.5, padding: '5px 10px' }} onClick={() => handleDownloadPng(item)}>
                      <IconDownload size={13} />
                      <span>Download PNG</span>
                    </button>
                    <button type="button" className="btn-secondary" style={{ fontSize: 11.5, padding: '5px 10px' }} onClick={() => handleDownloadSvg(item)}>
                      <IconDownload size={13} />
                      <span>SVG</span>
                    </button>
                  </>
                )}
                <button type="button" className="btn-secondary" style={{ fontSize: 11.5, padding: '5px 10px' }} onClick={() => handleDownloadCsv(item)}>
                  <IconBarChart size={13} />
                  <span>CSV</span>
                </button>
                <button type="button" className="btn-secondary" style={{ fontSize: 11.5, padding: '5px 10px' }} onClick={() => handleDownloadMarkdown(item)}>
                  <IconFileText size={13} />
                  <span>MD</span>
                </button>
              </div>
            }
            style={{ marginBottom: 20 }}
          >
            {item.authorizationNotice && (
              <div style={{
                marginBottom: 12,
                padding: '9px 12px',
                borderRadius: 8,
                background: 'var(--yellow-bg)',
                border: '1px solid var(--yellow-border)',
                color: '#92400e',
                fontSize: 12,
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: 8
              }}>
                <IconShieldCheck size={15} color="#d97706" />
                <span>{item.authorizationNotice}</span>
              </div>
            )}

            {/* Format View Switcher inside response */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
              {[
                { id: 'smart', label: 'All (Text + Chart + Image + Table)' },
                { id: 'image', label: 'Report Image View' },
                { id: 'chart', label: 'Interactive Chart' },
                { id: 'table', label: 'Data Table' },
                { id: 'text', label: 'Text Only' }
              ].map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveViews(prev => ({ ...prev, [item.id]: tab.id }))}
                  className="btn-secondary"
                  style={{
                    padding: '4px 10px',
                    fontSize: 11.5,
                    borderColor: view === tab.id ? '#5267d9' : 'var(--border)',
                    background: view === tab.id ? 'var(--blue-50)' : 'transparent',
                    color: view === tab.id ? '#4f46e5' : 'var(--text-muted)',
                    fontWeight: view === tab.id ? 700 : 500
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Text Answer */}
            <div style={{
              padding: 14,
              borderRadius: 10,
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              marginBottom: 16
            }}>
              <FormattedAIResponse text={item.response} />
            </div>

            {/* KPI Summary Strip */}
            {view !== 'text' && card?.kpis?.length > 0 && (
              <div className="ds-grid-4" style={{ marginBottom: 16 }}>
                {card.kpis.map((k, kIdx) => (
                  <div
                    key={kIdx}
                    className="ds-card"
                    style={{ padding: '12px 14px', borderTop: `3px solid ${k.color || '#6366f1'}` }}
                  >
                    <div className="ds-stat-label">{k.label}</div>
                    <div className="ds-stat-value" style={{ fontSize: 22, color: k.color || 'var(--text-primary)' }}>{k.value}</div>
                    <div className="ds-stat-sub" style={{ fontSize: 11.5 }}>{k.sub}</div>
                  </div>
                ))}
              </div>
            )}

            {/* Generated Visual Report Image */}
            {showImage && card?.imageDataUri && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Generated Report Image (Exportable as PNG / SVG)
                </div>
                <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border)', background: '#0b1120' }}>
                  <img
                    src={card.imageDataUri}
                    alt={card.title || 'Workforce Report Image'}
                    style={{ width: '100%', height: 'auto', display: 'block' }}
                  />
                </div>
              </div>
            )}

            {/* Interactive Recharts Visualization */}
            {showChart && card?.chart?.data?.length > 0 && (
              <div style={{
                padding: 16,
                borderRadius: 12,
                border: '1px solid var(--border)',
                background: 'var(--bg-surface)',
                marginBottom: 16
              }}>
                <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10, color: 'var(--text-primary)' }}>
                  {card.chart.title}
                </div>
                <div style={{ width: '100%', height: 250 }}>
                  <ResponsiveContainer>
                    {card.chart.type === 'area' ? (
                      <AreaChart data={card.chart.data}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey={card.chart.xKey} tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip contentStyle={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border)', borderRadius: 10, color: 'var(--text-primary)' }} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        {card.chart.series.map(s => (
                          <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color} fill={s.color} fillOpacity={0.22} strokeWidth={2.5} />
                        ))}
                      </AreaChart>
                    ) : (
                      <BarChart data={card.chart.data}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey={card.chart.xKey} tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip contentStyle={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border)', borderRadius: 10, color: 'var(--text-primary)' }} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        {card.chart.series.map(s => (
                          <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[6, 6, 0, 0]} />
                        ))}
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Structured Data Table */}
            {showTable && card?.table?.rows?.length > 0 && (
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8, color: 'var(--text-primary)' }}>
                  {card.table.title}
                </div>
                <div className="ds-table-wrap">
                  <table className="ds-table">
                    <thead>
                      <tr>
                        {card.table.columns.map((col, cIdx) => (
                          <th key={cIdx}>{col}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {card.table.rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {row.map((cell, cellIdx) => (
                            <td key={cellIdx}>{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </SectionCard>
        );
      })}
    </div>
  );
};

export default AIAssistant;
