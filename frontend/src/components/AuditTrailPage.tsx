import { useState, useMemo } from 'react'
import { useStore } from '../store'
import type { Proposal } from '../store'
import { ScrollText, ChevronDown, ChevronUp, Filter, Download, Clock, CheckCircle2, XCircle, AlertTriangle, Play } from 'lucide-react'
import './AuditTrailPage.css'

type StatusFilter = 'all' | 'pending' | 'approved' | 'rejected'

export function AuditTrailPage() {
  const { proposals } = useStore()
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [severityFilter, setSeverityFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [sortField, setSortField] = useState<'date' | 'events' | 'status'>('date')
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc')
  const [expanded, setExpanded] = useState<string | null>(null)

  const filtered = useMemo(() => {
    let list = [...proposals]
    if (statusFilter !== 'all') list = list.filter(p => p.status === statusFilter)
    if (severityFilter !== 'all') {
      list = list.filter(p => p.events.some(e => e.severity === severityFilter))
    }
    if (search.trim()) {
      const q = search.toLowerCase()
      list = list.filter(p => p.query.toLowerCase().includes(q) || p.id.includes(q))
    }
    list.sort((a, b) => {
      let cmp = 0
      if (sortField === 'date')   cmp = a.created_at.localeCompare(b.created_at)
      if (sortField === 'events') cmp = a.events.length - b.events.length
      if (sortField === 'status') cmp = a.status.localeCompare(b.status)
      return sortDir === 'desc' ? -cmp : cmp
    })
    return list
  }, [proposals, statusFilter, severityFilter, search, sortField, sortDir])

  function toggleSort(field: typeof sortField) {
    if (sortField === field) setSortDir(d => d === 'desc' ? 'asc' : 'desc')
    else { setSortField(field); setSortDir('desc') }
  }

  function exportCsv() {
    const header = 'Proposal ID,Query,Status,Events,Severity,Created At,Incident ID'
    const rows = filtered.map(p => {
      const sev_order = { critical: 0, high: 1, medium: 2, low: 3 } as Record<string, number>
      const highest = p.events.length > 0
        ? p.events.reduce((a, b) => sev_order[a.severity] < sev_order[b.severity] ? a : b).severity
        : '—'
      const incId = p.incident_report?.id ?? '—'
      return [p.id, `"${p.query}"`, p.status, p.events.length, highest, p.created_at, incId].join(',')
    })
    const csv = [header, ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = `footageos-audit-${Date.now()}.csv`; a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="audit-page">
      <div className="audit-header">
        <div>
          <h1 className="audit-title"><ScrollText size={20} />Audit Trail</h1>
          <p className="audit-subtitle">Immutable record of all proposals, decisions, and incident reports.</p>
        </div>
        <button className="btn btn--secondary" onClick={exportCsv} disabled={filtered.length === 0}>
          <Download size={13} />
          Export CSV
        </button>
      </div>

      {/* Filters */}
      <div className="audit-filters">
        <div className="audit-filter-group">
          <Filter size={12} style={{ color: 'var(--text-muted)' }} />
          <input
            className="input" style={{ width: 240 }}
            placeholder="Search by query or ID…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <div className="audit-filter-group">
          <select className="input" style={{ width: 140 }} value={statusFilter} onChange={e => setStatusFilter(e.target.value as StatusFilter)}>
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
          <select className="input" style={{ width: 140 }} value={severityFilter} onChange={e => setSeverityFilter(e.target.value)}>
            <option value="all">All Severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>
        <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          {filtered.length} / {proposals.length} proposals
        </span>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="audit-empty dot-grid">
          <ScrollText size={28} style={{ color: 'var(--text-dim)' }} />
          <p style={{ marginTop: 10, color: 'var(--text-muted)', fontSize: 13 }}>
            {proposals.length === 0 ? 'No proposals yet — run a search to get started.' : 'No proposals match your filters.'}
          </p>
        </div>
      ) : (
        <div className="audit-table-wrap">
          <table className="audit-table">
            <thead>
              <tr>
                <th>Query</th>
                <th onClick={() => toggleSort('status')} className="sortable">
                  Status {sortField === 'status' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                </th>
                <th onClick={() => toggleSort('events')} className="sortable">
                  Events {sortField === 'events' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                </th>
                <th>Severity</th>
                <th onClick={() => toggleSort('date')} className="sortable">
                  Date {sortField === 'date' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                </th>
                <th>Incident</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(p => {
                const sev_order = { critical: 0, high: 1, medium: 2, low: 3 } as Record<string, number>
                const highest = p.events.length > 0
                  ? p.events.reduce((a, b) => sev_order[a.severity] < sev_order[b.severity] ? a : b).severity
                  : null
                const isExp = expanded === p.id
                return (
                  <>
                    <tr key={p.id} className={`audit-row audit-row--${p.status}`} onClick={() => setExpanded(isExp ? null : p.id)}>
                      <td className="audit-query">"{p.query.slice(0, 50)}{p.query.length > 50 ? '…' : ''}"</td>
                      <td>
                        <span className={`badge badge--${p.status === 'approved' ? 'lime' : p.status === 'rejected' ? 'red' : 'amber'}`}>
                          {p.status === 'approved' ? <CheckCircle2 size={9} /> : p.status === 'rejected' ? <XCircle size={9} /> : <Clock size={9} />}
                          {p.status}
                        </span>
                      </td>
                      <td className="mono">{p.events.length}</td>
                      <td>
                        {highest && (
                          <span className={`badge badge--${highest === 'critical' ? 'red' : highest === 'high' ? 'amber' : highest === 'medium' ? 'blue' : 'gray'}`}>
                            {highest}
                          </span>
                        )}
                      </td>
                      <td className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {new Date(p.created_at).toLocaleString()}
                      </td>
                      <td className="mono" style={{ fontSize: 10, color: 'var(--text-dim)' }}>
                        {p.incident_report?.id ?? '—'}
                      </td>
                      <td>{isExp ? <ChevronUp size={13} /> : <ChevronDown size={13} />}</td>
                    </tr>
                    {isExp && (
                      <tr key={`${p.id}-exp`} className="audit-expanded">
                        <td colSpan={7}>
                          <div className="audit-detail">
                            <div className="audit-detail-id mono">ID: {p.id}</div>
                            <p className="audit-detail-summary">{p.ai_summary}</p>
                            {p.compiled_clip_url && (
                              <a href={p.compiled_clip_url} target="_blank" rel="noreferrer" className="btn btn--ghost btn--sm">
                                <Play size={11} /> View Evidence Clip
                              </a>
                            )}
                            {p.incident_report && (
                              <div className="audit-detail-incident">
                                <AlertTriangle size={11} />
                                <span>Incident: {p.incident_report.id} — {p.incident_report.event_count} events, highest severity: {p.incident_report.highest_severity}</span>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
