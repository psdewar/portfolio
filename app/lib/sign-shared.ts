export interface SignField {
  key: string;
  label: string;
  placeholder?: string;
}

export interface LetterDefinition {
  addressee: string[];
  salutation: string;
  paragraphs: string[];
  closing: string;
  signerName: string;
  fields: SignField[];
  date?: string;
  note?: { summary: string; details?: string; link?: { label: string; href: string } };
}

export interface LetterSubmission {
  addressee: string[];
  salutation: string;
  paragraphs: string[];
  closing: string;
  signerName: string;
  date: string;
  fieldValues: Record<string, string>;
  signature: string;
}

export const SIGN_LIMITS = {
  text: 6000,
  lines: 40,
  paragraphs: 60,
  signatureBytes: 600_000,
};

export const PLACEHOLDER_SPLIT = /(\[[^\]]*\]?)/;

export function formatLetterDate(d = new Date()): string {
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

export function splitLines(text: string): string[] {
  return text.split("\n").map((l) => l.trim()).filter(Boolean);
}

export function isStringArray(v: unknown, max: number): v is string[] {
  return (
    Array.isArray(v) &&
    v.length <= max &&
    v.every((s) => typeof s === "string" && s.length <= SIGN_LIMITS.text)
  );
}

export function isShortText(v: unknown): v is string {
  return typeof v === "string" && v.length <= SIGN_LIMITS.text;
}

export const SIGN_STEPS = ["Type over any text to edit", "Sign with your finger (or mouse)", "Tap \u201cSign and send\u201d"];
