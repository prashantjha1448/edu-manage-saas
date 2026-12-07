"use client";

import { useEffect, useId, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { DATA_CONTENT } from "@/config/Data_content";

export function SiteHeader() {
  const [hidden, setHidden] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const popoverId = useId();

  useEffect(() => {
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (reducedMotion) {
      return;
    }

    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      setHidden(y > lastY && y > 160 && !menuOpen);
      lastY = y;
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [menuOpen]);

  useEffect(() => {
    const el = document.getElementById(popoverId);
    if (!el) return;

    const onToggle = (event: Event) => {
      const toggleEvent = event as ToggleEvent;
      setMenuOpen(toggleEvent.newState === "open");
    };

    el.addEventListener("toggle", onToggle);
    return () => el.removeEventListener("toggle", onToggle);
  }, [popoverId]);

  const closePopover = () => {
    const el = document.getElementById(popoverId) as
      | (HTMLElement & { hidePopover?: () => void })
      | null;
    if (el && typeof el.hidePopover === "function") {
      try {
        el.hidePopover();
      } catch {
        // Ignore if already closed
      }
    }
  };

  return (
    <header className={`site-header${hidden ? " hide" : ""}`}>
      <nav className="nav-in" aria-label="Primary">
        <Link className="brand" href="/">
          {DATA_CONTENT.brandLogo && (
            <Image
              className="brand-logo"
              src={DATA_CONTENT.brandLogo.src}
              alt={DATA_CONTENT.brandLogo.alt}
              width={DATA_CONTENT.brandLogo.width}
              height={DATA_CONTENT.brandLogo.height}
            />
          )}
          <span>{DATA_CONTENT.brandName}</span>
        </Link>

        <ul className="nav-links">
          {DATA_CONTENT.navLinks.map((item) => (
            <li key={item.href}>
              <Link className="nav-link" href={item.href}>
                {item.label}
              </Link>
            </li>
          ))}
        </ul>

        <div className="nav-actions">
          <button
            type="button"
            className="menu-btn"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            aria-controls={popoverId}
            popoverTarget={popoverId}
            popoverTargetAction="toggle"
          >
            {menuOpen ? (
              <X size={18} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Menu size={18} strokeWidth={2} aria-hidden="true" />
            )}
          </button>

          <div
            id={popoverId}
            popover="auto"
            className="mobile-menu"
            aria-label="Mobile navigation"
          >
            <ul className="mobile-menu-list">
              {DATA_CONTENT.navLinks.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} onClick={closePopover}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <Link className="btn s" href={DATA_CONTENT.primaryCta.href}>
            {DATA_CONTENT.primaryCta.label}
          </Link>
        </div>
      </nav>
    </header>
  );
}
