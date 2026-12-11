import React, { useState, useEffect, useCallback } from 'react';
import { getMyWorkdayTimeline } from '../services/api';
import TimelineFeedView from '../components/TimelineFeedView';

function todayYMD() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shiftDateYMD(ymd, deltaDays) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

const WorkdayTimeline = () => {
  const [date, setDate] = useState(todayYMD);
  const [useRange, setUseRange] = useState(false);
  const [startDate, setStartDate] = useState(() => shiftDateYMD(todayYMD(), -6));
  const [endDate, setEndDate] = useState(todayYMD);
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchTimeline = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {
        tzOffsetMinutes: new Date().getTimezoneOffset(),
        category,
        search
      };
      if (useRange) {
        params.startDate = startDate;
        params.endDate = endDate;
      } else {
        params.date = date;
      }
      const res = await getMyWorkdayTimeline(params);
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load your workday timeline.');
    } finally {
      setLoading(false);
    }
  }, [date, useRange, startDate, endDate, category, search]);

  useEffect(() => {
    fetchTimeline();
  }, [fetchTimeline]);

  return (
    <div className="wt-shell">
      <div className="wt-toolbar">
        <div>
          <h1 className="ds-page-title">Workday Timeline</h1>
          <p className="ds-page-subtitle">A chronological view of your workday</p>
        </div>

        <div className="wt-controls">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setUseRange((r) => !r)}
            style={{ padding: '7px 12px', fontSize: 12.5 }}
          >
            {useRange ? 'Single Day' : 'Date Range'}
          </button>

          {!useRange ? (
            <>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setDate((d) => shiftDateYMD(d, -1))}
                style={{ padding: '7px 11px', fontSize: 12.5 }}
              >
                ← Prev
              </button>
              <input
                type="date"
                className="form-input"
                value={date}
                max={todayYMD()}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                style={{ width: 'auto', padding: '6px 10px', fontSize: 12.5 }}
                aria-label="Select workday date"
              />
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setDate(todayYMD())}
                style={{ padding: '7px 12px', fontSize: 12.5 }}
              >
                Today
              </button>
            </>
          ) : (
            <>
              <input
                type="date"
                className="form-input"
                value={startDate}
                max={endDate}
                onChange={(e) => e.target.value && setStartDate(e.target.value)}
                style={{ width: 'auto', padding: '6px 10px', fontSize: 12.5 }}
                aria-label="Range start date"
              />
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>to</span>
              <input
                type="date"
                className="form-input"
                value={endDate}
                min={startDate}
                max={todayYMD()}
                onChange={(e) => e.target.value && setEndDate(e.target.value)}
                style={{ width: 'auto', padding: '6px 10px', fontSize: 12.5 }}
                aria-label="Range end date"
              />
            </>
          )}
        </div>
      </div>

      <TimelineFeedView
        data={data}
        loading={loading}
        error={error}
        onRetry={fetchTimeline}
        selectedCategory={category}
        onCategoryChange={setCategory}
        searchQuery={search}
        onSearchChange={setSearch}
      />
    </div>
  );
};

export default WorkdayTimeline;
