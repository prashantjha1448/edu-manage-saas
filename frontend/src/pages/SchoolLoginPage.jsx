import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Lock, School } from 'lucide-react';
import SeoHead from '../components/SeoHead.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useTenant } from '../context/TenantContext.jsx';

export default function SchoolLoginPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { activeSite, resolveSchool } = useTenant();
  const { login, isAuthenticated, user } = useAuth();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (slug && activeSite?.slug !== slug) {
      resolveSchool({ slug });
    }
  }, [slug, activeSite?.slug, resolveSchool]);

  useEffect(() => {
    if (isAuthenticated) {
      if (user?.isPlatformAdmin && !activeSite) {
        navigate('/platform-admin', { replace: true });
      } else {
        navigate('/portal', { replace: true });
      }
    }
  }, [isAuthenticated, user, activeSite, navigate]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const data = await login({
        identifier,
        password,
        schoolCode: schoolCode || activeSite?.code,
        expectedSchoolId: activeSite?.id,
      });
      if (data?.user?.isPlatformAdmin && !activeSite) {
        navigate('/platform-admin', { replace: true });
      } else {
        navigate('/portal', { replace: true });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: '1.5rem' }}>
      <SeoHead
        title={activeSite ? `Sign In — ${activeSite.name}` : 'Sign In — EduCampus India'}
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
            ) : (
              <School size={24} aria-hidden="true" />
            )}
          </div>
          <h1 style={{ fontSize: '1.35rem', margin: 0 }}>
            {activeSite ? activeSite.name : 'School Portal Login'}
          </h1>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', margin: '0.35rem 0 0' }}>
            {activeSite
              ? `Sign in to ${activeSite.name} (${activeSite.code})`
              : 'Sign in with your school-issued Email, Phone, Employee ID, or Scholar ID'}
          </p>
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem' }}>
            {error}
          </div>
        )}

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
        </form>

        <div style={{ marginTop: '1.25rem', display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem' }}>
          <Link to={activeSite ? `/s/${activeSite.slug}` : '/'} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <ArrowLeft size={14} aria-hidden="true" />
            {activeSite ? 'Back to School Site' : 'Schools Directory'}
          </Link>
        </div>
      </main>
    </div>
  );
}
