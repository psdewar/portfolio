export type Verdict = "none" | "quiet" | "good" | "loud";

export const VERDICT_TEXT: Record<Verdict, string> = {
  none: "No sound",
  quiet: "Too quiet",
  good: "Good",
  loud: "Too loud",
};

// dBFS, of the louder moments: speech and verses have gaps that must not read as quiet.
const SILENT_DB = -60;
const QUIET_DB = -30;
const LOUD_DB = -6;
const CLIP = 0.99;

export type Block = { db: number; clipped: boolean };

export function measure(samples: Float32Array): Block {
  let sum = 0;
  let clipped = 0;
  for (const sample of samples) {
    sum += sample * sample;
    if (Math.abs(sample) >= CLIP) clipped++;
  }
  return { db: 10 * Math.log10(sum / samples.length || 1e-12), clipped: clipped >= 3 };
}

export function judge(blocks: Block[]): Verdict {
  const sorted = blocks.map((block) => block.db).sort((a, b) => a - b);
  const loudPart = sorted[Math.floor(sorted.length * 0.9)] ?? -120;
  if (loudPart < SILENT_DB) return "none";
  if (loudPart > LOUD_DB || blocks.filter((block) => block.clipped).length > blocks.length / 10) return "loud";
  return loudPart < QUIET_DB ? "quiet" : "good";
}
