"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string; count?: number };

/** Side menu links on navy; the current page is shown as a lighter pill. */
export function NavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname() ?? "/";
  // Home is "/en" or "/ar": only exact match. Other sections also match their sub-pages; the
  // longest match wins ("/en/attendance/check" is its own entry, not "/en/attendance").
  const matches = items.filter(({ href }) => pathname === href || (href.split("/").length > 2 && pathname.startsWith(`${href}/`)));
  const current = matches.sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const active = item.href === current;
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`block rounded-full px-4 py-2 text-sm transition-colors ${
                active ? "bg-white/15 font-medium text-white" : "text-white/80 hover:bg-white/10 hover:text-white"
              }`}
            >
              {item.label}
              {!!item.count && (
                <span data-testid="alert-count" className="ms-2 rounded-full bg-nvs-red px-2 py-0.5 text-xs font-medium text-white">
                  {item.count}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
