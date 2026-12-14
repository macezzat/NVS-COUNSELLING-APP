"use client";

import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

/** Phones: the side menu folds into a button in the navy top bar. */
export function MobileMenu({ label, closeLabel, children }: { label: string; closeLabel: string; children: ReactNode }) {
  const pathname = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);
  // Closed again as soon as the page changes.
  const open = openOn !== null && openOn === pathname;
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="mobile-menu"
        onClick={() => setOpenOn(open ? null : pathname)}
        className="rounded-full border border-white/60 px-4 py-1 text-sm text-white"
      >
        {open ? closeLabel : label}
      </button>
      {open && (
        <div id="mobile-menu" className="absolute inset-x-0 top-full z-20 bg-nvs-blue px-4 pb-4 shadow-lg">
          {children}
        </div>
      )}
    </>
  );
}
