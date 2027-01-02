import { useEffect, useRef, useState } from "react";
import { claimPlaybackAudioSession } from "../../lib/useMediaPlaying";
import { connectWhep, whepUrlFor, type WhepSession } from "../../lib/whep";
import type { SocialKind } from "../../lib/social-destinations";
import { VERDICT_TEXT, judge, measure, type Block, type Verdict } from "./level";
import { helperClass, secondaryButtonClass, textBody } from "./ui";

const SAMPLE_MS = 100;
const WINDOW_BLOCKS = 50;
const FIRST_VERDICT_BLOCKS = 30;
const CONNECT_MS = 8000;
// A short drop heals itself; longer than this is a picture that will not come back.
const LOST_MS = 5000;

/** One connection per mount, so closing is unmounting. */
/** `look`: the picture alone, muted for good, with nothing that touches the sound. */
export function Watch({
  kind,
  context,
  onRetry,
  look = false,
}: {
  kind: SocialKind;
  context: AudioContext | null;
  onRetry: () => void;
  look?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [phase, setPhase] = useState<"connecting" | "on" | "failed">("connecting");
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [level, setLevel] = useState(0);
  const [listening, setListening] = useState(false);

  useEffect(() => {
    const video = videoRef.current!;
    // React leaves the attribute off, and iOS wants the property before the stream arrives.
    video.muted = true;
    let disposed = false;
    let session: WhepSession | null = null;
    let meter: ReturnType<typeof setInterval> | undefined;
    let lost: ReturnType<typeof setTimeout> | undefined;
    let source: MediaStreamAudioSourceNode | null = null;

    const stop = () => {
      clearInterval(meter);
      clearTimeout(lost);
      source?.disconnect();
      session?.close();
      session = null;
      video.srcObject = null;
    };
    const fail = () => {
      stop();
      setPhase("failed");
    };

    const listen = (stream: MediaStream) => {
      if (!stream.getAudioTracks().length) return setVerdict("none");
      if (!context) return;
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      // Never wired to the speakers: the meter is silent.
      source = context.createMediaStreamSource(stream);
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const blocks: Block[] = [];
      meter = setInterval(() => {
        // A sleeping meter reads silence, which must not be reported as no sound.
        if (context.state !== "running") {
          context.resume().catch(() => undefined);
          return;
        }
        analyser.getFloatTimeDomainData(samples);
        const block = measure(samples);
        blocks.push(block);
        if (blocks.length > WINDOW_BLOCKS) blocks.shift();
        setLevel(Math.max(0, Math.min(1, (block.db + 60) / 60)));
        if (blocks.length >= FIRST_VERDICT_BLOCKS) setVerdict(judge(blocks));
      }, SAMPLE_MS);
    };

    connectWhep(whepUrlFor(kind === "public" ? "live" : "rehearsal"), video, CONNECT_MS)
      .then((connected) => {
        if (disposed) return connected.close();
        session = connected;
        const { pc } = connected;
        pc.onconnectionstatechange = () => {
          clearTimeout(lost);
          if (pc.connectionState === "failed" || pc.connectionState === "closed") fail();
          else if (pc.connectionState === "disconnected") lost = setTimeout(fail, LOST_MS);
        };
        const stream = video.srcObject as MediaStream | null;
        if (!stream) return fail();
        setPhase("on");
        video.play().catch(() => undefined);
        if (!look) listen(stream);
      })
      .catch(() => {
        if (!disposed) fail();
      });

    return () => {
      disposed = true;
      stop();
    };
  }, [kind, context, look]);

  const toggleListening = () => {
    const video = videoRef.current!;
    if (!listening) claimPlaybackAudioSession();
    video.muted = listening;
    if (!listening) video.play().catch(() => undefined);
    setListening(!listening);
  };

  return (
    <div className="space-y-3">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-neutral-900">
        <video ref={videoRef} autoPlay playsInline className="absolute inset-0 h-full w-full object-contain" />
        {phase !== "on" && (
          <div role="status" className={`absolute inset-0 flex flex-col items-start justify-end gap-3 p-4 text-white ${textBody}`}>
            {phase === "connecting" ? (
              "Connecting…"
            ) : (
              <>
                Could not show the picture.
                <button type="button" onClick={onRetry} className={`${secondaryButtonClass} !text-white hover:!bg-neutral-700`}>
                  Try again
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {!look && (
        <>
          <div className="h-2 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800" aria-hidden>
            <div
              className={`h-full ${verdict === "good" || !verdict ? "bg-blue-600" : "bg-red-600"}`}
              style={{ width: `${phase === "on" ? level * 100 : 0}%` }}
            />
          </div>
          <p aria-live="polite" data-testid="sound-verdict" className={`min-h-7 font-semibold text-neutral-900 dark:text-white ${textBody}`}>
            {phase !== "on"
              ? ""
              : verdict
                ? VERDICT_TEXT[verdict]
                : context
                  ? "Checking sound…"
                  : "This browser can't check sound. Press Listen."}
          </p>
          <div>
            <button type="button" onClick={toggleListening} disabled={phase !== "on"} className={secondaryButtonClass}>
              {listening ? "Stop listening" : "Listen"}
            </button>
            <p className={`mt-2 ${helperClass}`}>Use headphones when you listen, or it echoes.</p>
          </div>
        </>
      )}
    </div>
  );
}

export default function Preview({ kind }: { kind: SocialKind }) {
  const [context, setContext] = useState<AudioContext | null>(null);
  const [attempt, setAttempt] = useState(0);
  const open = attempt > 0;

  // Made inside the tap, or Safari leaves it asleep.
  const start = () => {
    let next: AudioContext | null = null;
    try {
      next = new AudioContext();
      next.resume().catch(() => undefined);
    } catch {}
    setContext(next);
    setAttempt((n) => n + 1);
  };

  useEffect(() => {
    return () => {
      context?.close().catch(() => undefined);
    };
  }, [context]);

  useEffect(() => {
    if (!open) return;
    const close = () => {
      if (document.visibilityState === "hidden") setAttempt(0);
    };
    const leave = () => setAttempt(0);
    document.addEventListener("visibilitychange", close);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", close);
      window.removeEventListener("pagehide", leave);
    };
  }, [open]);

  useEffect(() => {
    if (!open) setContext(null);
  }, [open]);

  return (
    <>
      <button type="button" onClick={open ? () => setAttempt(0) : start} className={secondaryButtonClass}>
        {/* Both labels hold the width, so the button never moves when tapped. */}
        <span className="grid [&>span]:col-start-1 [&>span]:row-start-1">
          <span className={open ? "invisible" : ""}>Check picture and sound</span>
          <span className={open ? "" : "invisible"}>Close preview</span>
        </span>
      </button>
      {open && (
        <div className="order-2 basis-full">
          <div className="max-w-sm">
            <Watch key={attempt} kind={kind} context={context} onRetry={start} />
          </div>
        </div>
      )}
    </>
  );
}
