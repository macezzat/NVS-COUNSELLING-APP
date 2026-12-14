import Image from "next/image";

/**
 * Header for every printed A4 form.
 * TEMPORARY: shows the official horizontal logo only. The official internal letterhead
 * (nvs-branding skill, assets/nvs-internal-letterhead.docx) must replace this as one
 * exact rendered image; it must not be rebuilt by hand. See docs/BUILD PLAN.md.
 */
export function PrintHeader({ title, titleAr }: { title: string; titleAr: string }) {
  return (
    <div className="mb-4 border-b-2 border-nvs-blue pb-2">
      <Image src="/brand/logo-horizontal.png" alt="New Vision School" width={240} height={66} priority />
      <div className="mt-3 flex items-baseline justify-between gap-4">
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="ar text-lg font-semibold">{titleAr}</p>
      </div>
    </div>
  );
}
