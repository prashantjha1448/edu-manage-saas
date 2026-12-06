import { useState } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { usePlatformAuth } from '../context/PlatformAuthContext.jsx';

function extractSecretFromUri(uri) {
  if (!uri) return null;
  const match = /[?&]secret=([^&]+)/i.exec(uri);
  return match ? decodeURIComponent(match[1]) : null;
}

export default function LoginPage() {
  const { startLogin, verify2fa } = usePlatformAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [mfaChallenge, setMfaChallenge] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handlePasswordSubmit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const result = await startLogin({ email, password });
      if (!result.completed && result.requires2fa) {
        setMfaChallenge({
          mfaToken: result.mfaToken,
          setupRequired: result.setupRequired,
          otpauthUri: result.otpauthUri,
        });
        setTotpCode('');
      }
    } catch (err) {
      setError(err.message || 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleTotpSubmit(event) {
    event.preventDefault();
    if (!mfaChallenge) return;
    setError('');
    setBusy(true);
    try {
      await verify2fa({
        mfaToken: mfaChallenge.mfaToken,
        totpCode,
      });
    } catch (err) {
      setError(err.message || 'Invalid 2FA verification code.');
    } finally {
      setBusy(false);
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
            : 'Restricted platform administration console. Production requires TOTP 2FA; local dev can optionally enable ALLOW_DEV_PLATFORM_2FA_BYPASS=true on the backend.'}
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

            <div className="sa-field">
              <label htmlFor="sa-totp">6-Digit Authenticator Code</label>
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
                onClick={() => {
                  setMfaChallenge(null);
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
