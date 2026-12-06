import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  Globe,
  Layers,
  Lock,
  Pause,
  PhoneCall,
  Play,
  School,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Zap,
} from 'lucide-react';
import SeoHead from '../components/SeoHead.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useTenant } from '../context/TenantContext.jsx';

gsap.registerPlugin(ScrollTrigger);

const HERO_TABS = [
  {
    id: 'website',
    label: 'White-Label School Site',
    url: 'https://dpskatihar.com',
    school: 'Delhi Public School, Katihar',
    accent: '#047857',
    headline: 'Your Brand. Your Domain. Zero Third-Party Clutter.',
    summary:
      'Parents visit your school’s own hero banner, campus tour video, principal message, and online admission form—never a generic template.',
    bullets: ['Custom Logo & Color System', 'YouTube / MP4 Campus Tour', 'Live Online Admission + OTP'],
    metricLabel: 'Theme Switch Preview',
  },
  {
    id: 'admin',
    label: 'Web Admin Center',
    url: 'https://portal.yourschool.in/admin',
    school: 'Isolated School Admin OS',
    accent: '#111111',
    headline: 'Complete Admissions, Transfers, Fees & Audit Logs.',
    summary:
      'One command center for Principal & Admin teams: approve applicants, assign fee structures, toggle Class <5 login safety, and edit your public website.',
    bullets: ['Atomic Scholar ID Generation', 'Consent-Based Student Transfers', 'Immutable Audit Trail'],
    metricLabel: 'Real-Time Operations',
  },
  {
    id: 'mobile',
    label: '5-Role Android App',
    url: 'Google Play • API 36 Ready',
    school: 'Teacher • Parent • Student • Guard • Driver',
    accent: '#fa5400',
    headline: 'One Mobile App. Five Role-Isolated Workspaces.',
    summary:
      'Teachers mark bulk attendance, Parents pay Razorpay fees and switch between children, Drivers log foreground trips, and Guards manage gate entry.',
    bullets: ['Teacher + Parent Instant Switch', 'Class <5 Child Safety Gate', 'FLAG_SECURE Financial Screens'],
    metricLabel: 'Mobile Field Readiness',
  },
];

const DEMO_BRANDS = [
  { name: 'Delhi Public School', color: '#047857', code: 'DPS-KAT' },
  { name: "Children's Happy Home", color: '#1d4ed8', code: 'CHH-KAT' },
  { name: 'Scottish Public School', color: '#7c3aed', code: 'SPS-KAT' },
];

const FOUR_STEPS = [
  {
    num: '01',
    title: 'School Submits Contact Request',
    body: 'Any CBSE, ICSE, IB, or State Board school across India submits its city, board, and principal contact on our onboarding page.',
    previewTag: 'Step 01 • Pan-India Intake',
    previewTitle: 'INQ-2026-84AF Logged',
    previewDetail: 'School details verified for CBSE/ICSE/State Board compliance across 28 States & 8 UTs.',
    actionText: 'Open Contact Form',
    actionTo: '/contact',
  },
  {
    num: '02',
    title: 'We Verify & Generate School ID',
    body: 'Our onboarding team contacts the school management, generates a unique School Code/ID, and provisions an isolated PostgreSQL tenant.',
    previewTag: 'Step 02 • Tenant Provisioning',
    previewTitle: 'Unique School ID + Admin Access Issued',
    previewDetail: 'Dedicated School Code, custom slug/domain, and Principal Admin credentials generated in one atomic transaction.',
    actionText: 'See Owner Provisioning',
    actionTo: '/login',
  },
  {
    num: '03',
    title: 'Admin Customizes Brand & Website',
    body: 'Your School Admin logs in to customize logo, brand colors, hero headings, campus photos, promo video, gallery, and bio live.',
    previewTag: 'Step 03 • White-Label Studio',
    previewTitle: 'Zero-Code Website Customizer',
    previewDetail: 'Changes publish instantaneously to your school’s public landing page with zero developer dependency.',
    actionText: 'Preview Live School Site',
    actionTo: '/s/dps-katihar',
  },
  {
    num: '04',
    title: 'Teachers, Parents & Staff Go Live',
    body: 'Teachers, Parents, Class 5+ Students, Guards, and Drivers run daily attendance, Razorpay fees, homework, exams, and bus routes.',
    previewTag: 'Step 04 • Daily Campus Flow',
    previewTitle: '30-Second Attendance & Instant Receipts',
    previewDetail: 'Role-isolated Android & Web portals keep every school’s data strictly inside its own tenant wall.',
    actionText: 'Launch Your Campus',
    actionTo: '/contact',
  },
];

