"use client";

export function PrintButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="no-print rounded-full bg-nvs-blue px-5 py-2 text-white"
    >
      {label}
    </button>
  );
}
