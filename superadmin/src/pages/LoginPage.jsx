import { useState } from 'react';
import { KeyRound, Mail, ShieldCheck } from 'lucide-react';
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
  const [totpCode, setTotpCode] = useState('');
  const [mfaMode, setMfaMode] = useState('totp');
  const [emailOtpNotice, setEmailOtpNotice] = useState('');
  const [emailOtpDevCode, setEmailOtpDevCode] = useState('');
  const [mfaChallenge, setMfaChallenge] = useState(null);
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
    <main className="sa-main" style={{ maxWidth: 460, paddingTop: 64 }}>
      <div className="sa-card">
        <div className="sa-brand" style={{ marginBottom: 8 }}>
          <ShieldCheck size={22} aria-hidden="true" />
          <span>SchoolHub Platform Owner</span>
        </div>
        <p className="sa-muted" style={{ marginTop: 0, marginBottom: 18 }}>
          {mfaChallenge
            ? 'Enter the 6-digit code from your authenticator app to complete sign-in.'
            : import.meta.env.DEV
              ? 'Restricted platform administration console. Production requires TOTP 2FA; local dev can optionally enable ALLOW_DEV_PLATFORM_2FA_BYPASS=true on the backend.'
              : 'Restricted platform administration console. Mandatory two-factor authentication is required.'}
        </p>

        {error && (
          <div className="sa-banner error" role="alert">
            {error}
          </div>
        )}

        {!mfaChallenge ? (
          <form className="sa-form" onSubmit={handlePasswordSubmit}>
            <div className="sa-field">
              <label htmlFor="sa-email">Platform Admin Email</label>
              <input
                id="sa-email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="sa-field">
              <label htmlFor="sa-password">Password</label>
              <input
                id="sa-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <button type="submit" className="sa-btn primary" disabled={busy}>
              <KeyRound size={16} aria-hidden="true" />
              {busy ? 'Signing in…' : 'Continue'}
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
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                placeholder="123456"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </div>

            <div className="sa-actions">
              <button type="submit" className="sa-btn primary" disabled={busy || totpCode.length !== 6}>
                {busy ? 'Verifying…' : 'Verify 2FA & Sign In'}
              </button>
              <button
                type="button"
                className="sa-btn"
                disabled={busy}
                onClick={handleSendEmailOtp}
              >
                <Mail size={14} aria-hidden="true" />
                {emailOtpBusy ? 'Sending…' : 'Send OTP to Email'}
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
          </form>
        )}
      </div>
    </main>
  );
}
