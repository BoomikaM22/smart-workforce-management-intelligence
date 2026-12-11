import React, { useState, useEffect, useRef, useCallback } from 'react';
import { getActivities } from '../services/api';

const ActivityFeed = ({ maxItems = 20, origin = 'all' }) => {
  const [feed, setFeed]       = useState([]);
  const [loading, setLoading] = useState(true);
  const scrollRef             = useRef(null);

  const fetchFeed = useCallback(async () => {
    try {
      const params = { limit: maxItems };
      if (origin !== 'all') params.origin = origin;
      const res = await getActivities(params);
      const items = res.data?.activities || (Array.isArray(res.data) ? res.data : []);
      setFeed(items);
    } catch (err) {
      console.error('Error fetching activity feed:', err);
    } finally {
      setLoading(false);
    }
  }, [maxItems, origin]);

  useEffect(() => {
    fetchFeed();
    const interval = setInterval(fetchFeed, 30000); // 30s auto-refresh for real new telemetry
    return () => clearInterval(interval);
  }, [fetchFeed]);

  return (
    <div>
      <div className="flex-between mb-16">
        <div className="card-title" style={{ marginBottom: 0 }}>
          ⚡ Verified Work Declarations Stream
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#059669', fontWeight: 600 }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981' }} />
          Connected to MongoDB
        </div>
      </div>

      <div
        ref={scrollRef}
        style={{ maxHeight: 420, overflowY: 'auto', paddingRight: 4 }}
      >
        {loading && feed.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '30px 0', color: 'var(--text-muted)', fontSize: 12 }}>
            Loading live declarations from database...
          </div>
        ) : feed.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '30px 0', color: 'var(--text-muted)', fontSize: 12 }}>
            No recent declarations found.
          </div>
        ) : (
          feed.map((item, i) => (
            <div
              key={item.id || item._id || i}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                padding: '12px 0',
                borderBottom: '1px solid var(--border)',
                transition: 'background 0.15s'
              }}
            >
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  background: item.isHistorical ? '#eff6ff' : '#ecfdf5',
                  color: item.isHistorical ? '#2563eb' : '#059669',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12,
                  fontWeight: 700,
                  flexShrink: 0
                }}
              >
                {item.isHistorical ? '🤖' : '👤'}
              </div>

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {item.employeeName}
                  </div>
                  <span className={item.isHistorical ? 'badge-historical' : 'badge-verified'}>
                    {item.isHistorical ? 'HISTORICAL (GRYZZLY)' : 'LIVE APP'}
                  </span>
                </div>

                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                  {item.taskId} · <strong style={{ color: '#2563eb' }}>{item.durationHours} hrs</strong> logged
                </div>

                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                  Date: {item.date} · Source: {item.source}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default ActivityFeed;
