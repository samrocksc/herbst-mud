import type { ReactNode } from "react";

type PageContainerProps = Readonly<{
  children: ReactNode
  className?: string
  fullWidth?: boolean
  /** narrow (640px) for forms; wide (1400px default) for lists. */
  size?: "narrow" | "wide"
}>

/**
 * Responsive page wrapper used on every management page.
 * Mobile: tight padding, no max-width constraint.
 * Desktop: comfortable padding with optional max-width.
 * Design contract: docs/design/admin-page-container.md — the `size` prop is
 * the only extension point for new page archetypes; routes must not
 * hand-roll max-width wrappers.
 */
export function PageContainer({ children, className = "", fullWidth = false, size = "wide" }: PageContainerProps) {
  return (
    <div
      className={[
        "min-h-full bg-surface mx-auto",
        // Safe-area insets so the fixed top/bottom ribbons never overlay
        // content (design: docs/design/admin-page-container.md).
        "px-3 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-6 lg:px-8 lg:pt-8 lg:pb-8",
        fullWidth ? "" : size === "narrow" ? "max-w-[640px]" : "max-w-[1400px]",
        className,
      ].join(" ")}
    >
      {children}
    </div>
  );
}