const SMOOTH_BENEFITS = [
  {
    icon: Lock,
    title: 'Zero Cross-School Data Overlap',
    body: 'Every database query checks verified school_id and user role server-side. School A can never view or edit School B’s students, fees, or salaries.',
    featured: true,
  },
  {
    icon: Zap,
    title: '30-Second Bulk Attendance',
    body: 'Idempotent class attendance sheets sync instantaneously across teacher mobile and parent portals.',
  },
  {
    icon: CheckCircle2,
    title: 'Verified Razorpay Fee Ledger',
    body: 'Integer-paisa accounting, HMAC-SHA256 webhook verification, and instant digital receipts with zero manual reconciliation.',
  },
  {
    icon: Smartphone,
    title: 'Multi-Child & Dual-Role Switching',
    body: 'A parent who also teaches switches between Teacher and multiple Child contexts in one tap.',
  },
  {
    icon: ShieldCheck,
    title: 'Class <5 Child Safety & Consent Transfers',
    body: 'Nursery–Class 4 students stay parent-managed; cross-school transfers require explicit parent OTP consent.',
  },
];

const FAQ_ITEMS = [
  {
    q: 'How do schools anywhere in India start using EduCampus India?',
    a: 'Schools submit an onboarding request on the Contact page (/contact). Our team contacts the management, verifies the institution, generates a unique School ID and white-label website slug/domain, and hands over School Admin credentials.',
  },
  {
    q: 'Is every school’s student, fee, and staff data kept completely separate?',
    a: 'Yes. Every API request is authenticated and strictly scoped server-side to the user’s verified school_id and role in PostgreSQL. Cross-school reads or writes are blocked with HTTP 403.',
  },
  {
    q: 'Can each school customize its own website images, videos, headings, and colors?',
    a: 'Yes. Each School Admin has a built-in Website Customizer to edit their logo, brand colors, hero heading, subheading, campus photos, YouTube/MP4 tour video, gallery, and principal message live.',
  },
  {
    q: 'Which mobile devices and platforms are supported?',
    a: 'The web platform works smoothly on Windows, macOS, and mobile browsers, paired with a Google Play compliant Android app for Teachers, Parents, Students, Guards, and Drivers.',
  },
];

const HOME_JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'SoftwareApplication',
      name: 'EduCampus India Multi-School SaaS',
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'Web, Android',
      description:
        'Multi-tenant white-label school management ERP, custom school website builder, and Android app for CBSE, ICSE, and State Board schools across India.',
      areaServed: { '@type': 'Country', name: 'India' },
    },
    {
      '@type': 'Organization',
      name: 'EduCampus India',
      url: 'https://educampus.in',
      contactPoint: {
        '@type': 'ContactPoint',
        contactType: 'School Onboarding',
        areaServed: 'IN',
      },
    },
    {
      '@type': 'FAQPage',
      mainEntity: FAQ_ITEMS.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: { '@type': 'Answer', text: item.a },
      })),
    },
  ],
};

