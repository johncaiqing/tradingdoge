import { useState, useEffect } from 'react';
import { fetchTrendTransitions, TrendTransition } from '../api';
import './TransitionsPage.css';

const INTERVALS: { id: string; label: string }[] = [
  { id: '4h', label: '4H' },
  { id: '1day', label: '1D' },
  { id: '1week', label: '1W' }
];

const fmtDate = (datetime: string, interval: string) => {
  const date = datetime.slice(0, 10);
  if (interval === '4h') {
    return `${date} ${datetime.slice(11, 16)}`;
  }
  return date;
};

export default function TransitionsPage() {
  const [transitions, setTransitions] = useState<TrendTransition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetchTrendTransitions()
      .then(r => setTransitions(r.transitions))
      .catch(e => {
        console.error('Failed to load transitions:', e);
        setError('Failed to load transitions');
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="loading">Loading...</div>;
  if (error) return <div className="empty">{error}</div>;

  return (
    <div className="transitions-page">
      <h1 className="page-title">Trend Transitions</h1>

      {INTERVALS.map(iv => {
        const items = transitions
          .filter(t => t.interval === iv.id)
          .sort((a, b) => b.datetime.localeCompare(a.datetime));
        if (items.length === 0) return null;
        return (
          <section key={iv.id} className="interval-section">
            <h2 className="interval-heading">{iv.label}</h2>
            <table className="transition-table">
              <thead>
                <tr>
                  <th>Symbol</th>
                  <th>Direction</th>
                  <th>Date</th>
                  <th>Price</th>
                </tr>
              </thead>
              <tbody>
                {items.map((t, idx) => (
                  <tr key={`${t.symbol}-${t.datetime}-${idx}`}>
                    <td className="tt-symbol">{t.symbol}</td>
                    <td>
                      <span className={`tt-dir ${t.direction === 'GREEN_TO_RED' ? 'to-red' : 'to-green'}`}>
                        {t.direction === 'GREEN_TO_RED' ? 'Green → Red' : 'Red → Green'}
                      </span>
                    </td>
                    <td className="tt-date">{fmtDate(t.datetime, t.interval)}</td>
                    <td className="tt-price">{t.price.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
  );
}
