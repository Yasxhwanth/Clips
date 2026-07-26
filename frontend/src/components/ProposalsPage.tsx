import { useState, useEffect } from 'react'
import { useStore } from '../store'
import type { Proposal } from '../store'
import { apiApprove, apiReject, apiListComments, apiAddComment, getReportUrl } from '../api'
import { EventCard } from './EventCard'
import { HlsPlayer } from './HlsPlayer'
import {
  CheckCircle2, XCircle, Cpu, ChevronDown, ChevronUp,
  Play, ShieldCheck, AlertTriangle, FileText, Download,
  MessageSquare, Send, Loader2, ThumbsUp, ThumbsDown
} from 'lucide-react'
import './ProposalsPage.css'


export function ProposalsPage() {
  const { proposals, updateProposal, setActiveTab } = useStore()

  if (proposals.length === 0) {
    return (
      <div className="proposals-empty dot-grid">
        <div className="proposals-empty-inner">
          <div className="proposals-empty-icon"><ShieldCheck size={28} /></div>
          <p className="proposals-empty-title">No pending proposals</p>
          <p className="proposals-empty-sub">Run a footage query to generate agent proposals for review.</p>
          <button className="btn btn--primary" style={{ marginTop: 16 }} onClick={() => setActiveTab('search')}>
            Go to Search
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="proposals-page">
      <div className="proposals-header">
        <h1 className="proposals-title">
          <ShieldCheck size={18} />
          HITL Proposal Queue
        </h1>
        <p className="proposals-subtitle">
          Review AI-generated action proposals. Each proposal requires your approval before any action is executed.
        </p>
      </div>
      <div className="proposals-list">
        {proposals.map((p) => (
          <ProposalCard key={p.id} proposal={p} onUpdate={(patch) => updateProposal(p.id, patch)} />
        ))}
      </div>
    </div>
  )
}

function ProposalCard({ proposal, onUpdate }: { proposal: Proposal; onUpdate: (p: Partial<Proposal>) => void }) {
  const { comments, setComments, addComment } = useStore()
  const [expanded, setExpanded]     = useState(proposal.status === 'pending')
  const [loading, setLoading]       = useState(false)
  const [commentText, setCommentText] = useState('')
  const [sendingComment, setSendingComment] = useState(false)
  const [commentsLoaded, setCommentsLoaded] = useState(false)

  const proposalComments = comments[proposal.id] ?? []

  useEffect(() => {
    if (expanded && !commentsLoaded) {
      setCommentsLoaded(true)
      apiListComments(proposal.id)
        .then(r => setComments(proposal.id, r.comments ?? []))
        .catch(() => {})
    }
  }, [expanded, commentsLoaded, proposal.id, setComments])

  async function approve() {
    setLoading(true)
    try {
      const response = await apiApprove(proposal.id)
      onUpdate({ status: 'approved', incident_report: response.incident_report })
    } catch (_) {}
    finally { setLoading(false) }
  }

  async function reject() {
    setLoading(true)
    try {
      await apiReject(proposal.id)
      onUpdate({ status: 'rejected' })
    } catch (_) {}
    finally { setLoading(false) }
  }

  async function submitComment() {
    if (!commentText.trim()) return
    setSendingComment(true)
    try {
      const comment = await apiAddComment(proposal.id, commentText)
      addComment(comment)
      setCommentText('')
    } catch (_) {}
    finally { setSendingComment(false) }
  }

  const statusColor = proposal.status === 'approved' ? 'green' : proposal.status === 'rejected' ? 'red' : 'amber'
  const statusLabel = proposal.status === 'approved' ? 'Approved' : proposal.status === 'rejected' ? 'Rejected' : 'Awaiting Review'

  return (
    <div className={`proposal-card proposal-card--${statusColor}`}>
      {/* Header */}
      <div className="proposal-header" onClick={() => setExpanded((e) => !e)}>
        <div className="proposal-header-left">
          <div className={`status-dot status-dot--${statusColor} ${proposal.status === 'pending' ? 'status-dot--pulse' : ''}`} />
          <div>
            <p className="proposal-query">"{proposal.query}"</p>
            <p className="proposal-meta mono">
              {proposal.events.length} events · {proposal.consensus_result === 'agreed' ? '✓ consensus' : '⚠ locked'} ·
              {new Date(proposal.created_at).toLocaleTimeString()}
            </p>
          </div>
        </div>
        <div className="proposal-header-right">
          <span className={`badge badge--${statusColor}`}>{statusLabel}</span>
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </div>
      </div>

      {expanded && (
        <div className="proposal-body">
          {/* AI Summary */}
          <div className="proposal-summary">
            <div className="proposal-summary-header">
              <FileText size={12} /><span>AI Analysis Summary</span>
            </div>
            <p className="proposal-summary-text">{proposal.ai_summary}</p>
          </div>

          {/* Evidence clip */}
          {proposal.compiled_clip_url && (
            <div className="proposal-clip">
              <div className="proposal-clip-header">
                <Play size={12} /><span>Evidence Clip Reel</span>
                <span className="badge badge--blue">VideoDB Timeline</span>
              </div>
              <div className="proposal-video-wrap">
                <HlsPlayer src={proposal.compiled_clip_url} className="proposal-video" placeholderText="Evidence Stream Initializing" />
              </div>
            </div>
          )}



          {/* Consensus votes */}
          <div className="proposal-consensus">
            <div className="proposal-consensus-header">
              <Cpu size={12} /><span>k-LLM Consensus</span>
              <span className={`badge badge--${proposal.consensus_result === 'agreed' ? 'green' : 'red'}`}>
                {proposal.consensus_result === 'agreed' ? 'Agreed' : 'Locked'}
              </span>
            </div>
            <div className="consensus-votes">
              {proposal.consensus_votes.map((v) => (
                <div key={v.model} className={`consensus-vote ${v.agreed ? 'agreed' : 'disagreed'}`}>
                  <div className="consensus-vote-icon">
                    {v.agreed ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                  </div>
                  <div>
                    <p className="consensus-model mono">{v.model}</p>
                    <p className="consensus-reasoning">{v.reasoning}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Events */}
          {proposal.events.length > 0 && (
            <div className="proposal-events">
              <p className="proposal-events-label">Flagged Events ({proposal.events.length})</p>
              <div className="proposal-events-grid">
                {proposal.events.slice(0, 4).map((e) => <EventCard key={e.id} event={e} />)}
              </div>
            </div>
          )}

          {/* HITL Actions */}
          {proposal.status === 'pending' && (
            <div className="proposal-actions">
              <div className="hitl-warning">
                <AlertTriangle size={13} />
                <span>
                  This action requires human approval.
                  {(proposal.requires_reviewers ?? 1) > 1 && (
                    <> Required: <b>{proposal.requires_reviewers}</b> reviewer votes. Current: <b>{proposal.reviewer_votes?.filter(v => v.decision === 'approved').length ?? 0}</b> approved.</>
                  )}
                </span>
              </div>

              {proposal.reviewer_votes && proposal.reviewer_votes.length > 0 && (
                <div style={{ margin: '8px 0', fontSize: 11 }}>
                  <b>Reviewer Votes:</b>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                    {proposal.reviewer_votes.map((v, i) => (
                      <span key={i} className={`badge badge--${v.decision === 'approved' ? 'lime' : 'red'}`}>
                        {v.reviewer_id}: {v.decision}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="hitl-buttons">
                <button className="btn btn--reject" onClick={reject} disabled={loading}>
                  {loading ? <Loader2 size={14} className="spin" /> : <XCircle size={14} />}Reject Proposal
                </button>
                <button className="btn btn--approve" onClick={approve} disabled={loading}>
                  {loading ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}Approve &amp; Execute Report
                </button>
              </div>
            </div>
          )}

          {/* Approved — show PDF download */}
          {proposal.status === 'approved' && (
            <div className="proposal-approved-bar">
              <CheckCircle2 size={14} />
              <span>Approved — Incident: <b>{proposal.incident_report?.id ?? '—'}</b></span>
              <a
                className="btn btn--secondary btn--sm"
                href={getReportUrl(proposal.id)}
                target="_blank"
                rel="noreferrer"
                download
              >
                <Download size={12} />
                Download PDF Report
              </a>
            </div>
          )}

          {proposal.status === 'rejected' && (
            <div className="proposal-rejected-bar">
              <XCircle size={14} />
              Action rejected — logged to audit trail
            </div>
          )}

          {/* Comments thread */}
          <div className="proposal-comments">
            <div className="proposal-comments-header">
              <MessageSquare size={12} /><span>Comments ({proposalComments.length})</span>
            </div>
            {proposalComments.length > 0 && (
              <div className="comments-list">
                {proposalComments.map(c => (
                  <div key={c.id} className="comment-bubble">
                    <span className="comment-author">{c.author}</span>
                    <p className="comment-text">{c.text}</p>
                    <span className="comment-time mono">{new Date(c.created_at).toLocaleTimeString()}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="comment-input-row">
              <input
                className="input"
                style={{ flex: 1 }}
                placeholder="Add a comment…"
                value={commentText}
                onChange={e => setCommentText(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && submitComment()}
              />
              <button className="btn btn--secondary btn--sm" onClick={submitComment} disabled={sendingComment || !commentText.trim()}>
                {sendingComment ? <Loader2 size={12} className="spin" /> : <Send size={12} />}
                Post
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