export default function PlatformDirectoryPage() {
  const { directory, loadingDirectory } = useTenant();
  const { user } = useAuth();
  const [marqueePaused, setMarqueePaused] = useState(false);
  const [openFaq, setOpenFaq] = useState(0);
  const [activeHeroTab, setActiveHeroTab] = useState('website');
  const [previewBrandIdx, setPreviewBrandIdx] = useState(0);
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [compareMode, setCompareMode] = useState('after');

  const rootRef = useRef(null);
  const progressRef = useRef(null);
  const stageRef = useRef(null);
  const marqueeTrackRef = useRef(null);
  const marqueeTweenRef = useRef(null);
  const clientCountRef = useRef(null);
  const yearsExpRef = useRef(null);

  // Lenis Smooth Scroll + Apple Vision Pro GSAP ScrollTrigger Animations
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return undefined;

    const lenis = new Lenis({
      lerp: 0.085,
      smoothWheel: true,
      wheelMultiplier: 0.95,
    });

    lenis.on('scroll', ScrollTrigger.update);
    const tick = (time) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    const ctx = gsap.context(() => {
      if (progressRef.current) {
        gsap.to(progressRef.current, {
          scaleX: 1,
          ease: 'none',
          scrollTrigger: {
            trigger: rootRef.current,
            start: 'top top',
            end: 'bottom bottom',
            scrub: true,
          },
        });
      }

      gsap.from('.hero-stagger', {
        y: 28,
        opacity: 0,
        duration: 0.75,
        stagger: 0.09,
        ease: 'power3.out',
      });

      gsap.fromTo(
        '.vision-stage',
        { scale: 0.93, y: 36, opacity: 0.88 },
        {
          scale: 1,
          y: 0,
          opacity: 1,
          ease: 'power2.out',
          scrollTrigger: {
            trigger: '.vision-hero',
            start: 'top top',
            end: 'bottom 55%',
            scrub: 0.6,
          },
        }
      );

      gsap.from('.bento-card', {
        y: 34,
        opacity: 0,
        duration: 0.6,
        stagger: 0.08,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: '#benefits',
          start: 'top 76%',
          once: true,
        },
      });
    }, rootRef);

    return () => {
      ctx.revert();
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, []);

  // Seamless Infinite Loop Marquee + Count-Up Metrics for Partner Schools
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return undefined;

    const cleanups = [];

    if (marqueeTrackRef.current && directory.length > 0) {
      const tween = gsap.to(marqueeTrackRef.current, {
        xPercent: -50,
        duration: Math.max(22, directory.length * 2.2),
        ease: 'none',
        repeat: -1,
      });
      marqueeTweenRef.current = tween;
      cleanups.push(() => {
        tween.kill();
        marqueeTweenRef.current = null;
      });
    }

    const animateCounter = (el, targetValue, suffix = '+') => {
      if (!el || targetValue <= 0) return;
      const obj = { val: 0 };
      const t = gsap.to(obj, {
        val: targetValue,
        duration: 1.2,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: '#partners',
          start: 'top 80%',
          once: true,
        },
        onUpdate: () => {
          el.textContent = `${Math.round(obj.val)}${suffix}`;
        },
      });
      cleanups.push(() => t.kill());
    };

    animateCounter(clientCountRef.current, directory.length || 14, '+');
    animateCounter(yearsExpRef.current, 8, '+ Years');

    return () => {
      cleanups.forEach((fn) => fn());
    };
  }, [directory.length]);

  useEffect(() => {
    const tween = marqueeTweenRef.current;
    if (!tween) return;
    if (marqueePaused) {
      tween.pause();
    } else {
      tween.resume();
    }
  }, [marqueePaused]);

  function handleStagePointerMove(e) {
    if (!stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    stageRef.current.style.setProperty('--mx', `${x.toFixed(1)}%`);
    stageRef.current.style.setProperty('--my', `${y.toFixed(1)}%`);
  }

  const currentHero = HERO_TABS.find((t) => t.id === activeHeroTab) || HERO_TABS[0];
  const currentBrand = DEMO_BRANDS[previewBrandIdx];
  const currentStep = FOUR_STEPS[activeStepIdx];
  const marqueeItems = directory.length > 0 ? [...directory, ...directory] : [];

  return (
    <div ref={rootRef}>
      <SeoHead
        title="EduCampus India — Flagship School OS & White-Label Website Platform"
        description="Pan-India multi-tenant school management software for CBSE, ICSE, and State Board schools. Every school gets an isolated database, customizable website, and 5-role Android app."
        keywords="school management software India, CBSE school ERP, white label school portal, parent teacher app, Razorpay school fee payment"
        canonicalPath="/"
        structuredData={HOME_JSON_LD}
      />

      <div className="scroll-progress-track" aria-hidden="true">
        <div ref={progressRef} className="scroll-progress-bar" />
      </div>

      <a href="#page-1-overview" className="skip-link">
        Skip to main content
      </a>

      {/* Agency Top Navigation */}
      <header className="site-header">
        <div className="container header-inner">
          <Link to="/" className="brand-link">
            <span className="brand-mark" aria-hidden="true">
              <Building2 size={20} />
            </span>
            <span>EduCampus Studio</span>
          </Link>

          <nav aria-label="Primary">
            <ul className="nav-links">
              <li>
                <a href="#page-1-overview">Platform</a>
              </li>
              <li>
                <a href="#how-it-works">4 Steps</a>
              </li>
              <li>
                <a href="#benefits">Benefits</a>
              </li>
              <li>
                <a href="#partners">Clients</a>
              </li>
              <li>
                <Link to="/contact">Contact</Link>
              </li>
              <li>
                <Link to={user?.isPlatformAdmin ? '/platform-admin' : '/login'}>
                  {user?.isPlatformAdmin ? 'Owner Console' : 'Login'}
                </Link>
              </li>
              <li>
                <Link to="/contact" className="btn btn-primary btn-sm">
                  Onboard Your School
                </Link>
              </li>
            </ul>
          </nav>
        </div>
      </header>

      <main>
        {/* PAGE 1: Interactive Flagship Hero + Vision Pro Interactive Stage */}
        <section id="page-1-overview" className="vision-hero" tabIndex={-1}>
          <div className="container">
            <div className="hero-top-grid">
              <div>
                <span className="badge badge-accent hero-stagger">
                  <Sparkles size={13} aria-hidden="true" />
                  All-India Multi-Tenant School OS
                </span>
                <h1 className="vision-headline hero-stagger">
                  Your School.
                  <br />
                  Flagship Brand.
                  <br />
                  Zero Overlap.
                </h1>
              </div>

              <div className="hero-stagger">
                <p style={{ fontSize: '1.05rem', color: 'var(--text-muted)', margin: '0 0 1.2rem' }}>
                  We engineer bespoke school websites, isolated cloud ERPs, and Google Play Android
                  apps for institutions across India—powered by one rock-solid core.
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem' }}>
                  <Link to="/contact" className="btn btn-primary">
                    <PhoneCall size={16} aria-hidden="true" />
                    Request School Setup
                  </Link>
                  <a href="#how-it-works" className="btn btn-secondary">
                    See 4-Step Launch <ArrowRight size={16} aria-hidden="true" />
                  </a>
                </div>
                <div className="agency-kpi-strip">
                  <div>
                    <div className="agency-kpi-num">28+8</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>States &amp; UTs</div>
                  </div>
                  <div>
                    <div className="agency-kpi-num">5 Roles</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Android + Web</div>
                  </div>
                  <div>
                    <div className="agency-kpi-num">0%</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Data Leakage</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Interactive Vision Pro Spotlight Stage */}
            <div
              ref={stageRef}
              className="vision-stage"
              onPointerMove={handleStagePointerMove}
              aria-label="Interactive platform preview"
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
                <div>
                  <span className="badge" style={{ background: 'rgba(255,255,255,0.14)' }}>
                    Interactive Platform Demo
                  </span>
                  <h2 style={{ margin: '0.45rem 0 0', fontSize: '1.65rem', color: '#ffffff' }}>
                    Click a Surface to Explore How Schools Run Live
                  </h2>
                </div>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  {DEMO_BRANDS.map((b, idx) => (
                    <button
                      key={b.code}
                      type="button"
                      onClick={() => setPreviewBrandIdx(idx)}
                      className="stage-tab-btn"
                      aria-pressed={previewBrandIdx === idx}
                      style={
                        previewBrandIdx === idx
                          ? { background: b.color, borderColor: b.color, color: '#fff' }
                          : undefined
                      }
                    >
                      {b.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="stage-tabs" role="tablist" aria-label="Platform capabilities">
                {HERO_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={activeHeroTab === t.id}
                    className="stage-tab-btn"
                    onClick={() => setActiveHeroTab(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="stage-browser-frame">
                <div className="stage-browser-bar">
                  <span className="stage-dots" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                  <span>
                    {currentBrand.code.toLowerCase()} • {currentHero.url}
                  </span>
                  <span>{currentHero.metricLabel}</span>
                </div>

                <div className="stage-body-grid">
                  <div>
                    <span
                      className="badge"
                      style={{ background: currentBrand.color, color: '#ffffff' }}
                    >
                      {currentBrand.name} ({currentBrand.code})
                    </span>
                    <h3 style={{ fontSize: '1.85rem', margin: '0.7rem 0 0.5rem', color: '#ffffff' }}>
                      {currentHero.headline}
                    </h3>
                    <p style={{ color: '#d4d4d8', margin: '0 0 1rem', fontSize: '0.96rem' }}>
                      {currentHero.summary}
                    </p>
                    <ul style={{ margin: 0, paddingLeft: '1.15rem', color: '#f4f4f5', display: 'grid', gap: '0.35rem', fontSize: '0.9rem' }}>
                      {currentHero.bullets.map((b) => (
                        <li key={b}>{b}</li>
                      ))}
                    </ul>
                  </div>

                  <div
                    style={{
                      background: 'rgba(255,255,255,0.06)',
                      border: `1px solid ${currentBrand.color}`,
                      borderRadius: 16,
                      padding: '1.25rem',
                    }}
                  >
                    <div style={{ fontSize: '0.78rem', color: '#a1a1aa', textTransform: 'uppercase' }}>
                      Live Tenant Scope
                    </div>
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.6rem', fontWeight: 800, marginTop: 4 }}>
                      {currentBrand.name}
                    </div>
                    <div style={{ marginTop: '0.85rem', display: 'grid', gap: '0.5rem', fontSize: '0.86rem', color: '#e4e4e7' }}>
                      <div>✓ Isolated DB &amp; RBAC Roles</div>
                      <div>✓ Custom Logo, Images &amp; Video</div>
                      <div>✓ Windows • macOS • Android Mobile</div>
                    </div>
                    <div style={{ marginTop: '1rem' }}>
                      <Link to="/contact" className="btn btn-accent btn-sm" style={{ width: '100%' }}>
                        Get This For Your School <ArrowRight size={14} aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* PAGE 2: Interactive 4-Step Agency Scrollytelling */}
        <section id="how-it-works" className="agency-dark-section">
          <div className="container">
            <span className="badge badge-accent">4-Step Onboarding Playbook</span>
            <h2 className="story-title" style={{ color: '#ffffff' }}>
              From First Call to Full Digital Campus
            </h2>
            <p style={{ maxWidth: '62ch', color: '#a1a1aa', margin: 0 }}>
              Select any step below to inspect how our team launches your school’s dedicated portal
              and hands over verified Admin access.
            </p>

            <div className="steps-interactive-layout">
              <div className="form-stack" role="tablist" aria-label="4 easy onboarding steps">
                {FOUR_STEPS.map((st, idx) => (
                  <button
                    key={st.num}
                    type="button"
                    role="tab"
                    aria-selected={activeStepIdx === idx}
                    className="step-selector-btn"
                    onClick={() => setActiveStepIdx(idx)}
                  >
                    <span className="step-number">{st.num}</span>
                    <span>
                      <strong style={{ display: 'block', fontSize: '1.1rem', textTransform: 'uppercase', fontFamily: 'var(--font-display)' }}>
                        {st.title}
                      </strong>
                      <span style={{ fontSize: '0.88rem', color: '#a1a1aa' }}>{st.body}</span>
                    </span>
                  </button>
                ))}
              </div>

              <div className="step-inspector-card" aria-live="polite">
                <div>
                  <span className="badge badge-accent">{currentStep.previewTag}</span>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: '3.6rem', fontWeight: 800, color: 'rgba(255,255,255,0.14)', lineHeight: 1, marginTop: '0.75rem' }}>
                    STEP {currentStep.num}
                  </div>
                  <h3 style={{ fontSize: '2rem', margin: '0.25rem 0 0.6rem', color: '#ffffff' }}>
                    {currentStep.previewTitle}
                  </h3>
                  <p style={{ color: '#d4d4d8', fontSize: '1rem', margin: 0 }}>
                    {currentStep.previewDetail}
                  </p>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', paddingTop: '1rem', borderTop: '1px solid rgba(255,255,255,0.12)' }}>
                  <span style={{ fontSize: '0.85rem', color: '#a1a1aa' }}>
                    Step {activeStepIdx + 1} of {FOUR_STEPS.length}
                  </span>
                  <Link to={currentStep.actionTo} className="btn btn-accent btn-sm">
                    {currentStep.actionText} <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* PAGE 3: Interactive Before/After Toggle + Agency Bento Grid */}
        <section id="benefits" className="story-section">
          <div className="container">
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: '1.25rem' }}>
              <div>
                <span className="badge">Why Top Schools Upgrade</span>
                <h2 className="story-title">Built to Eliminate Operational Friction</h2>
              </div>
              <div className="mode-toggle-group" role="group" aria-label="Compare before and after">
                <button
                  type="button"
                  className="mode-toggle-btn"
                  aria-pressed={compareMode === 'before'}
                  onClick={() => setCompareMode('before')}
                >
                  Old Manual Way
                </button>
                <button
                  type="button"
                  className="mode-toggle-btn"
                  aria-pressed={compareMode === 'after'}
                  onClick={() => setCompareMode('after')}
                >
                  With EduCampus OS
                </button>
              </div>
            </div>

            <div className="card" style={{ marginTop: '1.5rem', background: compareMode === 'after' ? '#f0fdf4' : '#fef2f2', borderColor: compareMode === 'after' ? '#bbf7d0' : '#fecaca' }}>
              {compareMode === 'after' ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '1rem', alignItems: 'center' }}>
                  <div>
                    <strong style={{ color: '#166534', fontSize: '1.05rem' }}>
                      With EduCampus OS: Everything Runs in Real Time
                    </strong>
                    <p style={{ margin: '0.35rem 0 0', color: '#14532d', fontSize: '0.93rem' }}>
                      30-second mobile attendance • Instant Razorpay receipts • Custom school
                      website • Zero cross-school data access • Complete audit trail.
                    </p>
                  </div>
                  <Link to="/contact" className="btn btn-primary btn-sm">
                    Upgrade Your School
                  </Link>
                </div>
              ) : (
                <div>
                  <strong style={{ color: '#991b1b', fontSize: '1.05rem' }}>
                    Old Manual Way: Paper Registers, Scattered WhatsApp Groups &amp; Outdated Sites
                  </strong>
                  <p style={{ margin: '0.35rem 0 0', color: '#7f1d1d', fontSize: '0.93rem' }}>
                    Manual fee reconciliation • No parent visibility into homework or bus drops •
                    Expensive custom web agencies • Risky spreadsheet sharing across staff.
                  </p>
                </div>
              )}
            </div>

            <div className="bento-grid">
              {SMOOTH_BENEFITS.map((b) => {
                const Icon = b.icon;
                return (
                  <article
                    key={b.title}
                    className={`bento-card ${b.featured ? 'bento-span-2' : ''}`}
                  >
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        background: b.featured ? '#fa5400' : '#111111',
                        color: '#ffffff',
                        display: 'grid',
                        placeItems: 'center',
                        marginBottom: '0.9rem',
                      }}
                    >
                      <Icon size={20} aria-hidden="true" />
                    </div>
                    <h3 style={{ margin: '0 0 0.45rem', fontSize: '1.35rem', textTransform: 'uppercase' }}>
                      {b.title}
                    </h3>
                    <p style={{ margin: 0, color: b.featured ? '#d4d4d8' : 'var(--text-muted)', fontSize: '0.94rem' }}>
                      {b.body}
                    </p>
                  </article>
                );
              })}

              <article className="bento-card">
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: '#111111',
                    color: '#ffffff',
                    display: 'grid',
                    placeItems: 'center',
                    marginBottom: '0.9rem',
                  }}
                >
                  <Globe size={20} aria-hidden="true" />
                </div>
                <h3 style={{ margin: '0 0 0.45rem', fontSize: '1.35rem', textTransform: 'uppercase' }}>
                  Zero Server Maintenance
                </h3>
                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.94rem' }}>
                  Cloud infrastructure, SSL security, backups, and Play Store compliance managed for
                  you.
                </p>
              </article>

              <article className="bento-card">
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: '#111111',
                    color: '#ffffff',
                    display: 'grid',
                    placeItems: 'center',
                    marginBottom: '0.9rem',
                  }}
                >
                  <Layers size={20} aria-hidden="true" />
                </div>
                <h3 style={{ margin: '0 0 0.45rem', fontSize: '1.35rem', textTransform: 'uppercase' }}>
                  Live Website Customizer
                </h3>
                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.94rem' }}>
                  Update hero banners, videos, gallery photos, and principal notes directly from
                  Admin.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* PAGE 4: Connected Clients, Experience, Expertise + Infinite Partner Line */}
        <section id="partners" className="story-section story-section-muted">
          <div className="container">
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: '1rem' }}>
              <div>
                <span className="badge">Experience, Expertise &amp; Active Clients</span>
                <h2 className="story-title">Trusted Across India</h2>
                <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                  Backed by years of school systems engineering and serving connected campuses
                  live across India.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setMarqueePaused((p) => !p)}
              >
                {marqueePaused ? (
                  <>
                    <Play size={14} aria-hidden="true" /> Play Partner Line
                  </>
                ) : (
                  <>
                    <Pause size={14} aria-hidden="true" /> Pause Partner Line
                  </>
                )}
              </button>
            </div>

            <div className="partner-stats-grid" aria-label="Platform experience and connected clients">
              <div className="partner-stat-card">
                <div ref={clientCountRef} className="partner-stat-value">
                  {directory.length || 14}+
                </div>
                <div className="partner-stat-label">Connected School Clients</div>
                <div className="partner-stat-sub">
                  Active white-label campuses &amp; isolated tenants running live
                </div>
              </div>
              <div className="partner-stat-card">
                <div ref={yearsExpRef} className="partner-stat-value">
                  8+ Years
                </div>
                <div className="partner-stat-label">EdTech Engineering Experience</div>
                <div className="partner-stat-sub">
                  Building multi-tenant school ERP, finance &amp; transport systems
                </div>
              </div>
              <div className="partner-stat-card">
                <div className="partner-stat-value">CBSE • ICSE • State</div>
                <div className="partner-stat-label">Pan-India Domain Expertise</div>
                <div className="partner-stat-sub">
                  Class-gated safety, Razorpay ledgers &amp; Google Play mobile apps
                </div>
              </div>
              <div className="partner-stat-card">
                <div className="partner-stat-value">100%</div>
                <div className="partner-stat-label">Strict Tenant Data Isolation</div>
                <div className="partner-stat-sub">
                  Zero cross-school access • Server-verified RBAC &amp; audit logs
                </div>
              </div>
            </div>
          </div>

          {loadingDirectory ? (
            <div className="container">
              <p>Loading connected schools...</p>
            </div>
          ) : (
            marqueeItems.length > 0 && (
              <div
                className="marquee-shell"
                aria-label="Connected partner schools moving showcase"
                onMouseEnter={() => setMarqueePaused(true)}
                onMouseLeave={() => setMarqueePaused(false)}
              >
                <div ref={marqueeTrackRef} className="marquee-track">
                  {marqueeItems.map((school, i) => (
                    <Link
                      key={`${school.id}-${i}`}
                      to={`/s/${school.slug}`}
                      className="marquee-pill"
                    >
                      <span
                        className="brand-mark"
                        style={{
                          width: 36,
                          height: 36,
                          background: school.primary_color || '#111111',
                        }}
                      >
                        {school.logo_url ? (
                          <img src={school.logo_url} alt="" />
                        ) : (
                          <School size={17} aria-hidden="true" />
                        )}
                      </span>
                      <span>
                        <strong style={{ display: 'block', fontSize: '0.94rem', lineHeight: 1.2 }}>
                          {school.name}
                        </strong>
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          {school.city}
                          {school.state ? `, ${school.state}` : ''} • {school.board}
                        </span>
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            )
          )}

          <div className="container" style={{ marginTop: '2.5rem' }}>
            <h3 style={{ fontSize: '1.75rem', textTransform: 'uppercase', marginBottom: '1rem' }}>
              Frequently Asked Questions
            </h3>
            <div className="form-stack">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className="card" style={{ padding: '1rem 1.25rem' }}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                      style={{
                        width: '100%',
                        background: 'transparent',
                        border: 0,
                        padding: 0,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '1rem',
                        textAlign: 'left',
                        font: 'inherit',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        size={18}
                        aria-hidden="true"
                        style={{
                          transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                          transition: 'transform 0.2s ease',
                          flexShrink: 0,
                        }}
                      />
                    </button>
                    {isOpen && (
                      <p style={{ margin: '0.75rem 0 0', color: 'var(--text-muted)', fontSize: '0.94rem' }}>
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* PAGE 5: Agency Statement Footer */}
      <footer className="site-footer">
        <div className="container">
          <div className="footer-cta-band">
            <div>
              <span className="badge badge-accent">Ready to Launch?</span>
              <h2 className="story-title" style={{ color: '#ffffff', marginBottom: '0.35rem' }}>
                Build Your School&apos;s Flagship Digital Campus
              </h2>
              <p style={{ margin: 0, color: '#a1a1aa' }}>
                Contact our onboarding team to generate your School ID and Admin credentials.
              </p>
            </div>
            <Link to="/contact" className="btn btn-accent">
              Contact Onboarding Team <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>

          <div className="footer-grid">
            <div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', fontWeight: 800, textTransform: 'uppercase' }}>
                EduCampus Studio
              </div>
              <p style={{ color: '#a1a1aa', fontSize: '0.9rem', marginTop: '0.6rem' }}>
                All-India multi-tenant School Management SaaS with customizable white-label websites,
                strict tenant isolation, and Google Play compliant Android apps.
              </p>
            </div>
            <div>
              <h2 style={{ fontSize: '1rem', textTransform: 'uppercase', marginTop: 0 }}>Platform</h2>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '0.45rem', fontSize: '0.9rem' }}>
                <li><a href="#page-1-overview">Application Overview</a></li>
                <li><a href="#how-it-works">4-Step Onboarding</a></li>
                <li><a href="#benefits">School Benefits</a></li>
                <li><a href="#partners">Connected Clients</a></li>
              </ul>
            </div>
            <div>
              <h2 style={{ fontSize: '1rem', textTransform: 'uppercase', marginTop: 0 }}>Get Started</h2>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '0.45rem', fontSize: '0.9rem' }}>
                <li><Link to="/contact">Contact / Request School ID</Link></li>
                <li><Link to="/login">School Portal Login</Link></li>
                <li><Link to="/platform-admin">Platform Owner Console</Link></li>
              </ul>
            </div>
            <div>
              <h2 style={{ fontSize: '1rem', textTransform: 'uppercase', marginTop: 0 }}>SEO &amp; AI Discovery</h2>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '0.45rem', fontSize: '0.9rem' }}>
                <li><a href="/sitemap.xml">XML Sitemap</a></li>
                <li><a href="/robots.txt">Robots Policy</a></li>
                <li><a href="/llms.txt">AI / LLM Index (llms.txt)</a></li>
              </ul>
            </div>
          </div>

          <div
            style={{
              marginTop: '2.5rem',
              paddingTop: '1.25rem',
              borderTop: '1px solid #27272a',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              gap: '1rem',
              fontSize: '0.84rem',
              color: '#a1a1aa',
            }}
          >
            <span>© {new Date().getFullYear()} EduCampus India SaaS. Serving schools across India.</span>
            <span>Strict Tenant Isolation • SEO • GEO • AIO • AEO • SXO Ready</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
