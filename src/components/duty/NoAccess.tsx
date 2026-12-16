import { AppShell, LeafCard } from "@/components/shell/AppShell";
import type { CurrentUser } from "@/lib/auth/session";

/** A page the signed-in person may not open, or a record that is not there. */
export function NoAccess({ user, text }: { user: CurrentUser; text: string }) {
  return (
    <AppShell user={user}>
      <main className="mx-auto max-w-3xl p-4 sm:p-6">
        <LeafCard>
          <p data-testid="no-access">{text}</p>
        </LeafCard>
      </main>
    </AppShell>
  );
}
