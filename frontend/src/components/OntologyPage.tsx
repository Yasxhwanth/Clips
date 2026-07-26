import { useStore } from '../store'
import { Database, AlertTriangle, CheckCircle2, Clock, Video } from 'lucide-react'
import './OntologyPage.css'

export function OntologyPage() {
  const { events, proposals } = useStore()

  const allEvents = [
    ...proposals.flatMap((proposal) => proposal.events.map((event) => ({ ...event, proposalStatus: proposal.status }))),
    ...events.map((event) => ({ ...event, proposalStatus: 'pending' as const })),
  ]

  // Deduplicate by id
  const seen = new Set<string>()
  const unique = allEvents.filter((e) => {
    if (seen.has(e.id)) return false
    seen.add(e.id)
    return true
  })

  return (
    <div className="ontology-page">
      <div className="ontology-header">
        <h1 className="ontology-title">
          <Database size={18} />
          Ontology — FootageEvent Objects
        </h1>
        <p className="ontology-subtitle">
          Every video search result is materialized as a typed <code className="mono">FootageEvent</code> object in the ontology graph. Agents reason over these objects.
        </p>
      </div>

      {/* Schema card */}
      <div className="schema-card">
        <p className="schema-label">Object Schema</p>
        <pre className="schema-code mono">{`interface FootageEvent {
  id: string                              // Ontology node ID
  timestamp_start: number                 // seconds from video start
  timestamp_end: number
  scene_description: string              // AI-generated description
  transcript_snippet: string             // spoken-word context
  confidence: number                     // 0.0 – 1.0
  severity: 'low' | 'medium' | 'high' | 'critical'
  source_video_id: string                // VideoDB video ID
  clip_url: string | null                // compiled clip stream URL
  tags: string[]                         // semantic labels
  status: 'open' | 'approved' | 'rejected'
}`}</pre>
      </div>

      {/* Events table */}
      {unique.length > 0 ? (
        <div className="ontology-table-wrap">
          <table className="ontology-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Description</th>
                <th>Severity</th>
                <th>Confidence</th>
                <th>Source Video</th>
                <th>Timestamp</th>
                <th>Workflow state</th>
                <th>Clip</th>
              </tr>
            </thead>
            <tbody>
              {unique.map((e) => (
                <tr key={e.id}>
                  <td className="mono" style={{ color: 'var(--text-dim)', fontSize: 11 }}>{e.id.slice(0, 8)}…</td>
                  <td style={{ maxWidth: 240 }}>
                    <p style={{ fontSize: 12.5, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {e.scene_description}
                    </p>
                  </td>
                  <td>
                    <span className={`badge badge--${e.severity === 'critical' ? 'red' : e.severity === 'high' ? 'amber' : e.severity === 'medium' ? 'blue' : 'gray'}`}>
                      {e.severity === 'critical' || e.severity === 'high' ? <AlertTriangle size={9} /> : null}
                      {e.severity}
                    </span>
                  </td>
                  <td className="mono" style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
                    {Math.round(e.confidence * 100)}%
                  </td>
                  <td style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {e.source_video_name}
                  </td>
                  <td className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    <Clock size={10} style={{ display: 'inline', marginRight: 4 }} />
                    {fmt(e.timestamp_start)}–{fmt(e.timestamp_end)}
                  </td>
                  <td>
                    <span className={`badge badge--${e.proposalStatus === 'approved' ? 'green' : e.proposalStatus === 'rejected' ? 'red' : 'amber'}`}>
                      {e.proposalStatus}
                    </span>
                  </td>
                  <td>
                    {e.clip_url ? (
                      <a href={e.clip_url} target="_blank" rel="noreferrer" className="btn btn--ghost btn--sm">
                        <Video size={11} />
                        View
                      </a>
                    ) : <span style={{ color: 'var(--text-dim)', fontSize: 12 }}>—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="ontology-empty dot-grid">
          <div className="ontology-empty-inner">
            <Database size={28} style={{ color: 'var(--text-dim)', marginBottom: 12 }} />
            <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>No objects in ontology yet</p>
            <p style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Run a footage query to populate FootageEvent objects.</p>
          </div>
        </div>
      )}
    </div>
  )
}

function fmt(s: number) {
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}
