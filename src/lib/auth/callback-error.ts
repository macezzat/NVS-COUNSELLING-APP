/**
 * Turns what Supabase sends back after a failed Microsoft sign-in into one of the sign-in
 * page's messages. The staff-list gate (database) refuses unknown accounts, which Supabase
 * reports as a database error while creating the user.
 */
export function signInErrorCode(params: URLSearchParams): "not_on_staff_list" | "unknown" | null {
  const error = params.get("error");
  const description = (params.get("error_description") ?? "").toLowerCase();
  if (!error && !description) return null;
  if (description.includes("not_on_staff_list") || description.includes("database error saving new user")) {
    return "not_on_staff_list";
  }
  return "unknown";
}

/** Only same-site paths in the language folders are accepted as where to go after sign-in. */
export function safeNext(next: string | null, fallback: string): string {
  return next && /^\/(en|ar)(\/[\w\-/]*)?$/.test(next) ? next : fallback;
}
