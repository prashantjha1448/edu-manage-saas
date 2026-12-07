import { DATA_CONTENT } from "@/config/Data_content";

export const dynamic = "force-static";

export function GET() {
  const faqLines = DATA_CONTENT.faqs
    .map((faq) => `- **${faq.question}** ${faq.answer}`)
    .join("\n");

  const body = `# ${DATA_CONTENT.brandName}

> ${DATA_CONTENT.shortAnswer}

## What ${DATA_CONTENT.brandName} does
- Runs daily school workflows across attendance, homework, results, online fees, and bus transport.
- Keeps each school's records strictly separated so schools cannot view or edit another school's data.
- Supports multiple roles under one login (for example, a teacher who is also a parent can switch between their teacher account and each child's account without logging out).

## Roles and platforms
- **School Admin**: Desktop web application (\`Web\`).
- **Teacher, Student, Parent, Guard, Driver**: Mobile application (\`Android\`) and web portal.

## Answers to common questions
${faqLines}

## Public routes
- Home: /
- Features: /features
- About: /about
- Contact / Request a demo: /contact
- Privacy policy: /privacy
- Terms of use: /terms
- Delete my account: /delete-account
- Sitemap: /sitemap.xml
- Robots: /robots.txt
`;

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}
