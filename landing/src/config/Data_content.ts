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

export interface ContentSectionBlock {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

/**
 * SINGLE FILE TO EDIT ALL WEBSITE CONTENT (Home + Features + About + Contact + Privacy + Terms + Delete Account + 404).
 *
 * Production Checklist:
 * 1. Update brandName, legalEntityName, brandLogo, siteUrl, contactEmail, supportEmail, privacyEmail, officeAddress.
 * 2. Place real screenshots/logos inside landing/public/images/ and set src / logoUrl.
 * 3. Replace placeholder partner stats ("0+", "0+ yrs") and placeholder partner items with verified production values.
 * 4. Review legal effective dates and sections in pages.privacy, pages.terms, and pages.deleteAccount.
 */
export const DATA_CONTENT = {
  brandName: "SchoolHub",
  /** PLACEHOLDER legal/company details — replace before production launch */
  legalEntityName: "SchoolHub Technologies (Placeholder Legal Entity)",
  officeAddress: "Example City, India (Update in Data_content.ts)",
  /** Set to { src: "/images/brand-logo.png", alt: "SchoolHub logo", width: 28, height: 28 } when ready */
  brandLogo: null as MediaAsset | null,
  tagline: "School management, beautifully simple.",
  shortAnswer:
    "SchoolHub is a multi-school management platform. Admins use the web app, and teachers, students, parents, guards and drivers use the mobile app.",
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL || "https://schoolhub.example",
  contactEmail: "hello@schoolhub.example",
  privacyEmail: "privacy@schoolhub.example",
  supportEmail: "support@schoolhub.example",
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
    href: "/contact",
  },

  navLinks: [
    { label: "How it works", href: "/#how" },
    { label: "Features", href: "/features" },
    { label: "Benefits", href: "/#why" },
    { label: "About", href: "/about" },
  ] satisfies NavLink[],

  /** Section 1 (Home): What the application does */
  hero: {
    headline: "School management, beautifully simple.",
    lead: "SchoolHub is one calm app for attendance, homework, results, fees and transport, for every school, teacher, parent and student.",
    secondaryCtaLabel: "See how it works",
    secondaryCtaHref: "/#how",
    /** Replace null with real product screenshot metadata inside landing/public/images/ */
    webAdminPreview: null as MediaAsset | null,
    mobileAppPreview: null as MediaAsset | null,
  },

  /** Section 2 (Home): Four easy steps */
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

  /** Section 3 (Home): Benefits & smooth daily workflow */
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

