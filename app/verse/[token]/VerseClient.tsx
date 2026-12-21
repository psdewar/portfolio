"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_DOWNLOADS } from "../../lib/verse-limits";
import { isNetworkError } from "../../lib/network-error";
import styles from "./verse.module.css";
import { useVerseAudio } from "./useVerseAudio";

type Props = {
  token: string;
  name: string;
  line: string;
  songId: string;
  songTitle: string;
  cover: string;
  duration: number;
  downloads: number;
};

type Phase =
  | { kind: "idle" }
  | { kind: "failed" }
  | { kind: "uploading"; percent: number }
  | { kind: "done"; fileName: string };

const clock = (seconds: number) => {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

const MAX_FAILURES = 5;

const waitToRetry = (attempt: number) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener("online", done);
      resolve();
    };
    const timer = setTimeout(done, Math.min(1000 * 2 ** attempt, 15000));
    window.addEventListener("online", done);
  });

const BTN =
  "relative flex min-h-[54px] items-center justify-center overflow-hidden rounded-[3px] px-5 text-[17px] font-bold";

export function VerseClient({
  token,
  name,
  line,
  songId,
  songTitle,
  cover,
  duration,
  downloads,
}: Props) {
  const [taken, setTaken] = useState(downloads);
  const fileRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const audio = useVerseAudio({ token, songId, songTitle, duration });
  const { playing, waiting, error, time, length, vocals } = audio;
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const uploading = phase.kind === "uploading";

  useEffect(() => () => abortRef.current?.abort(), []);

  const send = useCallback(
    async (file: File) => {
      const controller = new AbortController();
      abortRef.current = controller;
      setPhase({ kind: "uploading", percent: 0 });
      let mod: typeof import("../../moments/upload") | undefined;
      let failures = 0;
      let best = 0;
      for (let attempt = 0; ; attempt++) {
        try {
          mod = await import("../../moments/upload");
          await mod.uploadVerse(
            file,
            token,
            (percent) => {
              if (percent > best) {
                best = percent;
                failures = 0;
              }
              setPhase({ kind: "uploading", percent });
            },
            controller.signal,
          );
          setPhase({ kind: "done", fileName: file.name });
          return;
        } catch (err) {
          if (controller.signal.aborted) return;
          const permanent = !!mod && mod.isPermanentError(err);
          if (!permanent && !isNetworkError(err)) failures++;
          if (permanent || failures >= MAX_FAILURES) {
            setPhase({ kind: "failed" });
            if (fileRef.current) fileRef.current.value = "";
            return;
          }
          await waitToRetry(attempt);
        }
      }
    },
    [token],
  );

  const shown = time || length;
  const percent =
    phase.kind === "uploading" ? Math.min(100, Math.max(0, phase.percent)) : 0;

  return (
    <div
      className="flex-auto bg-[var(--bg)] text-[var(--fg)] [--bg:#fff] [--fg:#0F1E33] [--muted:#56657c] [--raised:#e9eef5] dark:[--bg:#0F1E33] dark:[--fg:#fff] dark:[--muted:#a9b8cf] dark:[--raised:#213A5C]"
      style={{ WebkitTextSizeAdjust: "100%" }}
    >
      <div className="grid max-w-[520px] gap-6 pb-[max(24px,env(safe-area-inset-bottom))] [@media(min-width:820px)]:min-h-screen [@media(min-width:820px)]:max-w-none [@media(min-width:820px)]:grid-cols-[minmax(0,460px)_minmax(0,420px)] [@media(min-width:820px)]:items-center [@media(min-width:820px)]:justify-center [@media(min-width:820px)]:gap-14 [@media(min-width:820px)]:px-16 [@media(min-width:820px)]:py-12">
        <button
          type="button"
          onClick={audio.toggle}
          aria-label={
            playing || waiting
              ? "Pause from the cover art"
              : "Play from the cover art"
          }
          className="block w-full cursor-pointer border-0 bg-transparent p-0 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-[#47a3f3]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={cover}
            alt=""
            className="block aspect-square w-full bg-[var(--raised)] object-cover"
          />
        </button>
        <div
          className={`${styles.col} min-w-0 px-6 text-[17px] [@media(min-width:820px)]:px-0 font-medium leading-[1.4]`}
        >
          <p className="text-[20px] text-[var(--muted)]">Hi {name},</p>
          <h1 className="mt-1 text-[clamp(34px,10.5vw,44px)] font-semibold leading-[1.04] tracking-[-0.02em] [text-wrap:balance] [@media(min-width:820px)]:text-[52px]">
            {line}
          </h1>
          <div className={`${styles.player} mt-[22px]`}>
            <button
              type="button"
              onClick={audio.toggle}
              aria-label={
                playing || waiting
                  ? "Pause the instrumental"
                  : "Play the instrumental"
              }
              className="grid h-[52px] w-[52px] flex-none cursor-pointer place-items-center rounded-full border-0 bg-[var(--fg)] text-[var(--bg)] hover:opacity-90 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-[#47a3f3]"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-[22px] w-[22px] fill-current"
                aria-hidden="true"
              >
                {waiting ? (
                  <path
                    d="M12 3a9 9 0 1 0 9 9"
                    className="origin-center animate-spin fill-none stroke-current"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                ) : playing ? (
                  <path d="M6 4h4v16H6zM14 4h4v16h-4z" />
                ) : (
                  <path d="M7 4v16l13-8z" />
                )}
              </svg>
            </button>
            <input
              type="range"
              min={0}
              max={length}
              step={0.1}
              value={time}
              aria-label="Position in the instrumental"
              className={`${styles.range} focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-[#47a3f3]`}
              style={
                { "--p": `${(time / length) * 100}%` } as React.CSSProperties
              }
              onPointerDown={audio.scrubStart}
              onPointerUp={audio.scrubEnd}
              onPointerCancel={audio.scrubEnd}
              onLostPointerCapture={audio.scrubEnd}
              onChange={(e) => audio.scrubChange(Number(e.target.value))}
            />
            <time className="w-[2.6em] flex-none text-right text-[15px] tabular-nums text-[var(--muted)]">
              {clock(shown)}
            </time>
            <button
              type="button"
              role="switch"
              aria-checked={vocals}
              aria-label="With vocals"
              onClick={audio.toggleVocals}
              className={`${styles.switch} cursor-pointer whitespace-nowrap border-0 bg-transparent font-medium leading-none transition-colors focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[-3px] focus-visible:outline-[#47a3f3] ${
                vocals ? "text-[var(--fg)]" : "text-[var(--muted)]"
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                className={`${styles.icon} flex-none fill-none stroke-current`}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
              </svg>
              With vocals
              <span
                aria-hidden="true"
                className={`${styles.track} ${vocals ? "bg-[#3b8df0]" : "bg-[var(--muted)] dark:bg-[#6f819d]"}`}
              >
                <span
                  className={`${styles.knob} bg-white shadow-[0_1px_2px_rgba(0,0,0,0.25)] ${vocals ? styles.on : ""}`}
                />
              </span>
            </button>
          </div>
          {error && (
            <p role="status" className="mt-2 text-[15px] text-[var(--muted)]">
              Couldn&apos;t load the song. Tap play to try again.
            </p>
          )}
          <div className="mt-[18px] grid gap-[10px]">
            {taken < MAX_DOWNLOADS && (
              <a
                href={`/api/verse/${token}/beat/wav`}
                download
                onClick={() => setTaken((n) => n + 1)}
                className={`${BTN} cursor-pointer bg-[var(--fg)] text-[var(--bg)] no-underline hover:opacity-90 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-[#47a3f3]`}
              >
                Download the beat
              </a>
            )}
            <div
              className="grid grid-cols-[minmax(0,1fr)]"
              aria-busy={uploading}
            >
              <div
                className={`[grid-area:1/1] ${phase.kind === "done" ? "invisible" : ""}`}
              >
                <input
                  ref={fileRef}
                  id="verse-file"
                  type="file"
                  accept="audio/*,video/*"
                  disabled={uploading}
                  className="peer absolute h-px w-px opacity-0"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void send(file);
                  }}
                />
                <label
                  htmlFor="verse-file"
                  className={`${BTN} bg-[var(--raised)] text-[var(--fg)] ${uploading ? "cursor-default" : "cursor-pointer hover:opacity-90"} peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-[3px] peer-focus-visible:outline-[#47a3f3]`}
                >
                  {uploading && (
                    <span
                      role="progressbar"
                      aria-label="Upload your verse"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(percent)}
                      className="absolute inset-y-0 left-0 w-full origin-left bg-[var(--fg)] opacity-20 transition-transform duration-200"
                      style={{ transform: `scaleX(${percent / 100})` }}
                    />
                  )}
                  <span className="relative">
                    {phase.kind === "failed"
                      ? "Try again"
                      : "Upload your verse"}
                  </span>
                </label>
              </div>
              <div role="status" className="sr-only">
                {phase.kind === "failed" ? "Try again" : ""}
              </div>
              <div
                role="status"
                className="flex min-h-[54px] min-w-0 flex-col justify-center [grid-area:1/1]"
              >
                {phase.kind === "done" && (
                  <>
                    <b className="font-bold">Got it, {name}.</b>
                    <span className="truncate text-[15px] text-[var(--muted)]">
                      {phase.fileName}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
