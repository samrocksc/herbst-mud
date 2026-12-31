import { useEffect, useState } from "react";

/** Tailwind `lg` breakpoint — the map builder's desktop/mobile viewport split. */
const DESKTOP_QUERY = "(min-width: 1024px)";

const getDesktopMediaQuery = (): MediaQueryList | undefined =>
  typeof window.matchMedia === "function" ? window.matchMedia(DESKTOP_QUERY) : undefined;

/**
 * TASK-029 mobile-first room editing: tracks the Tailwind `lg` breakpoint
 * (1024px). Without a DOM media-query implementation (SSR, bare jsdom) the
 * desktop flow is the safe default — the detail panel keeps working.
 */
export function useIsDesktopViewport(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(
    () => getDesktopMediaQuery()?.matches ?? true,
  );

  useEffect(() => {
    const mql = getDesktopMediaQuery();
    if (!mql) return;
    const handleChange = (event: MediaQueryListEvent): void => {
      setIsDesktop(event.matches);
    };
    setIsDesktop(mql.matches);
    mql.addEventListener("change", handleChange);
    return () => mql.removeEventListener("change", handleChange);
  }, []);

  return isDesktop;
}
