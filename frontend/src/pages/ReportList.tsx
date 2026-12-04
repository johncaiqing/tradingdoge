import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { fetchReports, refreshAll, ReportSummary } from '../api';
import './ReportList.css';

export default function ReportList() {
  const [reports, setReports] = useState<ReportSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState<string | null>(null);

  useEffect(() => {
    load();
  }, []);

  const load = async () => {
    setLoading(true);
    try {
      const result = await fetchReports();
      setReports(result.reports);
    } catch (error) {
      console.error('Failed to load reports:', error);
    } finally {
      setLoading(false);
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    setRefreshMsg('抓取实时数据并生成 report / trend 中，可能需要几分钟…');
    try {
      const result = await refreshAll();
      setRefreshMsg(`已生成 Report #${result.id}`);
      await load();
    } catch (error) {
      console.error('Failed to refresh:', error);
      setRefreshMsg('刷新失败，请稍后重试');
    } finally {
      setRefreshing(false);
    }
  };

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleString();
  };

  return (
    <div className="report-list-page">
      <h1 className="page-title">Trading Reports</h1>

      <div className="report-actions">
        <button className="refresh-btn" onClick={refresh} disabled={refreshing}>
          {refreshing ? '刷新中…' : '抓取数据 + 生成报告'}
        </button>
        {refreshMsg && <div className="refresh-msg">{refreshMsg}</div>}
      </div>

      {loading ? (
        <div className="loading">Loading...</div>
      ) : reports.length === 0 ? (
        <div className="empty">No reports yet</div>
      ) : (
        <div className="report-grid">
          {reports.slice(0, 1).map(r => (
            <Link key={r.id} to={`/reports/${r.id}`} className="report-card">
              <div className="report-id">Report #{r.id}</div>
              <div className="report-date">{formatDate(r.created_at)}</div>
              <div className="report-count">{r.count} symbols</div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
