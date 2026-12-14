"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Same page in the other language: swaps the first path segment (/en/... <-> /ar/...). */
export function LanguageSwitch({
  label,
  target,
  className = "rounded-full border border-nvs-blue px-4 py-1 text-sm",
}: {
  label: string;
  target: "en" | "ar";
  className?: string;
}) {
  const pathname = usePathname() ?? "/";
  const rest = pathname.split("/").slice(2).join("/");
  return (
    <Link href={`/${target}${rest ? `/${rest}` : ""}`} className={className}>
      {label}
    </Link>
  );
}
