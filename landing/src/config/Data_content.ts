export interface NavLink {
  label: string;
  href: string;
}

export interface FooterColumn {
  heading: string;
  links: NavLink[];
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface StepItem {
  number: string;
  title: string;
  description: string;
}

export interface BenefitCardItem {
  title: string;
  description: string;
}

export interface PartnerStatItem {
  id: string;
  value: string;
  label: string;
  /** Marked true while placeholder values are shown before production launch */
  isPlaceholder?: boolean;
}

export interface PartnerLogoItem {
  id: string;
  badge: string;
  name: string;
  /** Optional path under landing/public/images/ (e.g. "/images/partners/school.png") */
  logoUrl?: string | null;
  /** Marked true until real partner schools/logos are added */
  isPlaceholder?: boolean;
}

export interface MediaAsset {
  /** Place images inside landing/public/images/ and reference as "/images/your-file.png" */
  src: string;
  alt: string;
  width: number;
  height: number;
}

/**
 * SINGLE FILE TO EDIT ALL LANDING PAGE CONTENT (texts, images, logos, stats, steps, benefits, partners, FAQs).
 *
 * How to update for production:
 * 1. Change brandName, brandLogo, siteUrl, contactEmail, or any copy below.
 * 2. Drop real screenshots/logos inside landing/public/images/ and set src / logoUrl (e.g. "/images/dashboard.png").
 * 3. Replace placeholder stats ("0+", "0+ yrs") and placeholder partner items with verified production values.
 * 4. Save this file: dev mode updates live immediately; run `npm --prefix landing run build` for production.
 */
export const DATA_CONTENT = {
  brandName: "SchoolHub",
  /** Set to { src: "/images/brand-logo.png", alt: "SchoolHub logo", width: 28, height: 28 } when ready */
  brandLogo: null as MediaAsset | null,
  tagline: "School management, beautifully simple.",
  shortAnswer:
    "SchoolHub is a multi-school management platform. Admins use the web app, and teachers, students, parents, guards and drivers use the mobile app.",
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL || "https://schoolhub.example",
  contactEmail: "hello@schoolhub.example",
  copyrightYear: 2026,

  seo: {
    homeTitle: "SchoolHub: School management, beautifully simple",
    homeDescription:
      "SchoolHub is a multi-school management platform. Run attendance, homework, results, fees and transport from one calm app on web and mobile.",
    ogTitle: "SchoolHub: school management, beautifully simple",
    ogDescription:
      "Attendance, homework, results, fees and transport in one app for every school role.",
  },

  primaryCta: {
    label: "Request a demo",
    href: "/#contact",
  },

  navLinks: [
    { label: "How it works", href: "/#how" },
    { label: "Benefits", href: "/#why" },
    { label: "Schools", href: "/#partners" },
  ] satisfies NavLink[],

  /** Section 1: What the application does */
  hero: {
    headline: "School management, beautifully simple.",
    lead: "SchoolHub is one calm app for attendance, homework, results, fees and transport, for every school, teacher, parent and student.",
    secondaryCtaLabel: "See how it works",
    secondaryCtaHref: "/#how",
    /** Replace null with real product screenshot metadata inside landing/public/images/ */
    webAdminPreview: null as MediaAsset | null,
    mobileAppPreview: null as MediaAsset | null,
  },

  /** Section 2: Four easy steps */
  howItWorks: {
    heading: "Up and running in four steps.",
    steps: [
      {
        number: "1",
        title: "Add your school.",
        description:
          "Create your school, classes, sections and subjects in minutes.",
      },
      {
        number: "2",
        title: "Invite your people.",
        description:
          "Teachers, students, parents, guards and drivers join with one login each.",
      },
      {
        number: "3",
        title: "Run the day.",
        description:
          "Mark attendance, share homework, enter marks and collect fees from one place.",
      },
      {
        number: "4",
        title: "Stay in sync.",
        description:
          "Parents and students see updates the moment they happen, on their phone.",
      },
    ] satisfies StepItem[],
  },

  /** Section 3: Benefits & smooth daily workflow */
  benefits: {
    revealStatement:
      "One app for the whole school. Less paperwork, fewer phone calls, and everyone knows what is happening today.",
    cards: [
      {
        title: "One login, every role.",
        description:
          "A teacher who is also a parent switches accounts with a tap.",
      },
      {
        title: "Less paperwork.",
        description:
          "Attendance, marks and fee receipts are recorded once and found instantly.",
      },
      {
        title: "Private by design.",
        description:
          "Each school’s data stays separate, and people see only what their role allows.",
      },
      {
        title: "Made for phones.",
        description:
          "Parents, teachers and drivers get everything they need on Android.",
      },
    ] satisfies BenefitCardItem[],
  },

  /** Section 4: Total clients + years of expertise shown ABOVE the moving partner logos */
  partners: {
    heading: "Schools that run on SchoolHub.",
    screenReaderSummary: "Partner schools using SchoolHub appear here.",
    /** PLACEHOLDER METRICS: update "value" and "label" with your real numbers before launch */
    stats: [
      {
        id: "total-clients",
        value: "0+",
        label: "Connected schools",
        isPlaceholder: true,
      },
      {
        id: "years-expertise",
        value: "0+ yrs",
        label: "Years of expertise",
        isPlaceholder: true,
      },
    ] satisfies PartnerStatItem[],
    /** PLACEHOLDER PARTNER TILES: replace with real school names & optional logoUrl before launch */
    items: [
      { id: "sample-a", badge: "A", name: "Partner school", logoUrl: null, isPlaceholder: true },
      { id: "sample-b", badge: "B", name: "Partner school", logoUrl: null, isPlaceholder: true },
      { id: "sample-c", badge: "C", name: "Partner school", logoUrl: null, isPlaceholder: true },
      { id: "sample-d", badge: "D", name: "Partner school", logoUrl: null, isPlaceholder: true },
      { id: "sample-e", badge: "E", name: "Partner school", logoUrl: null, isPlaceholder: true },
      { id: "sample-f", badge: "F", name: "Partner school", logoUrl: null, isPlaceholder: true },
      { id: "sample-g", badge: "G", name: "Partner school", logoUrl: null, isPlaceholder: true },
      { id: "sample-h", badge: "H", name: "Partner school", logoUrl: null, isPlaceholder: true },
    ] satisfies PartnerLogoItem[],
  },

  /** Section 5: Footer FAQ (synced automatically with FAQPage JSON-LD) & links */
  faqs: [
    {
      question: "What is SchoolHub?",
      answer:
        "SchoolHub is a multi-school management platform. Admins use the web app, and teachers, students, parents, guards and drivers use the mobile app.",
    },
    {
      question: "Can one person be both a teacher and a parent?",
      answer:
        "Yes. One login holds every role a person has, and they switch between their teacher account and each child’s account without logging out.",
    },
    {
      question: "Is our school’s data private?",
      answer:
        "Yes. Every school’s data is kept separate, and each person sees only the records their role allows.",
    },
    {
      question: "Can parents pay fees online?",
      answer:
        "Yes. Parents see dues for each child and pay online, and the school receives a receipt for every payment.",
    },
  ] satisfies FaqItem[],

  footerColumns: [
    {
      heading: "SchoolHub",
      links: [
        { label: "How it works", href: "/#how" },
        { label: "Benefits", href: "/#why" },
        { label: "Schools", href: "/#partners" },
      ],
    },
    {
      heading: "Company",
      links: [
        { label: "About", href: "/#main" },
        { label: "Contact", href: "mailto:hello@schoolhub.example" },
      ],
    },
    {
      heading: "Legal",
      links: [
        { label: "Privacy policy", href: "/#contact" },
        { label: "Terms of use", href: "/#contact" },
        { label: "Delete my account", href: "/#contact" },
      ],
    },
  ] satisfies FooterColumn[],

  locales: {
    defaultLocale: "en",
    supported: ["en", "hi"] as const,
  },
} as const;
