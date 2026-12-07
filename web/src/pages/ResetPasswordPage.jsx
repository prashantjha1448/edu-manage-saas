import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, KeyRound, Mail } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import SeoHead from '../components/SeoHead.jsx';

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialToken = searchParams.get('token') || '';

  const [mode, setMode] = useState(initialToken ? 'confirm' : 'request');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleRequest(event) {
    event.preventDefault();
    setError('');
    setStatusMsg('');
    setSubmitting(true);
    try {
      const res = await apiRequest('/auth/password-reset/request', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      if (import.meta.env.DEV && res?.data?.devResetToken) {
        setToken(res.data.devResetToken);
      }
      setStatusMsg(
        'If an active account exists for that email, a time-limited reset token has been generated. Enter your reset token in Step 2.'
      );
      setMode('confirm');
    } catch (err) {
      setError(err.message || 'Could not process password reset request.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirm(event) {
    event.preventDefault();
    setError('');
    setStatusMsg('');
    setSubmitting(true);
    try {
      await apiRequest('/auth/password-reset/confirm', {
        method: 'POST',
        body: JSON.stringify({
          token: token.trim(),
          newPassword,
          ...(totpCode.trim() ? { totpCode: totpCode.trim() } : {}),
        }),
      });
      setStatusMsg('Password updated and all previous sessions revoked. Redirecting to login…');
      window.setTimeout(() => navigate('/login', { replace: true }), 1500);
    } catch (err) {
      setError(err.message || 'Password reset failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: '1.5rem' }}>
      <SeoHead
        title="Reset Password — SchoolHub Portal"
        description="Self-service password reset with optional TOTP 2FA verification and automatic session revocation."
        robots="noindex, nofollow"
      />
      <main className="card" style={{ width: 'min(460px, 100%)', padding: '2rem' }}>
        <h1 style={{ fontSize: '1.35rem', margin: '0 0 0.35rem' }}>Self-Service Password Reset</h1>
        <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', margin: '0 0 1.25rem' }}>
          All active sessions are revoked upon password reset. Accounts with TOTP 2FA require their 6-digit authenticator code.
        </p>

        <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
          <button
            type="button"
            className={`btn ${mode === 'request' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => {
              setMode('request');
              setError('');
            }}
          >
            1. Request Token
          </button>
          <button
            type="button"
            className={`btn ${mode === 'confirm' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => {
              setMode('confirm');
              setError('');
            }}
          >
            2. Set New Password
          </button>
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem' }}>
            {error}
          </div>
        )}
        {statusMsg && (
          <div className="alert" role="status" style={{ marginBottom: '1rem' }}>
            {statusMsg}
          </div>
        )}

        {mode === 'request' ? (
          <form className="form-stack" onSubmit={handleRequest}>
            <div className="field">
              <label htmlFor="rst-email">Registered Work Email *</label>
              <input
                id="rst-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@school.edu.in"
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <Mail size={16} aria-hidden="true" />
              {submitting ? 'Sending Request…' : 'Request Password Reset'}
            </button>
          </form>
        ) : (
          <form className="form-stack" onSubmit={handleConfirm}>
            <div className="field">
              <label htmlFor="rst-token">Reset Token *</label>
              <input
                id="rst-token"
                required
                minLength={32}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste reset token"
              />
            </div>
            <div className="field">
              <label htmlFor="rst-pw">New Password (min 8 chars) *</label>
              <input
                id="rst-pw"
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="rst-totp">6-Digit TOTP Code (required if 2FA active)</label>
              <input
                id="rst-totp"
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                placeholder="000000"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <KeyRound size={16} aria-hidden="true" />
              {submitting ? 'Updating Password…' : 'Confirm Password Reset'}
            </button>
          </form>
        )}

        <div style={{ marginTop: '1.25rem', fontSize: '0.88rem' }}>
          <Link to="/login" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <ArrowLeft size={14} aria-hidden="true" />
            Back to Sign In
          </Link>
        </div>
      </main>
    </div>
  );
}
