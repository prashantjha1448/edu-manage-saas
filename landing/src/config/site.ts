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

export interface PartnerPlaceholder {
  id: string;
  badge: string;
  name: string;
  /** Clearly marked placeholder until real partner logos/names exist */
  isPlaceholder: true;
}

/**
 * Single source of truth for brand identity, navigation, footer links,
 * FAQ content (shared cleanly between visible UI and FAQPage JSON-LD),
 * and placeholder partner tiles. Change brandName/siteUrl in this file only.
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
  /** Replace these placeholder tiles through this single data file when real school partners onboard */
  partnerPlaceholders: [
    { id: "sample-a", badge: "A", name: "Partner school", isPlaceholder: true },
    { id: "sample-b", badge: "B", name: "Partner school", isPlaceholder: true },
    { id: "sample-c", badge: "C", name: "Partner school", isPlaceholder: true },
    { id: "sample-d", badge: "D", name: "Partner school", isPlaceholder: true },
    { id: "sample-e", badge: "E", name: "Partner school", isPlaceholder: true },
    { id: "sample-f", badge: "F", name: "Partner school", isPlaceholder: true },
    { id: "sample-g", badge: "G", name: "Partner school", isPlaceholder: true },
    { id: "sample-h", badge: "H", name: "Partner school", isPlaceholder: true },
  ] satisfies PartnerPlaceholder[],
  mediaSlots: {
    /** Replace null with real product screenshot/video path later through this single data file */
    webAdminPreview: null as { src: string; alt: string; width: number; height: number } | null,
    mobileAppPreview: null as { src: string; alt: string; width: number; height: number } | null,
  },
  locales: {
    defaultLocale: "en",
    supported: ["en", "hi"] as const,
  },
} as const;
