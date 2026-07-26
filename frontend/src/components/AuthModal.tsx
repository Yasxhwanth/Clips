import { useState } from 'react'
import { useStore } from '../store'
import { apiLogin } from '../api'
import { ShieldCheck, UserCheck, X, LogIn, AlertTriangle, Loader2 } from 'lucide-react'
import './AuthModal.css'

const DEMO_USERS = [
  { name: 'System Admin', email: 'admin@footageos.io', role: 'admin', desc: 'Full system control & schedule management' },
  { name: 'Lead Reviewer', email: 'reviewer@footageos.io', role: 'reviewer', desc: 'HITL proposal approval & voting' },
  { name: 'Field Auditor', email: 'viewer@footageos.io', role: 'viewer', desc: 'Read-only footage & audit trail browsing' },
]

export function AuthModal() {
  const { isAuthModalOpen, setAuthModalOpen, setAuth } = useStore()
  const [email, setEmail]       = useState('admin@footageos.io')
  const [password, setPassword] = useState('admin123')
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState<string | null>(null)

  if (!isAuthModalOpen) return null

  async function handleLogin(eEmail?: string, ePass?: string) {
    const targetEmail = eEmail || email
    const targetPass = ePass || password || 'admin123'
    if (!targetEmail.trim()) return

    setError(null)
    setLoading(true)

    try {
      const res = await apiLogin(targetEmail, targetPass)
      setAuth(res.user, res.access_token)
      setAuthModalOpen(false)
    } catch (err: any) {
      setError(err.message || 'Login failed. Please check credentials.')
    } finally {
      setLoading(false)
    }
  }

  function loginDemo(email: string, role: string) {
    const pass = role === 'admin' ? 'admin123' : role === 'reviewer' ? 'reviewer123' : 'viewer123'
    setEmail(email)
    setPassword(pass)
    void handleLogin(email, pass)
  }

  return (
    <div className="auth-modal-backdrop" onClick={() => setAuthModalOpen(false)}>
      <div className="auth-modal-card" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="auth-modal-header">
          <div className="auth-modal-title">
            <ShieldCheck size={18} />
            FootageOS RBAC Authentication
          </div>
          <button className="auth-modal-close" onClick={() => setAuthModalOpen(false)}>
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="auth-modal-body">
          {/* Quick Demo Switcher */}
          <div className="demo-account-section">
            <p className="demo-account-label">Quick Switch Demo Accounts:</p>
            <div className="demo-account-grid">
              {DEMO_USERS.map((u) => (
                <button
                  key={u.email}
                  className="demo-account-btn"
                  onClick={() => loginDemo(u.email, u.role)}
                  disabled={loading}
                >
                  <div className="demo-account-info">
                    <span className="demo-account-name">
                      {u.name} <span className="mono" style={{ fontSize: 10, opacity: 0.8 }}>({u.role.toUpperCase()})</span>
                    </span>
                    <span className="demo-account-email">{u.email}</span>
                  </div>
                  <UserCheck size={14} style={{ color: 'var(--yellow)' }} />
                </button>
              ))}
            </div>
          </div>

          <div className="auth-divider">or log in with credentials</div>

          {/* Form */}
          <form
            className="auth-form"
            onSubmit={(e) => {
              e.preventDefault()
              void handleLogin()
            }}
          >
            <div className="auth-field">
              <label className="auth-label">Email Address</label>
              <input
                className="input"
                type="email"
                placeholder="operator@footageos.io"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="auth-field">
              <label className="auth-label">Password</label>
              <input
                className="input"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            {error && (
              <div className="auth-error">
                <AlertTriangle size={13} />
                <span>{error}</span>
              </div>
            )}

            <button type="submit" className="btn btn--primary" style={{ width: '100%', justifyContent: 'center', marginTop: 8 }} disabled={loading}>
              {loading ? <Loader2 size={14} className="spin" /> : <LogIn size={14} />}
              {loading ? 'Authenticating…' : 'Sign In to FootageOS'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
