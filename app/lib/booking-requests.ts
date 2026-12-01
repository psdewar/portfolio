import { supabaseAdmin } from "../../lib/supabase-admin";

export type RequestStatus = "requested" | "touched" | "publishing" | "published" | "archived";

export interface RequestRow {
  id: string;
  created_at: string;
  status: RequestStatus;
  touched_at: string | null;
  published_slug: string | null;
  name: string;
  email: string;
  phone: string;
  organization: string | null;
  venue: string | null;
  address: string | null;
  city: string;
  region: string;
  show_date: string;
  doors: string;
  agreed: boolean;
  payment: "honorarium" | "audience" | "both" | "unsure";
  other_dates: { date: string; doors?: string }[];
  contributions: string[];
}

export type NewBookingRequest = Omit<RequestRow, "id" | "created_at" | "status" | "touched_at" | "published_slug">;

export async function insertBookingRequest(row: NewBookingRequest): Promise<string> {
  const { data, error } = await supabaseAdmin.from("booking_requests").insert(row).select("id").single();
  if (error) throw new Error(error.message);
  return data.id;
}

export async function listBookingRequests(): Promise<RequestRow[]> {
  const { data, error } = await supabaseAdmin
    .from("booking_requests")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return data as RequestRow[];
}

export async function getBookingRequest(id: string): Promise<RequestRow | null> {
  const { data, error } = await supabaseAdmin.from("booking_requests").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data as RequestRow | null;
}

export async function updateBookingRequest(id: string, patch: Partial<Pick<RequestRow, "status" | "touched_at" | "published_slug">>) {
  const { error } = await supabaseAdmin.from("booking_requests").update(patch).eq("id", id);
  if (error) throw new Error(error.message);
}

// Moves a row only if it is still in one of the `from` statuses, so concurrent actions cannot both win. Null means it lost.
export async function transitionBookingRequest(
  id: string,
  from: RequestStatus[],
  patch: Partial<Pick<RequestRow, "status" | "touched_at" | "published_slug">>,
): Promise<RequestRow | null> {
  const { data, error } = await supabaseAdmin.from("booking_requests").update(patch).eq("id", id).in("status", from).select("*");
  if (error) throw new Error(error.message);
  return (data?.[0] as RequestRow | undefined) ?? null;
}
