import type { ReactNode } from 'react'
import { useStore } from '../store'
import type { AgentState } from '../store'
import { Zap, Search, Cpu, CheckCircle2, Clock, Loader2 } from 'lucide-react'
import './AgentPipeline.css'

const STEPS: { key: AgentState; label: string; icon: ReactNode; color: string }[] = [
  { key: 'searching',     label: 'Search Footage',    icon: <Search size={12} />,      color: 'blue' },
  { key: 'extracting',    label: 'Extract Events',    icon: <Zap size={12} />,         color: 'violet' },
  { key: 'consensus',     label: 'k-LLM Consensus',  icon: <Cpu size={12} />,         color: 'amber' },
  { key: 'proposing',     label: 'Propose Action',    icon: <CheckCircle2 size={12} />, color: 'violet' },
  { key: 'awaiting_hitl', label: 'HITL Gate',         icon: <Clock size={12} />,       color: 'amber' },
  { key: 'executing',     label: 'Execute',           icon: <Zap size={12} />,         color: 'green' },
]

const ORDER: AgentState[] = ['idle', 'searching', 'extracting', 'consensus', 'proposing', 'awaiting_hitl', 'executing', 'done', 'error']

function getStepStatus(stepKey: AgentState, current: AgentState): 'done' | 'active' | 'pending' | 'error' {
  if (current === 'error') return stepKey === current ? 'error' : 'pending'
  const ci = ORDER.indexOf(current)
  const si = ORDER.indexOf(stepKey)
  if (si < ci) return 'done'
  if (si === ci) return 'active'
  return 'pending'
}

export function AgentPipeline() {
  const { agentState, agentLog } = useStore()

  if (agentState === 'idle' && agentLog.length === 0) {
    return (
      <div className="pipeline-log-empty">
        <span>No execution trace available for this chat. Run a search query to generate a trace log.</span>
      </div>
    )
  }

  const effectiveState = agentState === 'idle' && agentLog.length > 0 ? 'done' : agentState

  return (
    <div className="pipeline-wrap">
      <div className="pipeline-header">
        <div className="pipeline-title">
          <Cpu size={13} className="pipeline-icon" />
          <span>Execution Trace — Clips Engine</span>
          <span className="pipeline-state-badge">{effectiveState.replace(/_/g, ' ')}</span>
        </div>
        {effectiveState === 'searching' || effectiveState === 'extracting' || effectiveState === 'consensus' ? (
          <Loader2 size={14} className="pipeline-spinner spin" />
        ) : null}
      </div>

      <div className="pipeline-steps">
        {STEPS.map((step, i) => {
          const status = getStepStatus(step.key, effectiveState)
          return (
            <div key={step.key} className="pipeline-step-row">
              <div className={`pipeline-node pipeline-node--${status} pipeline-node--${step.color}`}>
                {status === 'done' ? <CheckCircle2 size={11} /> : status === 'active' ? <Loader2 size={11} className="spin" /> : step.icon}
              </div>
              <span className={`pipeline-step-label ${status === 'active' ? 'active' : status === 'done' ? 'done' : ''}`}>
                {step.label}
              </span>
              {i < STEPS.length - 1 && <div className={`pipeline-connector ${status === 'done' ? 'filled' : ''}`} />}
            </div>
          )
        })}
      </div>

      {agentLog.length > 0 ? (
        <div className="pipeline-log">
          {agentLog.map((line, i) => (
            <div key={i} className="pipeline-log-line mono">{line}</div>
          ))}
        </div>
      ) : (
        <div className="pipeline-log-empty mono">Initializing execution trace...</div>
      )}
    </div>
  )
}
