"use server";

import { createClient } from "@supabase/supabase-js";

export interface ContactFormData {
  name: string;
  email: string;
  phone: string;
}

const {
  NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY,
} = process.env;

if (
  !NEXT_PUBLIC_SUPABASE_URL ||
  !NEXT_PUBLIC_SUPABASE_ANON_KEY
) {
  throw new Error("Missing env variables");
}
const client = createClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY);

export async function processStayConnected(formData: ContactFormData) {
  if (process.env.NODE_ENV === "development") {
    console.log("Processing stay connected form data:", formData);
  }

  if (!formData || !formData.email) {
    return {
      data: null,
      error: { message: "Invalid form data: missing required fields" },
    };
  }

  try {
    const { data, error } = await client.from("stay-connected").insert({
      email: formData.email.toLowerCase().trim(),
      name: formData.name?.trim() || null,
      phone: formData.phone?.trim() || null,
    });

    if (process.env.NODE_ENV === "development") {
      console.log("Database result:", { data, error });
    }

    return { data, error };
  } catch (err) {
    console.error("Error in processStayConnected:", err);
    return {
      data: null,
      error: { message: "Database operation failed" },
    };
  }
}
