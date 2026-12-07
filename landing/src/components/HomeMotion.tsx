"use client";

import { useEffect } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

gsap.registerPlugin(ScrollTrigger);

export function HomeMotion() {
  useEffect(() => {
    const rmQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (rmQuery.matches) {
      document.documentElement.classList.add("rm");
      return;
    }

    const isCoarsePointer = window.matchMedia("(pointer: coarse)").matches;
    const isNarrowViewport = window.matchMedia("(max-width: 700px)").matches;
    let lenis: Lenis | null = null;
    let tickerCallback: ((time: number) => void) | null = null;

    // Desktop wheel gets Lenis smooth scroll synced with ScrollTrigger;
    // touch devices keep native momentum scrolling without hijacking touch.
    if (!isCoarsePointer) {
      lenis = new Lenis({ lerp: 0.09 });
      lenis.on("scroll", ScrollTrigger.update);
      tickerCallback = (time: number) => {
        lenis?.raf(time * 1000);
      };
      gsap.ticker.add(tickerCallback);
      gsap.ticker.lagSmoothing(0);
    }

    const onAnchorClick = (event: Event) => {
      const targetLink = event.currentTarget as HTMLAnchorElement;
      const href = targetLink.getAttribute("href") || "";
      const hashIndex = href.indexOf("#");
      if (hashIndex === -1) return;
      const hash = href.slice(hashIndex);
      if (hash.length <= 1) return;
      const targetEl = document.querySelector(hash);
      if (targetEl && lenis) {
        event.preventDefault();
        lenis.scrollTo(targetEl as HTMLElement, { offset: 0 });
      }
    };

    const anchorNodes = Array.from(
      document.querySelectorAll<HTMLAnchorElement>('a[href^="#"], a[href^="/#"]')
    );
    anchorNodes.forEach((node) => node.addEventListener("click", onAnchorClick));

    const marqEl = document.querySelector<HTMLElement>(".marq");
    let marqueeTween: gsap.core.Tween | null = null;
    const pauseMarquee = () => marqueeTween?.pause();
    const playMarquee = () => marqueeTween?.play();

    const ctx = gsap.context(() => {
      // 1. Hero entrance + Vision Pro pin/scale/glide
      gsap.from(".hero-in > *", {
        y: 36,
        opacity: 0,
        duration: 1.1,
        stagger: 0.14,
        ease: "power3.out",
      });

      const heroTimeline = gsap.timeline({
        scrollTrigger: {
          trigger: "#hero",
          start: "top top",
          end: isNarrowViewport ? "+=65%" : "+=110%",
          scrub: 0.6,
          pin: true,
        },
      });

      heroTimeline
        .to(".hero-in", { y: -70, opacity: 0, scale: 0.94 }, 0)
        .fromTo(
          ".win, .win-media",
          {
            scale: 0.72,
            y: "30vh",
            rotateX: isNarrowViewport ? 0 : 24,
            transformPerspective: isNarrowViewport ? 0 : 1200,
          },
          { scale: 1, y: "-18vh", rotateX: 0 },
          0
        );

      if (!isNarrowViewport) {
        heroTimeline.fromTo(
          ".phone",
          { y: "45vh", x: 70, opacity: 0 },
          { y: "-16vh", x: 0, opacity: 1 },
          0.15
        );
      }

      // 2. Pinned 4-step walkthrough + progress bar
      const steps = gsap.utils.toArray<HTMLElement>(".step");
      const howTimeline = gsap.timeline({
        scrollTrigger: {
          trigger: "#how",
          start: "top top",
          end: `+=${steps.length * (isNarrowViewport ? 55 : 85)}%`,
          scrub: 0.5,
          pin: true,
        },
      });

      howTimeline.fromTo(
        ".bar i",
        { scaleX: 0 },
        { scaleX: 1, ease: "none", duration: Math.max(steps.length - 1, 1) },
        0
      );

      steps.forEach((step, index) => {
        if (index > 0) {
          howTimeline
            .to(steps[index - 1], { opacity: 0, y: -50, duration: 0.4 }, index - 0.45)
            .fromTo(step, { opacity: 0, y: 60 }, { opacity: 1, y: 0, duration: 0.4 }, index - 0.2);
        }
      });

      // 3. Benefits statement word-by-word brighten + 4 cards entrance
      gsap.fromTo(
        ".reveal span",
        { opacity: 0.16 },
        {
          opacity: 1,
          stagger: 0.1,
          ease: "none",
          scrollTrigger: {
            trigger: ".reveal",
            start: "top 82%",
            end: "bottom 45%",
            scrub: true,
          },
        }
      );

      gsap.from(".card", {
        y: 50,
        opacity: 0,
        stagger: 0.12,
        duration: 0.9,
        ease: "power3.out",
        scrollTrigger: {
          trigger: ".cards",
          start: "top 85%",
          once: true,
        },
      });

      // 4. Partners infinite marquee track (-50% seamless loop, pause on hover)
      marqueeTween = gsap.to("#track", {
        xPercent: -50,
        ease: "none",
        duration: 32,
        repeat: -1,
      });

      marqEl?.addEventListener("mouseenter", pauseMarquee);
      marqEl?.addEventListener("mouseleave", playMarquee);
    });

    return () => {
      anchorNodes.forEach((node) => node.removeEventListener("click", onAnchorClick));
      marqEl?.removeEventListener("mouseenter", pauseMarquee);
      marqEl?.removeEventListener("mouseleave", playMarquee);
      ctx.revert();
      if (tickerCallback) {
        gsap.ticker.remove(tickerCallback);
      }
      lenis?.destroy();
    };
  }, []);

  return null;
}
