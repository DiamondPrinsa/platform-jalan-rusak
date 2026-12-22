"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;
  const [active, setActive] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!active) return;
    setProgress(100);
    const done = window.setTimeout(() => { setActive(false); setProgress(0); }, 180);
    return () => window.clearTimeout(done);
  }, [routeKey]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname && url.search === window.location.search) return;
      setActive(true);
      setProgress(10);
      const safety = window.setTimeout(() => { setProgress(100); window.setTimeout(() => { setActive(false); setProgress(0); }, 180); }, 8000);
      window.addEventListener("popstate", () => window.clearTimeout(safety), { once: true });
    }
    function onPopState() { setActive(true); setProgress(10); }
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState);
    return () => { document.removeEventListener("click", onClick, true); window.removeEventListener("popstate", onPopState); };
  }, []);

  return <div className={`navigation-progress${active ? " is-active" : ""}`} aria-hidden="true"><span style={{ transform: `scaleX(${progress / 100})` }} /></div>;
}
