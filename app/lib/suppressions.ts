import { supabaseAdmin, selectAll } from "../../lib/supabase-admin";

export async function suppressedEmails(): Promise<Set<string>> {
  const rows = await selectAll<{ email: string }>((from, to) =>
    supabaseAdmin.from("email_suppressions").select("email").order("email").range(from, to),
  );
  // Callers look addresses up in lower case.
  return new Set(rows.map((r) => r.email.toLowerCase()));
}
