import "server-only";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";

export type AuditAction =
  | "create"
  | "update"
  | "delete"
  | "view"
  | "sign_in"
  | "sign_out"
  | "sign_in_refused";

/** Writes one audit entry (requirement 9A.11). Never throws into the caller's flow. */
export async function audit(entry: {
  action: AuditAction;
  entity: string;
  entityId?: string | null;
  userId?: string | null;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
  reason?: string;
}) {
  try {
    await db.auditLog.create({ data: { ...entry, entityId: entry.entityId ?? null, userId: entry.userId ?? null } });
  } catch (error) {
    console.error("Audit log write failed", error);
  }
}
