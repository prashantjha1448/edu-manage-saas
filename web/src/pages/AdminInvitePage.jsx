import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import SeoHead from '../components/SeoHead.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function AdminInvitePage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { completeInviteSession } = useAuth();

  const [invite, setInvite] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadInvite() {
      setLoading(true);
      setLoadError('');
      try {
        const res = await apiRequest(`/auth/admin-invite/${encodeURIComponent(token || '')}`);
        if (active) setInvite(res?.data || null);
      } catch (err) {
        if (active) setLoadError(err.message || 'Invitation link is invalid or has expired.');
      } finally {
        if (active) setLoading(false);
      }
    }
    if (token) {
      loadInvite();
    } else {
      setLoading(false);
      setLoadError('Invitation token missing.');
    }
    return () => {
      active = false;
    };
  }, [token]);

  async function handleAccept(event) {
    event.preventDefault();
    setSubmitError('');
    if (password.length < 8) {
      setSubmitError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setSubmitError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest('/auth/admin-invite/accept', {
        method: 'POST',
        body: JSON.stringify({
          token,
          password,
          confirmPassword,
          totpCode: totpCode.trim(),
        }),
      });
      await completeInviteSession(res?.data);
      navigate('/portal', { replace: true });
    } catch (err) {
      setSubmitError(err.message || 'Could not activate administrator account.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: '1.5rem' }}>
      <SeoHead
        title="Activate School Admin Account — SchoolHub"
        description="Complete secure password and mandatory TOTP two-factor authentication setup."
        robots="noindex, nofollow"
      />
      <main className="card" style={{ width: 'min(500px, 100%)', padding: '2rem' }}>
        <div style={{ textAlign: 'center', marginBottom: '1.25rem' }}>
          <div className="brand-mark" style={{ width: 52, height: 52, margin: '0 auto 0.75rem' }}>
            <ShieldCheck size={24} aria-hidden="true" />
          </div>
          <h1 style={{ fontSize: '1.35rem', margin: 0 }}>School Admin Onboarding</h1>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', margin: '0.35rem 0 0' }}>
            Create your own password and bind mandatory TOTP 2FA to activate your account.
          </p>
        </div>

        {loading && <div className="card" style={{ padding: '1rem' }}>Validating single-use invitation…</div>}

        {!loading && loadError && (
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div className="alert alert-error" role="alert">
              {loadError}
            </div>
            <Link to="/login" className="btn btn-secondary" style={{ textAlign: 'center' }}>
              Go to Portal Login
            </Link>
          </div>
        )}

        {!loading && invite && (
          <form className="form-stack" onSubmit={handleAccept}>
            <div
              style={{
                border: '1px solid var(--border-color, #d4d4d8)',
                borderRadius: 10,
                padding: '0.9rem',
                fontSize: '0.88rem',
                display: 'grid',
                gap: '0.35rem',
              }}
            >
              <div>
                <strong>School:</strong> {invite.schoolName} ({invite.schoolCode})
              </div>
              <div>
                <strong>Invitee:</strong> {invite.name} ({invite.email})
              </div>
              <div>
                <strong>Designation:</strong> {invite.designation || 'School Administrator'}
                {invite.isPrimaryAdmin ? ' · Primary Admin' : ''}
              </div>
              {invite.expiresAt && (
                <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                  Single-use link expires: {new Date(invite.expiresAt).toLocaleString()}
                </div>
              )}
            </div>

            <div
              style={{
                border: '1px solid var(--border-color, #d4d4d8)',
                borderRadius: 10,
                padding: '0.9rem',
                fontSize: '0.86rem',
                display: 'grid',
                gap: '0.5rem',
              }}
            >
              <strong>Step 1: Add Mandatory Authenticator (TOTP)</strong>
              <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                Enter this secret key into Google Authenticator, 1Password, or Microsoft Authenticator before submitting below.
              </p>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <code style={{ fontWeight: 700, letterSpacing: '0.06em', wordBreak: 'break-all' }}>
                  {invite.manualSecret}
                </code>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    window.navigator.clipboard?.writeText(invite.manualSecret);
                    setCopiedSecret(true);
                  }}
                >
                  {copiedSecret ? 'Copied' : 'Copy Key'}
                </button>
              </div>
              {invite.otpauthUri && (
                <a href={invite.otpauthUri} style={{ fontSize: '0.82rem', wordBreak: 'break-all' }}>
                  Open in Authenticator App
                </a>
              )}
            </div>

            {import.meta.env.DEV && invite.devTotpCode && (
              <div
                className="alert"
                role="status"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.75rem',
                  flexWrap: 'wrap',
                  borderColor: 'rgba(245, 158, 11, 0.45)',
                  background: 'rgba(245, 158, 11, 0.1)',
                }}
              >
                <span>
                  <strong>Dev TOTP Code:</strong>{' '}
                  <code style={{ fontWeight: 700, letterSpacing: '0.12em', fontSize: '1.05em' }}>
                    {invite.devTotpCode}
                  </code>
                </span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setTotpCode(invite.devTotpCode)}
                >
                  Fill Code
                </button>
              </div>
            )}

            {submitError && (
              <div className="alert alert-error" role="alert">
                {submitError}
              </div>
            )}

            <div className="field">
              <label htmlFor="inv-pw">Create Password (min 8 characters) *</label>
              <input
                id="inv-pw"
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="inv-cpw">Confirm Password *</label>
              <input
                id="inv-cpw"
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="inv-totp">6-Digit Code from Authenticator App *</label>
              <input
                id="inv-totp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                required
                placeholder="000000"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || totpCode.length !== 6}
            >
              <KeyRound size={16} aria-hidden="true" />
              {submitting ? 'Activating Account…' : 'Set Password, Bind 2FA & Activate'}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
