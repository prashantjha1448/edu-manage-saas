import Link from "next/link";
import { siteConfig } from "@/config/site";

export function SiteFooter() {
  return (
    <footer className="site-footer" id="contact">
      <div className="wrap">
        <div className="faq">
          <h2 id="faq-heading">Questions, answered.</h2>
          {siteConfig.faqs.map((item) => (
            <details key={item.question}>
              <summary>{item.question}</summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>

        <nav className="fg" aria-label="Footer">
          {siteConfig.footerColumns.map((col) => (
            <div key={col.heading}>
              <h3>{col.heading}</h3>
              <ul>
                {col.links.map((link) => (
                  <li key={`${col.heading}-${link.label}`}>
                    {link.href.startsWith("mailto:") ? (
                      <a href={link.href}>{link.label}</a>
                    ) : (
                      <Link href={link.href}>{link.label}</Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <p className="cp">
          © {siteConfig.copyrightYear} {siteConfig.brandName}. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
