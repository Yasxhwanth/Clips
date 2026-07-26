import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { apiGetAnalytics } from '../api'
import type { AnalyticsSummary } from '../store'
import {
  BarChart2, TrendingUp, ShieldCheck, AlertTriangle,
  Video, Tag, RefreshCw, CheckCircle2, XCircle, Clock
} from 'lucide-react'
import './AnalyticsPage.css'

export function AnalyticsPage() {
  const { analytics, setAnalytics } = useStore()
  const [loading, setLoading] = useState(!analytics)

  async function load() {
    setLoading(true)
    try {
      const data = await apiGetAnalytics()
      setAnalytics(data)
    } catch (_) {}
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])

  if (loading) {
    return (
      <div className="analytics-loading dot-grid">
        <RefreshCw size={28} className="spin" style={{ color: 'var(--yellow)' }} />
        <p style={{ marginTop: 12, color: 'var(--text-muted)', fontSize: 13 }}>Loading analytics…</p>
      </div>
    )
  }

  if (!analytics) {
    return (
      <div className="analytics-loading dot-grid">
        <BarChart2 size={28} style={{ color: 'var(--text-dim)' }} />
        <p style={{ marginTop: 12, color: 'var(--text-muted)', fontSize: 13 }}>No data yet — run a search first.</p>
      </div>
    )
  }

  const a = analytics
  const maxTimeline = Math.max(...a.timeline.map(d => d.count), 1)
  const maxSev = Math.max(...Object.values(a.severity_breakdown), 1)

  return (
    <div className="analytics-page">
      <div className="analytics-header">
        <h1 className="analytics-title">
          <BarChart2 size={20} />
          Compliance Analytics
        </h1>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <p className="analytics-subtitle">Real-time aggregation across all footage queries and proposals.</p>
          <button className="btn btn--secondary btn--sm" onClick={load} disabled={loading}>
            <RefreshCw size={12} className={loading ? 'spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="kpi-row">
        <KpiCard label="Total Proposals" value={a.total_proposals} icon={<ShieldCheck size={18} />} color="yellow" />
        <KpiCard label="Total Events" value={a.total_events} icon={<AlertTriangle size={18} />} color="amber" />
        <KpiCard label="Approval Rate" value={`${a.approval_rate}%`} icon={<CheckCircle2 size={18} />} color="lime" />
        <KpiCard label="Avg Confidence" value={`${Math.round(a.avg_confidence * 100)}%`} icon={<TrendingUp size={18} />} color="cyan" />
      </div>

      <div className="analytics-grid">
        {/* Events Timeline */}
        <div className="analytics-card analytics-card--wide">
          <div className="analytics-card-title">
            <TrendingUp size={13} />
            Events Over Time — Last 30 Days
          </div>
          <div className="timeline-chart">
            {a.timeline.map((d, i) => (
              <div key={i} className="timeline-bar-wrap" title={`${d.date}: ${d.count} events`}>
                <div
                  className="timeline-bar"
                  style={{ height: `${Math.max(2, (d.count / maxTimeline) * 100)}%` }}
                />
                {i % 5 === 0 && (
                  <span className="timeline-label">{d.date.slice(5)}</span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Severity Breakdown */}
        <div className="analytics-card">
          <div className="analytics-card-title">
            <AlertTriangle size={13} />
            Severity Distribution
          </div>
          <div className="severity-bars">
            {(['critical', 'high', 'medium', 'low'] as const).map(sev => {
              const count = a.severity_breakdown[sev] ?? 0
              const pct = maxSev > 0 ? (count / maxSev) * 100 : 0
              const color = sev === 'critical' ? 'var(--red)' : sev === 'high' ? 'var(--amber)' : sev === 'medium' ? 'var(--cyan)' : 'var(--text-muted)'
              return (
                <div key={sev} className="sev-bar-row">
                  <span className="sev-bar-label">{sev.toUpperCase()}</span>
                  <div className="sev-bar-track">
                    <div className="sev-bar-fill" style={{ width: `${pct}%`, background: color }} />
                  </div>
                  <span className="sev-bar-count">{count}</span>
                </div>
              )
            })}
          </div>
        </div>

        {/* Proposal Status */}
        <div className="analytics-card">
          <div className="analytics-card-title">
            <ShieldCheck size={13} />
            Proposal Status
          </div>
          <div className="status-pills">
            <StatusPill label="Pending" count={a.status_breakdown.pending} color="amber" icon={<Clock size={14} />} />
            <StatusPill label="Approved" count={a.status_breakdown.approved} color="lime" icon={<CheckCircle2 size={14} />} />
            <StatusPill label="Rejected" count={a.status_breakdown.rejected} color="red" icon={<XCircle size={14} />} />
          </div>
        </div>

        {/* Top Tags */}
        <div className="analytics-card">
          <div className="analytics-card-title">
            <Tag size={13} />
            Top Violation Tags
          </div>
          <div className="top-list">
            {a.top_tags.length === 0
              ? <p className="empty-hint">No tags yet</p>
              : a.top_tags.slice(0, 8).map((t, i) => (
                <div key={t.tag} className="top-list-row">
                  <span className="top-rank mono">#{i + 1}</span>
                  <span className="top-label">{t.tag}</span>
                  <span className="badge badge--gray">{t.count}</span>
                </div>
              ))}
          </div>
        </div>

        {/* Top Videos */}
        <div className="analytics-card">
          <div className="analytics-card-title">
            <Video size={13} />
            Most Flagged Videos
          </div>
          <div className="top-list">
            {a.top_videos.length === 0
              ? <p className="empty-hint">No data yet</p>
              : a.top_videos.map((v, i) => (
                <div key={v.video_id} className="top-list-row">
                  <span className="top-rank mono">#{i + 1}</span>
                  <span className="top-label" title={v.name}>{v.name.slice(0, 28)}{v.name.length > 28 ? '…' : ''}</span>
                  <span className="badge badge--amber">{v.count} events</span>
                </div>
              ))}
          </div>
        </div>

        {/* Recent Activity */}
        <div className="analytics-card analytics-card--wide">
          <div className="analytics-card-title">
            <ShieldCheck size={13} />
            Recent Proposals
          </div>
          <div className="recent-list">
            {a.recent_proposals.length === 0
              ? <p className="empty-hint">No proposals yet</p>
              : a.recent_proposals.map(p => (
                <div key={p.id} className="recent-row">
                  <div className={`status-dot status-dot--${p.status === 'approved' ? 'green' : p.status === 'rejected' ? 'red' : 'amber'}`} />
                  <span className="recent-query">"{p.query}"</span>
                  <span className="badge badge--gray">{p.events} events</span>
                  <span className={`badge badge--${p.status === 'approved' ? 'lime' : p.status === 'rejected' ? 'red' : 'amber'}`}>{p.status}</span>
                  <span className="mono recent-date">{new Date(p.created_at).toLocaleDateString()}</span>
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function KpiCard({ label, value, icon, color }: { label: string; value: string | number; icon: React.ReactNode; color: string }) {
  return (
    <div className={`kpi-card kpi-card--${color}`}>
      <div className="kpi-icon">{icon}</div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-label">{label}</div>
    </div>
  )
}

function StatusPill({ label, count, color, icon }: { label: string; count: number; color: string; icon: React.ReactNode }) {
  return (
    <div className={`status-pill status-pill--${color}`}>
      {icon}
      <span className="status-pill-count">{count}</span>
      <span className="status-pill-label">{label}</span>
    </div>
  )
}
