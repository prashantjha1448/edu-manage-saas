import { useState } from 'react';
import {
  Activity,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  formatApiError,
  useLoginPlatformMutation,
  useSendPlatformEmailOtpMutation,
  useVerifyPlatform2faMutation,
} from '../store/platformApi.js';

function extractSecretFromUri(uri) {
  if (!uri) return null;
  const match = /[?&]secret=([^&]+)/i.exec(uri);
  return match ? decodeURIComponent(match[1]) : null;
}

export default function LoginPage() {
  const [loginPlatform, { isLoading: loginBusy }] = useLoginPlatformMutation();
  const [sendPlatformEmailOtp, { isLoading: emailOtpBusy }] = useSendPlatformEmailOtpMutation();
  const [verifyPlatform2fa, { isLoading: verifyBusy }] = useVerifyPlatform2faMutation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [mfaMode, setMfaMode] = useState('totp');
  const [emailOtpNotice, setEmailOtpNotice] = useState('');
  const [emailOtpDevCode, setEmailOtpDevCode] = useState('');
  const [mfaChallenge, setMfaChallenge] = useState(null);
  const [motionPaused, setMotionPaused] = useState(false);
  const [error, setError] = useState('');

  const busy = loginBusy || verifyBusy || emailOtpBusy;
  const activeDevOtp = import.meta.env.DEV
    ? (mfaMode === 'emailOtp' ? emailOtpDevCode : mfaChallenge?.devTotpCode || '')
    : '';

  async function handlePasswordSubmit(event) {
    event.preventDefault();
    setError('');
    setEmailOtpNotice('');
    setEmailOtpDevCode('');
    setMfaMode('totp');
    try {
      const data = await loginPlatform({ email, password }).unwrap();
      if (data?.requires2fa !== false && data?.mfaToken) {
        setMfaChallenge({
          mfaToken: data.mfaToken,
          setupRequired: Boolean(data.setupRequired),
          otpauthUri: import.meta.env.DEV ? (data.otpauthUri || null) : null,
          devTotpCode: import.meta.env.DEV ? (data.devTotpCode || '') : '',
        });
        setTotpCode('');
      }
    } catch (err) {
      setError(formatApiError(err, 'Sign-in failed.'));
    }
  }

  async function handleSendEmailOtp() {
    if (!mfaChallenge) return;
    setError('');
    setEmailOtpNotice('');
    setEmailOtpDevCode('');
    try {
      const res = await sendPlatformEmailOtp({ mfaToken: mfaChallenge.mfaToken }).unwrap();
      setMfaMode('emailOtp');
      setTotpCode('');
      if (import.meta.env.DEV && res?.devOtp) {
        setEmailOtpDevCode(res.devOtp);
      }
      setEmailOtpNotice(
        `6-digit OTP issued for ${res?.maskedEmail || 'your email'}${res?.emailDelivery?.sent ? ' (delivered to inbox)' : ''}.`
      );
    } catch (err) {
      setError(formatApiError(err, 'Could not send email OTP.'));
    }
  }

  async function handleTotpSubmit(event) {
    event.preventDefault();
    if (!mfaChallenge) return;
    setError('');
    try {
      await verifyPlatform2fa(
        mfaMode === 'emailOtp'
          ? { mfaToken: mfaChallenge.mfaToken, emailOtp: totpCode }
          : { mfaToken: mfaChallenge.mfaToken, totpCode }
      ).unwrap();
    } catch (err) {
      setError(formatApiError(err, 'Invalid 2FA verification code.'));
    }
  }

  const setupSecret = extractSecretFromUri(mfaChallenge?.otpauthUri);

  return (
    <main className={`sa-login-viewport${motionPaused ? ' sa-motion-paused' : ''}`}>
      <div className="sa-login-grid-bg" aria-hidden="true" />
      <div className="sa-login-orb sa-login-orb-a" aria-hidden="true" />
      <div className="sa-login-orb sa-login-orb-b" aria-hidden="true" />

      <div className="sa-login-shell">
        {/* Left animated security showcase */}
        <section className="sa-login-hero" aria-label="Platform control overview">
          <div className="sa-login-badge">
            <Sparkles size={13} aria-hidden="true" />
            <span>Zero-Trust Control Plane</span>
          </div>

          <div className="sa-orbit-stage" aria-hidden="true">
            <div className="sa-orbit-ring sa-orbit-ring-outer">
              <span className="sa-orbit-dot" />
            </div>
            <div className="sa-orbit-ring sa-orbit-ring-inner" />
            <div className="sa-orbit-core">
              <ShieldCheck size={34} />
            </div>
          </div>

          <div>
            <h1 className="sa-login-title">SchoolHub Super Admin</h1>
            <p className="sa-muted" style={{ marginTop: 8, marginBottom: 0, maxWidth: 420 }}>
              Central governance for multi-tenant schools, subscription plans, licensing, billing, and security audit trails.
            </p>
          </div>

          <div className="sa-login-pillars">
            <div className="sa-login-pillar">
              <Lock size={16} aria-hidden="true" />
              <span>Distinct platform JWT keys with HTTP-only refresh rotation</span>
            </div>
            <div className="sa-login-pillar">
              <KeyRound size={16} aria-hidden="true" />
              <span>Mandatory 2FA protection via TOTP authenticator or Email OTP</span>
            </div>
            <div className="sa-login-pillar">
              <Activity size={16} aria-hidden="true" />
              <span>Real-time tenant isolation &amp; immutable audit telemetry</span>
            </div>
          </div>
        </section>

        {/* Right sign-in / 2FA card */}
        <section className="sa-login-card" aria-label="Super Admin Sign In">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, gap: 8 }}>
            <div className="sa-brand">
              <ShieldCheck size={20} style={{ color: 'var(--blue)' }} aria-hidden="true" />
              <span>Platform Owner</span>
            </div>
            <span className="sa-login-badge" style={{ padding: '4px 10px', fontSize: 11 }}>
              {mfaChallenge ? 'Step 2 of 2 • Verify 2FA' : 'Step 1 of 2 • Credentials'}
            </span>
          </div>

          <p className="sa-muted" style={{ marginTop: 0, marginBottom: 18 }}>
            {mfaChallenge
              ? 'Enter the 6-digit code from your authenticator app or email OTP to finish signing in.'
              : import.meta.env.DEV
                ? 'Restricted administration console. Production enforces TOTP 2FA; dev can set ALLOW_DEV_PLATFORM_2FA_BYPASS=true.'
                : 'Restricted platform administration console. Mandatory two-factor authentication is required.'}
          </p>

          {error && (
            <div className="sa-banner error" role="alert" style={{ marginBottom: 14 }}>
              {error}
            </div>
          )}

          {!mfaChallenge ? (
            <form className="sa-form" onSubmit={handlePasswordSubmit}>
              <div className="sa-field">
                <label htmlFor="sa-email">Platform Admin Email</label>
                <input
                  id="sa-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  spellCheck={false}
                  enterKeyHint="next"
                  placeholder="owner@schoolhub.example"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="sa-field">
                <label htmlFor="sa-password">Password</label>
                <div className="sa-input-wrap">
                  <input
                    id="sa-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    enterKeyHint="done"
                    placeholder="Enter your password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="sa-eye-btn"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <button type="submit" className="sa-btn primary" disabled={busy} style={{ marginTop: 6, width: '100%', justifyContent: 'center' }}>
                <KeyRound size={16} aria-hidden="true" />
                {busy ? 'Authenticating…' : 'Sign In'}
              </button>
            </form>
          ) : (
            <form className="sa-form" onSubmit={handleTotpSubmit}>
              {mfaChallenge.setupRequired && mfaChallenge.otpauthUri && (
                <div className="sa-banner warn">
                  <strong>First-Time 2FA Enrollment</strong>
                  <div style={{ marginTop: 6 }}>
                    Add this key in Google Authenticator / 1Password, then enter the 6-digit code below:
                  </div>
                  {setupSecret && (
                    <div className="sa-mono" style={{ marginTop: 8 }}>
                      Secret: {setupSecret}
                    </div>
                  )}
                  <div className="sa-mono" style={{ marginTop: 6 }}>
                    {mfaChallenge.otpauthUri}
                  </div>
                </div>
              )}

              {emailOtpNotice && (
                <div className="sa-banner ok" role="status">
                  {emailOtpNotice}
                </div>
              )}

              {import.meta.env.DEV && activeDevOtp && (
                <div
                  className="sa-banner warn"
                  role="status"
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}
                >
                  <div>
                    <strong>Dev {mfaMode === 'emailOtp' ? 'Email OTP' : 'TOTP'}:</strong>{' '}
                    <span className="sa-mono" style={{ fontWeight: 700, letterSpacing: '0.12em' }}>
                      {activeDevOtp}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="sa-btn"
                    onClick={() => setTotpCode(activeDevOtp)}
                  >
                    Fill Code
                  </button>
                </div>
              )}

              <div className="sa-field">
                <label htmlFor="sa-totp">
                  {mfaMode === 'emailOtp'
                    ? '6-Digit Email Verification OTP'
                    : '6-Digit Authenticator Code'}
                </label>
                <input
                  id="sa-totp"
                  name="totpCode"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  enterKeyHint="done"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  placeholder="123456"
                  style={{ textAlign: 'center', letterSpacing: '0.28em', fontSize: 18, fontWeight: 700 }}
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              </div>

              <div className="sa-actions" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                <button type="submit" className="sa-btn primary" disabled={busy || totpCode.length !== 6} style={{ justifyContent: 'center' }}>
                  {busy ? 'Verifying…' : 'Verify 2FA & Sign In'}
                </button>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="sa-btn"
                    style={{ flex: 1, justifyContent: 'center' }}
                    disabled={busy}
                    onClick={handleSendEmailOtp}
                  >
                    <Mail size={14} aria-hidden="true" />
                    {emailOtpBusy ? 'Sending…' : 'Send Email OTP'}
                  </button>
                  <button
                    type="button"
                    className="sa-btn"
                    disabled={busy}
                    onClick={() => {
                      setMfaChallenge(null);
                      setEmailOtpNotice('');
                      setEmailOtpDevCode('');
                      setMfaMode('totp');
                      setError('');
                    }}
                  >
                    Back
                  </button>
                </div>
              </div>
            </form>
          )}
        </section>
      </div>

      <button
        type="button"
        className="sa-motion-toggle"
        onClick={() => setMotionPaused((prev) => !prev)}
      >
        {motionPaused ? <Play size={12} aria-hidden="true" /> : <Pause size={12} aria-hidden="true" />}
        <span>{motionPaused ? 'Resume animation' : 'Pause animation'}</span>
      </button>
    </main>
  );
}
