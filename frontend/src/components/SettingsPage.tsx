import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { apiGetSettings, apiSaveSettings, apiTestSlack, apiGetSchedules, apiCreateSchedule, apiDeleteSchedule } from '../api'
import type { ScheduledScan } from '../store'
import {
  Settings2, Bell, Clock, Plus, Trash2, CheckCircle2,
  AlertTriangle, Loader2, Play, Pause, Slack, RefreshCw
} from 'lucide-react'
import './SettingsPage.css'

const CRON_PRESETS = [
  { label: 'Every 15 minutes', value: '*/15 * * * *' },
  { label: 'Every 30 minutes', value: '*/30 * * * *' },
  { label: 'Hourly',           value: '0 * * * *'    },
  { label: 'Every 6 hours',    value: '0 */6 * * *'  },
  { label: 'Daily at midnight',value: '0 0 * * *'    },
  { label: 'Weekly (Mon 8am)', value: '0 8 * * 1'    },
]

export function SettingsPage() {
  const { schedules, setSchedules } = useStore()
  const [slackUrl, setSlackUrl]             = useState('')
  const [notifyCreated, setNotifyCreated]   = useState(true)
  const [notifyApproved, setNotifyApproved] = useState(true)
  const [notifyRejected, setNotifyRejected] = useState(false)
  const [requireReviewers, setRequireReviewers] = useState(1)
  const [settingsSaved, setSettingsSaved]   = useState(false)
  const [slackTesting, setSlackTesting]     = useState(false)
  const [slackResult, setSlackResult]       = useState<string | null>(null)

  // Schedule form
  const [scanName, setScanName]   = useState('')
  const [scanQuery, setScanQuery] = useState('')
  const [cronExpr, setCronExpr]   = useState('0 * * * *')
  const [creating, setCreating]   = useState(false)
  const [schedErr, setSchedErr]   = useState<string | null>(null)

  useEffect(() => {
    apiGetSettings().then(s => {
      if (!s) return
      setSlackUrl(s.slack_webhook_url ?? '')
      setNotifyCreated(s.notify_on_created ?? true)
      setNotifyApproved(s.notify_on_approved ?? true)
      setNotifyRejected(s.notify_on_rejected ?? false)
      setRequireReviewers(s.requires_reviewers ?? 1)
    }).catch(() => {})
    apiGetSchedules().then(r => setSchedules(r.schedules ?? [])).catch(() => {})
  }, [setSchedules])

  async function saveSettings() {
    await apiSaveSettings({
      slack_webhook_url: slackUrl || null,
      notify_on_created: notifyCreated,
      notify_on_approved: notifyApproved,
      notify_on_rejected: notifyRejected,
      requires_reviewers: requireReviewers,
    })
    setSettingsSaved(true)
    setTimeout(() => setSettingsSaved(false), 2500)
  }

  async function testSlack() {
    setSlackTesting(true)
    setSlackResult(null)
    try {
      const r = await apiTestSlack()
      setSlackResult(r.success ? '✓ Notification sent!' : '✗ Failed — check the webhook URL.')
    } catch {
      setSlackResult('✗ Request error — see console.')
    }
    setSlackTesting(false)
  }

  async function createSchedule() {
    if (!scanName.trim() || !scanQuery.trim() || !cronExpr.trim()) return
    setSchedErr(null)
    setCreating(true)
    try {
      const s = await apiCreateSchedule({ name: scanName, query: scanQuery, cron_expr: cronExpr })
      setSchedules([s, ...schedules])
      setScanName('')
      setScanQuery('')
      setCronExpr('0 * * * *')
    } catch (e: any) {
      setSchedErr(e.message ?? 'Failed to create schedule')
    }
    setCreating(false)
  }

  async function deleteSchedule(id: string) {
    await apiDeleteSchedule(id)
    setSchedules(schedules.filter(s => s.id !== id))
  }

  return (
    <div className="settings-page">
      <div className="settings-header">
        <h1 className="settings-title">
          <Settings2 size={20} />
          Settings
        </h1>
        <p className="settings-subtitle">Configure notifications, scheduled scans, and system behaviour.</p>
      </div>

      {/* Notifications */}
      <section className="settings-section">
        <div className="settings-section-title">
          <Bell size={14} />
          Slack Notifications
        </div>

        <div className="settings-field">
          <label className="settings-label">Slack Incoming Webhook URL</label>
          <div className="settings-input-row">
            <input
              className="input"
              placeholder="https://hooks.slack.com/services/..."
              value={slackUrl}
              onChange={e => setSlackUrl(e.target.value)}
            />
            <button className="btn btn--secondary btn--sm" onClick={testSlack} disabled={slackTesting || !slackUrl}>
              {slackTesting ? <Loader2 size={12} className="spin" /> : <Slack size={12} />}
              Test
            </button>
          </div>
          {slackResult && (
            <p className={`settings-hint ${slackResult.startsWith('✓') ? 'hint--ok' : 'hint--err'}`}>
              {slackResult}
            </p>
          )}
        </div>

        <div className="settings-checks">
          <label className="checkbox-label">
            <input type="checkbox" checked={notifyCreated} onChange={e => setNotifyCreated(e.target.checked)} />
            <span>Notify when a proposal is <b>created</b></span>
          </label>
          <label className="checkbox-label">
            <input type="checkbox" checked={notifyApproved} onChange={e => setNotifyApproved(e.target.checked)} />
            <span>Notify when a proposal is <b>approved</b></span>
          </label>
          <label className="checkbox-label">
            <input type="checkbox" checked={notifyRejected} onChange={e => setNotifyRejected(e.target.checked)} />
            <span>Notify when a proposal is <b>rejected</b></span>
          </label>
        </div>

        <div className="settings-field" style={{ maxWidth: 260 }}>
          <label className="settings-label">Human Reviewers Required (Multi-HITL)</label>
          <select className="input" value={requireReviewers} onChange={e => setRequireReviewers(Number(e.target.value))}>
            {[1, 2, 3].map(n => (
              <option key={n} value={n}>{n} reviewer{n > 1 ? 's' : ''}</option>
            ))}
          </select>
          <p className="settings-hint">Proposals auto-approve when this many reviewers vote to approve.</p>
        </div>

        <button className="btn btn--primary" onClick={saveSettings}>
          {settingsSaved ? <CheckCircle2 size={14} /> : <Settings2 size={14} />}
          {settingsSaved ? 'Settings Saved!' : 'Save Settings'}
        </button>
      </section>

      {/* Scheduled Scans */}
      <section className="settings-section">
        <div className="settings-section-title">
          <Clock size={14} />
          Scheduled Compliance Scans
        </div>
        <p className="settings-hint" style={{ marginBottom: 14 }}>
          Automated recurring footage searches. Results are stored as proposals for HITL review.
        </p>

        {/* Create form */}
        <div className="schedule-form">
          <div className="schedule-form-row">
            <div className="settings-field">
              <label className="settings-label">Scan Name</label>
              <input className="input" placeholder="Daily PPE Check" value={scanName} onChange={e => setScanName(e.target.value)} />
            </div>
            <div className="settings-field" style={{ flex: 2 }}>
              <label className="settings-label">Query</label>
              <input className="input" placeholder="Workers missing PPE near machinery" value={scanQuery} onChange={e => setScanQuery(e.target.value)} />
            </div>
          </div>
          <div className="schedule-form-row">
            <div className="settings-field">
              <label className="settings-label">Schedule</label>
              <select className="input" value={cronExpr} onChange={e => setCronExpr(e.target.value)}>
                {CRON_PRESETS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
                <option value="custom">Custom cron…</option>
              </select>
            </div>
            <div className="settings-field">
              <label className="settings-label">Cron Expression</label>
              <input className="input mono" placeholder="0 * * * *" value={cronExpr} onChange={e => setCronExpr(e.target.value)} />
            </div>
            <button className="btn btn--primary" style={{ alignSelf: 'flex-end' }} onClick={createSchedule} disabled={creating}>
              {creating ? <Loader2 size={13} className="spin" /> : <Plus size={13} />}
              Add Schedule
            </button>
          </div>
          {schedErr && <div className="settings-error"><AlertTriangle size={12} />{schedErr}</div>}
        </div>

        {/* Schedules list */}
        {schedules.length > 0 ? (
          <div className="schedules-table-wrap">
            <table className="schedules-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Query</th>
                  <th>Schedule</th>
                  <th>Status</th>
                  <th>Last Run</th>
                  <th>Last Result</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {schedules.map(s => (
                  <tr key={s.id}>
                    <td><b>{s.name}</b></td>
                    <td style={{ maxWidth: 200, fontSize: 11, color: 'var(--text-muted)' }}>"{s.query.slice(0, 40)}{s.query.length > 40 ? '…' : ''}"</td>
                    <td><code className="mono" style={{ fontSize: 11 }}>{s.cron_expr}</code></td>
                    <td>
                      <span className={`badge badge--${s.active ? 'lime' : 'gray'}`}>
                        {s.active ? <Play size={9} /> : <Pause size={9} />}
                        {s.active ? 'Active' : 'Paused'}
                      </span>
                    </td>
                    <td className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {s.last_run ? new Date(s.last_run).toLocaleString() : '—'}
                    </td>
                    <td>
                      {s.last_result
                        ? <span className={`badge badge--${s.last_result === 'success' ? 'lime' : 'red'}`}>{s.last_result}</span>
                        : <span style={{ color: 'var(--text-dim)', fontSize: 11 }}>—</span>}
                    </td>
                    <td>
                      <button className="btn btn--reject btn--sm" onClick={() => deleteSchedule(s.id)}>
                        <Trash2 size={11} />
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="schedules-empty">
            <Clock size={22} style={{ color: 'var(--text-dim)' }} />
            <p>No scheduled scans yet. Create one above.</p>
          </div>
        )}
      </section>
    </div>
  )
}