  /** Section 4 (Home): Total clients + years of expertise shown ABOVE the moving partner logos */
  partners: {
    heading: "Schools that run on SchoolHub.",
    screenReaderSummary: "Partner schools using SchoolHub appear here.",
    /** PLACEHOLDER METRICS: update "value" and "label" with verified production numbers */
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
    /** PLACEHOLDER PARTNER TILES: replace with real school names & optional logoUrl */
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

  /** Section 5 (Shared Footer): FAQs synced automatically with FAQPage JSON-LD */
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
        { label: "Features", href: "/features" },
        { label: "Benefits", href: "/#why" },
        { label: "Schools", href: "/#partners" },
      ],
    },
    {
      heading: "Company",
      links: [
        { label: "About", href: "/about" },
        { label: "Contact", href: "/contact" },
      ],
    },
    {
      heading: "Legal",
      links: [
        { label: "Privacy policy", href: "/privacy" },
        { label: "Terms of use", href: "/terms" },
        { label: "Delete my account", href: "/delete-account" },
      ],
    },
  ] satisfies FooterColumn[],

  /** Inner Pages (ALL placeholder copy lives here for one-file editing before launch) */
  pages: {
    features: {
      seoTitle: "Features — SchoolHub",
      seoDescription:
        "Explore what every role does in SchoolHub: mark attendance, share homework, collect fees, run transport, and manage classes from web and Android.",
      headline: "Everything a school needs to run smoothly.",
      shortAnswer:
        "SchoolHub connects school admins on the web with teachers, parents, students, guards and drivers on Android under one private account per school.",
      sections: [
        {
          heading: "For school administrators on the web",
          paragraphs: [
            "Set up academic years, classes, sections, subjects and timetables from one workspace, and update your school’s own website text and photos.",
          ],
          bullets: [
            "Admit students, approve transfers and manage staff roles",
            "Create fee structures, track dues and record cash or online receipts",
            "Control student login access by class and review security audit logs",
          ],
        },
        {
          heading: "For teachers, parents, students, guards and drivers",
          paragraphs: [
            "Each person signs in with their ID, password and verification code, then switches between roles or children with one tap.",
          ],
          bullets: [
            "Mark attendance, assign homework and publish exam marks",
            "View timetables, pay fees online and download instant receipts",
            "Track bus trips and record campus gate check-ins safely",
          ],
        },
      ] satisfies ContentSectionBlock[],
      faqs: [
        {
          question: "Do school admins use the Android app?",
          answer:
            "No. School administration runs on the web app, while teachers, parents, students, guards and drivers use Android and the web portal.",
        },
        {
          question: "Can younger students log in directly?",
          answer:
            "Schools control login eligibility per class so younger grades remain parent-managed while older classes require OTP activation.",
        },
      ] satisfies FaqItem[],
    },

    about: {
      seoTitle: "About SchoolHub — Built for calm schools",
      seoDescription:
        "Learn why SchoolHub builds calm, private multi-school software for administrators, teachers, parents, students, guards and drivers.",
      headline: "Software that keeps schools calm.",
      shortAnswer:
        "SchoolHub builds multi-tenant software that keeps every school’s data private while putting attendance, homework, results, fees and transport in one place.",
      /** PLACEHOLDER COPY — update mission, story, and team details before launch */
      sections: [
        {
          heading: "Why we built SchoolHub",
          paragraphs: [
            "Schools often juggle paper registers, scattered chat groups and slow spreadsheets just to share basic updates with parents.",
            "We designed SchoolHub so every daily task—taking attendance, sharing homework, collecting fees and checking bus routes—feels immediate and clear.",
          ],
        },
        {
          heading: "How schools stay private",
          paragraphs: [
            "Every school runs in its own isolated tenant boundary. Teachers, parents and students only ever see records belonging to their school and role.",
            "Placeholder company note: Replace this section with your verified founding story, leadership team details and registered office address in Data_content.ts.",
          ],
        },
      ] satisfies ContentSectionBlock[],
      faqs: [
        {
          question: "How does a new school get started?",
          answer:
            "Submit your school details on our Contact page. Our onboarding team verifies your school, provisions your isolated workspace and shares your admin sign-in.",
        },
        {
          question: "Does SchoolHub show ads or sell student data?",
          answer:
            "No. SchoolHub never includes advertising SDKs or third-party ad trackers, and school records remain strictly under the school’s control.",
        },
      ] satisfies FaqItem[],
    },

    contact: {
      seoTitle: "Request a demo — Contact SchoolHub",
      seoDescription:
        "Contact SchoolHub to request a live demo for your school and get your isolated admin workspace, custom school page and Android app.",
      headline: "Request a demo for your school.",
      shortAnswer:
        "Tell us a little about your school and our team will reach out to schedule a walkthrough, verify your school details and set up your admin access.",
      /** PLACEHOLDER CONTACT DETAILS — update email and support hours before launch */
      responseTimeNote:
        "Placeholder notice: Replace response hours and contact address in Data_content.ts before going live.",
      submitLabel: "Request a demo",
      successHeadline: "Request received.",
      successBody:
        "Thank you. Our onboarding team has received your school details and will contact you shortly.",
      faqs: [
        {
          question: "What happens after I submit the demo form?",
          answer:
            "Our onboarding team reviews your school request, contacts your principal or administrator to verify details, and provisions your school ID and login.",
        },
        {
          question: "Is any form data saved in my browser?",
          answer:
            "No. Your demo request is sent directly over a secure connection and is not stored in browser storage.",
        },
      ] satisfies FaqItem[],
    },

    privacy: {
      seoTitle: "Privacy policy — SchoolHub",
      seoDescription:
        "Read how SchoolHub handles school, parent, student and staff data with strict tenant isolation and zero third-party ad tracking.",
      headline: "Privacy policy.",
      shortAnswer:
        "SchoolHub collects only the information needed to run your school’s attendance, academics, fee receipts and campus transport, without ad tracking or cross-school sharing.",
      effectiveDate: "Placeholder date — update before launch (e.g., December 6, 2026)",
      /** PLACEHOLDER LEGAL TEXT — have your legal counsel review and update in Data_content.ts */
      sections: [
        {
          heading: "1. Information schools and users provide",
          paragraphs: [
            "Schools provide administrative, teacher, parent, student and transport staff records so authorized users can sign in and access their school workspace.",
            "When parents pay fees online, payment confirmation is verified securely and only payment references and receipts are stored—card or UPI credentials are never stored by SchoolHub.",
          ],
        },
        {
          heading: "2. How information is separated and used",
          paragraphs: [
            "Every record is scoped strictly to one school ID. Users see only the information permitted by their role, and one school can never view or modify another school’s records.",
          ],
          bullets: [
            "No advertising networks, third-party behavioral analytics or data brokers",
            "Encrypted transport over HTTPS and hashed passwords and one-time codes",
            "Security audit logs for sensitive administrative actions",
          ],
        },
        {
          heading: "3. Children’s privacy and parent controls",
          paragraphs: [
            "Student access is controlled by each participating school. Younger classes remain parent-managed, and eligible students activate accounts only after guardian/school approval.",
          ],
        },
        {
          heading: "4. Contact for privacy questions",
          paragraphs: [
            "Placeholder note: Update this contact email and legal entity name in Data_content.ts. Reach our privacy team at privacy@schoolhub.example.",
          ],
        },
      ] satisfies ContentSectionBlock[],
      faqs: [
        {
          question: "Does SchoolHub share data with advertisers?",
          answer:
            "No. SchoolHub does not use advertising SDKs or sell student, parent or teacher information to third parties.",
        },
        {
          question: "Can another school see our students or fee records?",
          answer:
            "No. Every query on our servers is isolated by school ID and verified role context.",
        },
      ] satisfies FaqItem[],
    },

    terms: {
      seoTitle: "Terms of use — SchoolHub",
      seoDescription:
        "Read the placeholder terms of use governing school workspaces, authorized accounts, acceptable use and subscriptions on SchoolHub.",
      headline: "Terms of use.",
      shortAnswer:
        "These placeholder terms explain how participating schools and their authorized staff, parents and students may access SchoolHub web and Android services.",
      effectiveDate: "Placeholder date — update before launch (e.g., December 6, 2026)",
      /** PLACEHOLDER LEGAL TEXT — review with legal counsel before launch */
      sections: [
        {
          heading: "1. Authorized school accounts",
          paragraphs: [
            "Accounts are issued to participating schools and their authorized administrators, teachers, students, parents, guards and drivers. Keep your password and verification codes private.",
          ],
        },
        {
          heading: "2. School responsibilities and data accuracy",
          paragraphs: [
            "Each participating school controls its own student rosters, class permissions, branding text and fee schedules, and is responsible for the accuracy of records it enters.",
          ],
        },
        {
          heading: "3. Subscriptions, limits and service access",
          paragraphs: [
            "School workspaces operate under active subscription plans and limits assigned by the platform operator. Accounts may be limited or suspended if a subscription expires or security rules are violated.",
          ],
        },
        {
          heading: "4. Acceptable use and changes",
          paragraphs: [
            "Users must not attempt unauthorized access to other schools, bypass verification controls or disrupt platform availability. Placeholder note: Add your governing jurisdiction and arbitration terms in Data_content.ts before launch.",
          ],
        },
      ] satisfies ContentSectionBlock[],
      faqs: [
        {
          question: "Who manages accounts inside a school?",
          answer:
            "Your school’s designated administrator manages onboarding, staff roles, class login eligibility and student transfers inside your school’s workspace.",
        },
      ] satisfies FaqItem[],
    },

    deleteAccount: {
      seoTitle: "Delete my account — SchoolHub",
      seoDescription:
        "Instructions for parents, students, teachers, guards and drivers to request account deletion and review school data retention timelines.",
      headline: "Delete my account.",
      shortAnswer:
        "Teachers, parents, students, guards and drivers can request account deletion through their school administrator or by contacting our privacy team.",
      /** PLACEHOLDER RETENTION DETAILS — align with school & legal counsel before Play submission */
      sections: [
        {
          heading: "How to request account deletion",
          paragraphs: [
            "Because SchoolHub accounts are provisioned by your participating school, requests are verified against your registered email, phone number and School Code.",
          ],
          bullets: [
            "In the Android app: open Account & Privacy Settings -> Request Account Deletion.",
            "Without logging in: email privacy@schoolhub.example from your registered address with your full name, role and School Code.",
          ],
        },
        {
          heading: "What is deleted vs. retained for legal records",
          paragraphs: [
            "Placeholder retention timeline (update after legal review): Verified mobile credentials, active session tokens, notification device tokens and profile photos are removed within 30 days.",
            "Statutory school records—such as issued fee payment receipts, official attendance registers and security audit logs—are retained under your school’s legal and accounting obligations.",
          ],
        },
      ] satisfies ContentSectionBlock[],
      faqs: [
        {
          question: "How long does account deletion take?",
          answer:
            "Once your school and identity are verified, login credentials and device tokens are deactivated and deleted within 30 days under our placeholder policy.",
        },
      ] satisfies FaqItem[],
    },

    notFound: {
      headline: "The page you’re looking for can’t be found.",
      description:
        "Check the web address or choose one of the links below to return to SchoolHub.",
      homeLinkLabel: "Back to home",
    },
  },

  locales: {
    defaultLocale: "en",
    supported: ["en", "hi"] as const,
  },
} as const;
