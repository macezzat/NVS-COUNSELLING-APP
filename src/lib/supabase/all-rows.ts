/**
 * Reads every row of a query page by page: the Supabase API cuts each answer at its row limit
 * (1,000 by default) without an error, and the school has more students than that. The query
 * must have a fixed order.
 */
export async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + 999);
    if (error) throw new Error(`The records could not be read: ${error.message}`);
    if (!data?.length) return rows;
    rows.push(...data);
  }
}
