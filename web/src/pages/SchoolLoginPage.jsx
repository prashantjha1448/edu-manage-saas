import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Lock, Mail, School, ShieldCheck } from 'lucide-react';
import SeoHead from '../components/SeoHead.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useTenant } from '../context/TenantContext.jsx';

const DEV_DEMO_ACCOUNTS = [
  { label: 'Dual (Parent + Teacher)', email: 'dual@chhdemo.edu.in' },
  { label: 'School Admin', email: 'admin@chhdemo.edu.in' },
  { label: 'Teacher', email: 'teacher@chhdemo.edu.in' },
  { label: 'Student', email: 'student@chhdemo.edu.in' },
  { label: 'Parent', email: 'parent@chhdemo.edu.in' },
];

export default function SchoolLoginPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { activeSite, resolveSchool } = useTenant();
  const { login, requestAdminEmailOtp, verifyAdmin2fa, isAuthenticated } = useAuth();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mfaChallenge, setMfaChallenge] = useState(null);
  const [mfaMode, setMfaMode] = useState('totp');
  const [emailOtpNotice, setEmailOtpNotice] = useState('');
  const [emailOtpDevCode, setEmailOtpDevCode] = useState('');
  const [sendingEmailOtp, setSendingEmailOtp] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const activeDevOtp = import.meta.env.DEV
    ? (mfaMode === 'emailOtp' ? emailOtpDevCode : mfaChallenge?.devTotpCode || '')
    : '';

  useEffect(() => {
    if (slug && activeSite?.slug !== slug) {
      resolveSchool({ slug });
    }
  }, [slug, activeSite?.slug, resolveSchool]);

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/portal', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setEmailOtpNotice('');
    setEmailOtpDevCode('');
    setMfaMode('totp');
    setSubmitting(true);
    try {
      const result = await login({
        identifier,
        password,
        schoolCode: schoolCode || activeSite?.code,
        expectedSchoolId: activeSite?.id,
      });
      if (result?.requires2fa) {
        setMfaChallenge(import.meta.env.DEV ? result : { ...result, devTotpCode: '' });
        setTotpCode('');
        return;
      }
      navigate('/portal', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendEmailOtp() {
    if (!mfaChallenge) return;
    setError('');
    setEmailOtpNotice('');
    setEmailOtpDevCode('');
    setSendingEmailOtp(true);
    try {
      const res = await requestAdminEmailOtp({ mfaToken: mfaChallenge.mfaToken });
      setMfaMode('emailOtp');
      setTotpCode('');
      if (import.meta.env.DEV && res?.devOtp) {
        setEmailOtpDevCode(res.devOtp);
      }
      setEmailOtpNotice(
        `6-digit OTP issued for ${res?.maskedEmail || 'registered email'}${res?.emailDelivery?.sent ? ' (delivered to inbox)' : ''}.`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setSendingEmailOtp(false);
    }
  }

  async function handleVerify2fa(e) {
    e.preventDefault();
    if (!mfaChallenge) return;
    setError('');
    setSubmitting(true);
    try {
      await verifyAdmin2fa(
        mfaMode === 'emailOtp'
          ? { mfaToken: mfaChallenge.mfaToken, emailOtp: totpCode, expectedSchoolId: activeSite?.id }
          : { mfaToken: mfaChallenge.mfaToken, totpCode, expectedSchoolId: activeSite?.id }
      );
      navigate('/portal', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: '1.5rem' }}>
      <SeoHead
        title={activeSite ? `Sign In — ${activeSite.name}` : 'Sign In — SchoolHub Portal'}
        description="Secure school portal sign-in for Admins, Teachers, Parents, Students, Guards, and Drivers."
        robots="noindex, follow"
      />
      <main className="card" style={{ width: 'min(440px, 100%)', padding: '2rem' }}>
        <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
          <div
            className="brand-mark"
            style={{ width: 52, height: 52, margin: '0 auto 0.75rem' }}
          >
            {activeSite?.logo_url ? (
              <img src={activeSite.logo_url} alt={`${activeSite.name} logo`} />
            ) : mfaChallenge ? (
              <ShieldCheck size={24} aria-hidden="true" />
            ) : (
              <School size={24} aria-hidden="true" />
            )}
          </div>
          <h1 style={{ fontSize: '1.35rem', margin: 0 }}>
            {mfaChallenge
              ? 'Two-Factor Authentication Required'
              : activeSite
                ? activeSite.name
                : 'School Portal Login'}
          </h1>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', margin: '0.35rem 0 0' }}>
            {mfaChallenge
              ? `Verify your authenticator app for ${mfaChallenge.user?.name || mfaChallenge.user?.email || 'School Admin'}`
              : activeSite
                ? `Sign in to ${activeSite.name} (${activeSite.code})`
                : 'Sign in with your school-issued Email, Phone, Employee ID, or Scholar ID'}
          </p>
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem' }}>
            {error}
          </div>
        )}

        {mfaChallenge ? (
          <form className="form-stack" onSubmit={handleVerify2fa}>
            {mfaChallenge.setupRequired && mfaChallenge.manualSecret && (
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
                <strong>Set Up Mandatory TOTP Authenticator</strong>
                <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                  Add this account in Google Authenticator, 1Password, or Microsoft Authenticator using the manual setup key below, then enter the 6-digit code.
                </p>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <code style={{ fontWeight: 700, letterSpacing: '0.06em', wordBreak: 'break-all' }}>
                    {mfaChallenge.manualSecret}
                  </code>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      window.navigator.clipboard?.writeText(mfaChallenge.manualSecret);
                      setCopiedSecret(true);
                    }}
                  >
                    {copiedSecret ? 'Copied' : 'Copy Key'}
                  </button>
                </div>
                {mfaChallenge.otpauthUri && (
                  <a href={mfaChallenge.otpauthUri} style={{ fontSize: '0.82rem', wordBreak: 'break-all' }}>
                    Open in Authenticator App
                  </a>
                )}
              </div>
            )}

            {emailOtpNotice && (
              <div className="alert" role="status">
                {emailOtpNotice}
              </div>
            )}

            {import.meta.env.DEV && activeDevOtp && (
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
                  <strong>Dev {mfaMode === 'emailOtp' ? 'Email OTP' : 'TOTP'}:</strong>{' '}
                  <code style={{ fontWeight: 700, letterSpacing: '0.12em', fontSize: '1.05em' }}>
                    {activeDevOtp}
                  </code>
                </span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setTotpCode(activeDevOtp)}
                >
                  Fill Code
                </button>
              </div>
            )}

            <div className="field">
              <label htmlFor="login-totp">
                {mfaMode === 'emailOtp'
                  ? '6-Digit Email Verification OTP'
                  : '6-Digit Authenticator Code'}
              </label>
              <input
                id="login-totp"
                name="totpCode"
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

            <button type="submit" className="btn btn-primary" disabled={submitting || totpCode.length !== 6}>
              <ShieldCheck size={16} aria-hidden="true" />
              {submitting ? 'Verifying…' : 'Verify & Open Portal'}
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              disabled={submitting || sendingEmailOtp}
              onClick={handleSendEmailOtp}
            >
              <Mail size={15} aria-hidden="true" />
              {sendingEmailOtp ? 'Sending Email OTP…' : 'Send OTP to Registered Email'}
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              disabled={submitting}
              onClick={() => {
                setMfaChallenge(null);
                setEmailOtpNotice('');
                setEmailOtpDevCode('');
                setMfaMode('totp');
                setTotpCode('');
                setError('');
              }}
            >
              Back to Password Sign-In
            </button>
          </form>
        ) : (
          <form className="form-stack" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="login-identifier">Email, Phone, Employee ID, or Scholar ID</label>
            <input
              id="login-identifier"
              name="identifier"
              type="text"
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={
                activeSite
                  ? `e.g. admin@${activeSite.slug}.edu.in`
                  : 'e.g. admin@dps-katihar.edu.in'
              }
            />
          </div>

          <div className="field">
            <label htmlFor="login-password">Password</label>
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                style={{ flex: 1 }}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-secondary"
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>
            {password && password !== password.trim() && (
              <small style={{ color: '#b45309', marginTop: '0.25rem', display: 'block' }}>
                Heads up: password starts or ends with a space.
              </small>
            )}
          </div>

          {!activeSite && (
            <div className="field">
              <label htmlFor="login-code">School Code (optional)</label>
              <input
                id="login-code"
                name="schoolCode"
                value={schoolCode}
                onChange={(e) => setSchoolCode(e.target.value.toUpperCase())}
                placeholder="e.g. DPS-KAT"
              />
            </div>
          )}

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            <Lock size={16} aria-hidden="true" />
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>

          {import.meta.env.DEV && (
            <div
              style={{
                marginTop: '0.4rem',
                padding: '0.75rem',
                borderRadius: 10,
                border: '1px dashed rgba(37, 99, 235, 0.35)',
                background: 'rgba(37, 99, 235, 0.05)',
                display: 'grid',
                gap: '0.5rem',
              }}
            >
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                Dev Demo Quick Fill (Password: DemoPass@123)
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                {DEV_DEMO_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.email}
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.76rem', padding: '0.3rem 0.55rem' }}
                    onClick={() => {
                      setIdentifier(acct.email);
                      setPassword('DemoPass@123');
                      setError('');
                    }}
                  >
                    {acct.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          </form>
        )}

        <div style={{ marginTop: '1.25rem', display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', gap: 12, flexWrap: 'wrap' }}>
          {activeSite ? (
            <Link to={`/s/${activeSite.slug}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <ArrowLeft size={14} aria-hidden="true" />
              Back to School Site
            </Link>
          ) : (
            <span />
          )}
          <Link to="/reset-password">Forgot Password?</Link>
        </div>
      </main>
    </div>
  );
}
