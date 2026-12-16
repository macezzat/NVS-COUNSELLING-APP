import { fill } from "@/components/control/text";
import { reachedLimit } from "@/lib/lessons/follow-up";
import type { DutyStrings } from "./text";

/** A count with the limit it has reached, if any. */
export function SubjectCount({ n, limits, d }: { n: number; limits: number[]; d: DutyStrings }) {
  const reached = reachedLimit(n, limits);
  return (
    <>
      <span className={reached ? "font-medium text-nvs-red" : ""}>{n}</span>
      {reached > 0 && (
        <span className="block text-xs text-nvs-red" data-testid="limit">
          {fill(d.limit, { n: reached, of: limits.length })}
        </span>
      )}
      {limits.length > 0 && <span className="block text-xs text-nvs-grey">{fill(d.limitNote, { limits: limits.join(" / ") })}</span>}
    </>
  );
}
