import Image from "next/image";

const LETTERHEAD = {
  // Rendered from the official internal letterhead PDFs (docs/spec/letterhead/), header only,
  // at 300 dpi. Never edit or rebuild by hand: re-render from the PDF if the letterhead changes.
  portrait: { src: "/brand/letterhead-portrait.png", width: 2550, height: 393 },
  landscape: { src: "/brand/letterhead-landscape.png", width: 3508, height: 393 },
} as const;

/**
 * Official NVS internal letterhead for every printed form, then the bilingual form title.
 * Use `landscape` for wide tables (registers, timetables, matrices) and set the page to
 * landscape with the `.print-landscape` class on the sheet.
 */
export function PrintHeader({
  title,
  titleAr,
  orientation = "portrait",
}: {
  title: string;
  titleAr: string;
  orientation?: keyof typeof LETTERHEAD;
}) {
  const lh = LETTERHEAD[orientation];
  return (
    <div className="mb-4">
      <Image
        src={lh.src}
        alt="Kingdom of Bahrain, Ministry of Education, New Vision School"
        width={lh.width}
        height={lh.height}
        className="h-auto w-full"
        priority
        unoptimized
      />
      <div className="mt-3 flex items-baseline justify-between gap-4">
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="ar text-lg font-semibold">{titleAr}</p>
      </div>
    </div>
  );
}
