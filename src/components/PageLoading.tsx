/**
 * Fallback while a page's per-user content (session, database) streams in.
 * Must stay deterministic (no dates or random values) and must not render children.
 */
export function PageLoading() {
  return (
    <div className="mx-auto max-w-5xl p-6" aria-busy="true">
      <div className="h-8 w-48 animate-pulse rounded-lg bg-gray-100" />
      <div className="mt-4 h-4 w-72 animate-pulse rounded bg-gray-100" />
    </div>
  );
}
