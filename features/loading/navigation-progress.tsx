"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

export function NavigationProgress() {
  const pathname = usePathname();
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return null;
  return <PublicNavigationProgress pathname={pathname} />;
}

function PublicNavigationProgress({ pathname }: { pathname: string }) {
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
    let watchdog: number | undefined;
    const finish = () => { setActive(false); setProgress(0); if (watchdog) clearTimeout(watchdog); };
    const start = () => {
      setActive(true); setProgress(12);
      if (watchdog) clearTimeout(watchdog);
      // Only recover a navigation that never produces a route update; this does not report completion.
      watchdog = window.setTimeout(finish, 30000);
    };
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin === location.origin && (url.pathname !== location.pathname || url.search !== location.search)) start();
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("app:navigation-start", start);
    window.addEventListener("popstate", start);
    return () => { document.removeEventListener("click", onClick, true); window.removeEventListener("app:navigation-start", start); window.removeEventListener("popstate", start); if (watchdog) clearTimeout(watchdog); };
  }, []);
  return <div className={`navigation-progress${active ? " is-active" : ""}`} aria-hidden="true"><span style={{ transform: `scaleX(${progress / 100})` }} /></div>;
}
