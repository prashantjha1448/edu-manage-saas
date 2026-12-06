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

export interface PartnerPlaceholder {
  id: string;
  badge: string;
  name: string;
  /** Clearly marked placeholder until real partner logos/names exist */
  isPlaceholder: true;
}

export interface MediaAsset {
  src: string;
  alt: string;
  width: number;
  height: number;
}

/**
 * Single source of truth for brand identity, copy, navigation, footer links,
 * FAQ content (shared cleanly between visible UI and FAQPage JSON-LD),
 * placeholder partner tiles, and product screenshot slots.
 */
export const siteConfig = {
  brandName: "SchoolHub",
  tagline: "School management, beautifully simple.",
  shortAnswer:
    "SchoolHub is a multi-school management platform. Admins use the web app, and teachers, students, parents, guards and drivers use the mobile app.",
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL || "https://schoolhub.example",
  contactEmail: "hello@schoolhub.example",
  copyrightYear: 2026,
  primaryCta: {
    label: "Request a demo",
    href: "/#contact",
  },
  navLinks: [
    { label: "How it works", href: "/#how" },
    { label: "Benefits", href: "/#why" },
    { label: "Schools", href: "/#partners" },
  ] satisfies NavLink[],
  hero: {
    headline: "School management, beautifully simple.",
    lead: "SchoolHub is one calm app for attendance, homework, results, fees and transport, for every school, teacher, parent and student.",
    secondaryCtaLabel: "See how it works",
    secondaryCtaHref: "/#how",
  },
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
  partners: {
    heading: "Schools that run on SchoolHub.",
    screenReaderSummary: "Partner schools using SchoolHub appear here.",
    /** PLACEHOLDER partner tiles until verified partner schools and logos are added */
    placeholders: [
      { id: "sample-a", badge: "A", name: "Partner school", isPlaceholder: true },
      { id: "sample-b", badge: "B", name: "Partner school", isPlaceholder: true },
      { id: "sample-c", badge: "C", name: "Partner school", isPlaceholder: true },
      { id: "sample-d", badge: "D", name: "Partner school", isPlaceholder: true },
      { id: "sample-e", badge: "E", name: "Partner school", isPlaceholder: true },
      { id: "sample-f", badge: "F", name: "Partner school", isPlaceholder: true },
      { id: "sample-g", badge: "G", name: "Partner school", isPlaceholder: true },
      { id: "sample-h", badge: "H", name: "Partner school", isPlaceholder: true },
    ] satisfies PartnerPlaceholder[],
  },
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
  mediaSlots: {
    /** Replace null with real product screenshot metadata later through this single data file */
    webAdminPreview: null as MediaAsset | null,
    mobileAppPreview: null as MediaAsset | null,
  },
  locales: {
    defaultLocale: "en",
    supported: ["en", "hi"] as const,
  },
} as const;
