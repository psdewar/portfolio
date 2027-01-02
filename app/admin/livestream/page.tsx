"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CaretLeftIcon } from "@phosphor-icons/react";
import { CHANNEL_MARKS } from "../../components/ChannelMarks";
import { useVisibleInterval } from "../../hooks/useVisibleInterval";
import type { EndProblem } from "../../lib/livestream";
import type { SocialKind } from "../../lib/social-destinations";
import { inLiveApp, tellApp } from "../../lib/live-app";
import { CHANNEL_LABELS, type Channel } from "../../lib/live-network";
import Channels, { ChannelSetups, MoreRow } from "./Channels";
import Alarm, { AlarmBanner, AlarmTop, useAlarm } from "./Alarm";
import OnAir from "./OnAir";
import EndLive from "./EndLive";
import Preflight, { isFresh, type Checked } from "./Preflight";
import Preview from "./Preview";
import NextStreamForm from "./NextStreamForm";
import Segmented from "./Segmented";
import { endedHeadline, headline, endVerdicts, type EndAnswer, screenStream } from "./status";
import type { PageState } from "./types";
import {
  Notice,
  brandIconClass,
  focusRingClass,
  helperClass,
  primaryButtonClass,
  secondaryButtonClass,
  sendJson,
  textBody,
  type Message,
} from "./ui";

// The outer width matches the admin header, so both start at the same left edge.
const shellClass = "mx-auto w-full max-w-7xl px-4 py-3 sm:px-6 lg:px-8 [@media(max-height:600px)]:pb-0 [@media(max-height:600px)]:pt-2";
const stackClass = "flex flex-col gap-3 [@media(max-height:700px)]:gap-2 [@media(max-height:600px)]:!gap-1";
// One list on phones. Two columns from lg, the second row taking what is left so the first stays as high as the tabs.
const columnsClass = `${stackClass} underlg:max-w-xl lg:grid lg:grid-cols-[minmax(340px,400px)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-12`;
const tabsPlace = "lg:col-start-1 lg:row-start-1";
const statusPlace = "lg:col-start-1 lg:row-start-2";
const formPlace = "lg:col-start-2 lg:row-start-1 lg:row-span-2";

const lineClass = `mt-1 leading-snug text-neutral-600 dark:text-neutral-400 [@media(max-height:600px)]:mt-0 [@media(max-height:600px)]:!text-sm ${textBody}`;

function Loading() {
  const bar = "animate-pulse rounded bg-neutral-200 motion-reduce:animate-none dark:bg-neutral-800";
  return (
    <div className={shellClass} aria-busy="true" aria-label="Loading">
      <div className={columnsClass}>
        <div className={`h-[52px] ${tabsPlace} ${bar}`} />
        {/* Title and description, then on the wide screen the rest of the details. */}
        <div className={`h-[162px] lg:h-[470px] ${formPlace} ${bar}`} />
        <div className={`${stackClass} ${statusPlace}`}>
          <div className={`h-[58px] ${bar}`} />
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className={`h-12 [@media(max-height:600px)]:h-11 [@media(min-width:1600px)_and_(min-height:900px)]:h-14 ${bar}`} />
          ))}
        </div>
        <div className={`h-12 lg:hidden [@media(max-height:600px)]:h-11 ${bar}`} />
      </div>
    </div>
  );
}

// A refresh with no answer by now counts as failed.
const REFRESH_LIMIT_MS = 20_000;
// Faster while on air, so a channel that drops shows soon.
const REFRESH_MS = 15_000;
const ON_AIR_REFRESH_MS = 5_000;

type Ended = Partial<Record<SocialKind, EndProblem[]>>;
/** How each channel is set up: anything that differs makes an earlier check of it old. */
function setupMarks(state: PageState, kind: SocialKind): Record<string, string> {
  const shared = {
    youtube: [state.channels, state.youtubeTall],
    facebook: [state.facebook],
    twitch: [state.twitch],
    instagram: [state.instagramTokens],
  };
  return Object.fromEntries(
    state.network[kind].map((c) => [
      c.channel,
      JSON.stringify([
        c.enabled,
        c.ready,
        c.channel === "youtube" ? null : state.destinations[c.channel][kind],
        ...shared[c.channel],
      ]),
    ]),
  );
}

const PROBLEMS_KEY = "live-end-problems";
const UNSAVED_KEY = "live-end-unsaved";
const PICKED_KEY = "live-stream";

/** This tab's stream from before a reload. */
function savedPicked(): SocialKind | null {
  try {
    return sessionStorage.getItem(PICKED_KEY) as SocialKind | null;
  } catch {
    return null;
  }
}

function savedUnsaved(): SocialKind[] {
  try {
    return JSON.parse(localStorage.getItem(UNSAVED_KEY) ?? "[]") ?? [];
  } catch {
    return [];
  }
}

function savedProblems(): Ended {
  try {
    return JSON.parse(localStorage.getItem(PROBLEMS_KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

function saveProblems(ended: Ended) {
  const open = Object.entries(ended).filter(([, problems]) => problems?.length);
  try {
    if (open.length) localStorage.setItem(PROBLEMS_KEY, JSON.stringify(Object.fromEntries(open)));
    else localStorage.removeItem(PROBLEMS_KEY);
  } catch {}
}

export default function LivestreamPage() {
  const [state, setState] = useState<PageState | null>(null);
  const [schedule, setSchedule] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<Message | null>(null);
  const [loadError, setLoadError] = useState("");
  // The stream the page stays on with nothing on air: the one last on air, or picked since.
  const [picked, setPicked] = useState<SocialKind | null>(savedPicked);
  // The one thing open: a channel's settings, or on a phone the rest of the details.
  const [pane, setPane] = useState<Channel | "more" | null>(null);
  const paneHeadingRef = useRef<HTMLHeadingElement>(null);
  const paneReturn = useRef<{ row: string; scroll: number } | null>(null);
  const closing = useRef(false);
  const [ending, setEnding] = useState<SocialKind | null>(null);
  const [ended, setEnded] = useState<Ended>({});
  // What the platforms have said since this End. A reply from before the last reset is dropped.
  const [answers, setAnswers] = useState<Partial<Record<SocialKind, EndAnswer>>>({});
  const epoch = useRef({ public: 0, practice: 0 });
  const forgetAnswer = useCallback((target: SocialKind) => {
    epoch.current[target]++;
    setAnswers((old) => (old[target] ? { ...old, [target]: undefined } : old));
  }, []);
  // `open`: an End that failed with nothing held yet, so a hold that shows up later answers it.
  const [endError, setEndError] = useState<{ kind: SocialKind; text: string; open?: boolean } | null>(null);
  const [unsaved, setUnsaved] = useState<SocialKind[]>([]);
  const [lifting, setLifting] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [restartError, setRestartError] = useState("");
  const [checks, setChecks] = useState<Partial<Record<SocialKind, Checked>>>({});
  const [focusResult, setFocusResult] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // While on air, the setup page is behind the on air screen until asked for.
  const [settingsOpen, setSettingsOpen] = useState(false);
  // The stream Settings is looking at, when not the one on the on air screen.
  const [looked, setLooked] = useState<SocialKind | null>(null);
  // The stream last seen on air, so a failed status check does not put the setup page back.
  const [aired, setAired] = useState<SocialKind | null>(null);

  useEffect(() => {
    try {
      if (picked) sessionStorage.setItem(PICKED_KEY, picked);
    } catch {}
  }, [picked]);

  // An open pane is one step in history, so the phone's back gesture closes it.
  useEffect(() => {
    const closed = () => {
      closing.current = false;
      setPane(null);
    };
    window.addEventListener("popstate", closed);
    return () => window.removeEventListener("popstate", closed);
  }, []);

  const closePane = () => {
    // A second tap before the first has landed would leave the page.
    if (closing.current) return;
    closing.current = true;
    window.history.back();
  };

  useEffect(() => {
    const back = paneReturn.current;
    if (pane) {
      window.scrollTo(0, 0);
      paneHeadingRef.current?.focus({ preventScroll: true });
    } else if (back) {
      paneReturn.current = null;
      window.scrollTo(0, back.scroll);
      document.getElementById(back.row)?.focus({ preventScroll: true });
    }
  }, [pane]);

  // What End could not close is kept on this device, so a reload does not drop the warning.
  const keepEnded = useCallback((change: (old: Ended) => Ended) => {
    setEnded((old) => {
      const next = change(old);
      saveProblems(next);
      return next;
    });
  }, []);

  // Streams whose End is not in the database yet, kept like the problems above.
  const keepUnsaved = useCallback((change: (old: SocialKind[]) => SocialKind[]) => {
    setUnsaved((old) => {
      const next = [...new Set(change(old))];
      try {
        if (next.length) localStorage.setItem(UNSAVED_KEY, JSON.stringify(next));
        else localStorage.removeItem(UNSAVED_KEY);
      } catch {}
      return next;
    });
  }, []);

  const requestId = useRef(0);
  const appliedId = useRef(0);
  // Refreshes failed in a row: from two, what is on screen is too old to state.
  const [misses, setMisses] = useState(0);

  const reload = useCallback(async () => {
    const id = ++requestId.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("No answer")), REFRESH_LIMIT_MS);
    });
    let data: PageState;
    try {
      data = await Promise.race([sendJson<PageState>("/api/admin/livestream", "GET"), late]);
    } catch (e) {
      if (id > appliedId.current) setMisses((count) => count + 1);
      throw e;
    } finally {
      clearTimeout(timer);
    }
    if (id < appliedId.current) return;
    appliedId.current = id;
    setMisses(0);
    setState(data);
    if (data.status.live.receiving) forgetAnswer("public");
    if (data.status.rehearsal.receiving) forgetAnswer("practice");
    // A new stream makes the last ending old news.
    const saved = savedProblems();
    keepEnded((old) => ({
      public: data.status.live.receiving ? undefined : (old.public ?? saved.public),
      practice: data.status.rehearsal.receiving ? undefined : (old.practice ?? saved.practice),
    }));
    // Over once a later save succeeds or the camera has stopped. A silent chat server says neither.
    const stored = savedUnsaved();
    keepUnsaved((old) =>
      [...old, ...stored].filter((kind) => {
        const { endSaved, unreachable, source } = data.status[kind === "public" ? "live" : "rehearsal"];
        return !endSaved && (unreachable || source);
      }),
    );
    setLoadError("");
    setNow(Date.now());
  }, [keepEnded, keepUnsaved, forgetAnswer]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const error = params.get("youtube_error") ?? params.get("twitch_error");
    if (error) setMessage({ type: "error", text: `Connect failed: ${error}` });
    else if (params.get("connected")) setMessage({ type: "success", text: "Connected." });

    Promise.all([
      reload(),
      fetch("/api/livestream?scope=admin")
        .then((res) => res.json())
        .then((data) => setSchedule(data.nextStream ?? null)),
    ])
      .catch((error) => setLoadError(`Failed to load: ${error.message}`))
      .finally(() => setLoading(false));
  }, [reload]);

  // Not while End holds: each load then asks the platforms what closed.
  const cameraOn = !!(state?.status.live.receiving || state?.status.rehearsal.receiving);
  const refreshMs = cameraOn ? ON_AIR_REFRESH_MS : REFRESH_MS;
  // About 20 to 30 s of failures at either pace.
  const tooOld = misses >= (cameraOn ? 4 : 2);

  useVisibleInterval(() => {
    reload().catch(() => undefined);
  }, refreshMs);

  const alarm = useAlarm(state, tooOld);

  // With the alarm on, a hidden page reads too: a covered window must still ring, and stop. So does the
  // phone app's web view, which may call itself hidden behind the camera.
  useEffect(() => {
    if (!alarm.on && !inLiveApp()) return;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") reload().catch(() => undefined);
    }, refreshMs);
    return () => clearInterval(timer);
  }, [reload, refreshMs, alarm.on]);

  // After End, the keyboard goes to what happened: the button that was pressed is gone.
  useEffect(() => {
    if (!focusResult || ending) return;
    headingRef.current?.focus();
    setFocusResult(false);
  }, [focusResult, ending]);

  // While End holds, or something is marked, each fresh load asks the platforms again.
  useEffect(() => {
    if (!state) return;
    for (const target of ["public", "practice"] as const) {
      const { held, endedAt: of = null } = state.status[target === "public" ? "live" : "rehearsal"];
      if (!held && !ended[target]?.length) continue;
      const asked = epoch.current[target];
      sendJson<EndAnswer>(`/api/admin/livestream/end?kind=${target}`, "GET")
        .then(({ closed = [], sentOnly = [], of: answered = null }) => {
          // An answer for another live says nothing of this one.
          if (asked !== epoch.current[target] || answered !== of) return;
          // What a platform once said is over does not open again.
          setAnswers((old) => {
            const before = old[target]?.of === of ? old[target].closed : [];
            return { ...old, [target]: { closed: [...new Set([...before, ...closed])], sentOnly, of } };
          });
          keepEnded((old) => ({ ...old, [target]: old[target]?.filter((p) => !closed.includes(p.channel)) }));
        })
        // No answer confirms nothing: what was not confirmed stays that way.
        .catch(() => {
          if (asked !== epoch.current[target]) return;
          setAnswers((old) => ({ ...old, [target]: old[target]?.of === of ? old[target] : { closed: [], sentOnly: [], of } }));
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const end = async (target: SocialKind) => {
    setPicked(target);
    setEnding(target);
    setEndError(null);
    // So the app can stop its camera first.
    tellApp("ending");
    try {
      const reply = await sendJson<{ problems: EndProblem[]; unsaved?: boolean }>("/api/admin/livestream/end", "POST", {
        kind: target,
      });
      const { problems } = reply;
      tellApp("ended");
      keepUnsaved((old) => (reply.unsaved ? [...old, target] : old.filter((k) => k !== target)));
      forgetAnswer(target);
      // The End is held from here, whether or not the page can be read again. Older answers are ignored.
      appliedId.current = ++requestId.current;
      const path = target === "public" ? "live" : "rehearsal";
      setState((old) => {
        if (!old) return old;
        const before = old.status[path];
        const held = {
          ...before,
          receiving: false,
          held: true,
          source: before.receiving || before.source,
          returned: false,
          dropped: false,
          silent: false,
          unheard: false,
          unreachable: false,
          endSaved: !reply.unsaved,
        };
        return { ...old, status: { ...old.status, [path]: held } };
      });
      setMisses(0);
      setFocusResult(true);
      // Reloaded first: an older answer still on its way is then ignored.
      await reload().catch(() => undefined);
      keepEnded((old) => ({ ...old, [target]: problems }));
    } catch (e) {
      tellApp("endFailed");
      const open = !state?.status[target === "public" ? "live" : "rehearsal"].held;
      // Why it failed matters less than that the live may still be going.
      console.error("[livestream] end", e);
      const text =
        target === "public"
          ? "End did not go through. You may still be live. Press End live again, or stop OBS or the phone app."
          : "End did not go through. The rehearsal may still be running. Press End rehearsal again, or stop OBS or the phone app.";
      setEndError({ kind: target, text, open });
      await reload().catch(() => undefined);
    }
    setEnding(null);
  };

  const goLiveAgain = async (target: SocialKind) => {
    setLifting(true);
    setEndError(null);
    try {
      await sendJson(`/api/admin/livestream/end?kind=${target}`, "DELETE");
      keepUnsaved((old) => old.filter((k) => k !== target));
    } catch (e) {
      setEndError({ kind: target, text: e instanceof Error ? e.message : "Could not do that" });
    }
    await reload().catch(() => undefined);
    setLifting(false);
  };

  const restartInstagram = async (target: SocialKind) => {
    setRestarting(true);
    setRestartError("");
    try {
      await sendJson("/api/admin/livestream/restart", "POST", { kind: target });
      await reload().catch(() => undefined);
    } catch (e) {
      setRestartError(e instanceof Error ? e.message : "Could not start it");
    }
    setRestarting(false);
  };

  if (loading) return <Loading />;
  if (!state) {
    return (
      <div className={shellClass}>
        <div className="max-w-md space-y-3">
          <Notice message={{ type: "error", text: loadError }} />
          <button type="button" onClick={() => window.location.reload()} className={secondaryButtonClass}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  const live = state.status.live.receiving;
  const rehearsal = state.status.rehearsal.receiving;
  // A camera the alarm still rings for stays just gone, after the server has stopped saying so.
  const ringing = (path: "live" | "rehearsal") => {
    const status = state.status[path];
    const rings = !status.held && alarm.problems.some((p) => p.key === `${path}:camera`);
    return rings ? { ...status, dropped: true } : status;
  };
  const streams = { live: ringing("live"), rehearsal: ringing("rehearsal") };
  const rehearsalOnly =
    (state.status.rehearsal.held || !!ended.practice?.length) && !(state.status.live.held || !!ended.public?.length);
  const chosen =
    screenStream(streams, ending, picked) ?? aired ?? picked ?? (rehearsalOnly ? "practice" : "public");
  const kind = (settingsOpen && looked) || chosen;
  const status = kind === "public" ? streams.live : streams.rehearsal;
  const { receiving } = status;
  const busy = ending === kind;
  const problems = ended[kind];
  const unreachable = status.unreachable || tooOld;
  const over = !busy && !unreachable && (status.held || !!problems?.length);
  // Our senders are down once the camera has gone, and stay down when it comes back under a held End.
  // Held over from a live this page slept through, it counts for nothing.
  const answer = answers[kind]?.of === (status.endedAt ?? null) ? answers[kind] : undefined;
  const verdicts = over
    ? endVerdicts(state.network[kind], problems, answer, !status.source || status.returned, status.stopped)
    : undefined;
  // The camera left lately: End stays, so it cannot come back on its own.
  const dropped = !busy && !over && status.dropped;
  const { title, line, alert }: { title: string; line: string; alert?: boolean } = busy
    ? { title: "Ending", line: "Closing every channel. This takes a few seconds." }
    : unreachable
      ? { title: "Can't check right now", line: "To end, stop OBS or the phone app." }
      : over
      ? endedHeadline(problems, verdicts ?? {}, status.held, status.source, status.returned, status.unheard, unsaved.includes(kind))
      : dropped
        ? { title: "Camera stopped", line: "If it comes back, it goes live again. End it to stop that." }
        : headline(state.network[kind], kind, receiving, state.settings.privacy, status.silent);
  const instagramOff =
    !busy && !over && !unreachable && !status.silent &&
    state.network[kind].some((c) => c.channel === "instagram" && c.enabled && c.over);
  const instagramRetry =
    !busy && !over && !unreachable && !status.silent &&
    state.network[kind].some((c) => c.channel === "instagram" && c.enabled && c.retry);
  // By hand only: the site ends a live it made.
  const onInstagram = state.network[kind].some((c) => c.channel === "instagram" && c.enabled && c.ready && !c.auto);
  // The on air screen keeps to its own stream while Settings looks at the other.
  const main = streams[chosen === "public" ? "live" : "rehearsal"];
  const lost = main.unreachable || tooOld;
  const gone = ending !== chosen && main.dropped && (lost || !(main.held || !!ended[chosen]?.length));
  const onAir = ending === chosen || main.receiving || gone || (lost && aired === chosen);
  const seen = main.receiving || gone ? chosen : lost ? aired : null;
  if (seen !== aired) setAired(seen);
  if (seen && seen !== picked) setPicked(seen);
  // Ended after all, by another try here or from the phone app, which calls the site itself.
  if (endError?.open && state.status[endError.kind === "public" ? "live" : "rehearsal"].held) setEndError(null);
  if (!onAir && settingsOpen) setSettingsOpen(false);
  const covered = onAir && !settingsOpen;
  // With a stream to watch or stop, End has to be on screen, so this part goes first.
  const statusFirst = receiving || busy || over || dropped || unreachable;
  // A check is of a channel as it was set up then, and of the time before a stream.
  const stored = checks[kind];
  const marks = stored ? setupMarks(state, kind) : {};
  const changed = stored ? Object.keys(stored.channels).filter((c) => stored.marks[c] !== marks[c]) : [];
  if (stored && (receiving || changed.length)) {
    const left = Object.entries(stored.channels).filter(([c]) => !changed.includes(c));
    setChecks((old) => ({ ...old, [kind]: receiving ? undefined : { ...stored, channels: Object.fromEntries(left) } }));
  }
  const checked = stored;

  const openPane = (next: Channel | "more") => {
    if (!pane && !window.history.state?.adminPane) window.history.pushState({ adminPane: true }, "");
    paneReturn.current = { row: `pane-row-${next}`, scroll: pane ? (paneReturn.current?.scroll ?? 0) : window.scrollY };
    // The tab stays put under an open pane, whatever the stream does.
    setPicked(kind);
    if (settingsOpen) setLooked(kind);
    setPane(next);
  };
  const channelPane = pane === "more" ? null : pane;
  const PaneMark = channelPane && CHANNEL_MARKS[channelPane];
  const awayOnPhones = pane ? "underlg:hidden" : "";

  const moreLabel = statusFirst ? "Title and details" : "More details";

  const statusBlock = (
    <div key="status" className={`${stackClass} ${statusPlace} ${awayOnPhones}`}>
              <header aria-live="polite">
                <h1 ref={headingRef} tabIndex={-1} className={`text-xl font-bold outline-none lg:text-2xl [@media(max-height:700px)]:text-lg [@media(max-height:700px)]:leading-tight ${alert ? "text-red-700 dark:text-red-400" : "text-neutral-900 dark:text-white"}`}>{title}</h1>
                <p className={lineClass}>{line}</p>
                {over && onInstagram && (
                  <p className={lineClass}>
                    If Instagram was live, press End live video there too.
                  </p>
                )}
                {/* A pasted key, and End pressed somewhere else: nothing above says it. */}
                {verdicts?.facebook === "stopped" && !problems?.some((p) => p.channel === "facebook") && (
                  <p className={lineClass}>If Facebook was live, press End live video there too.</p>
                )}
              </header>
              {!receiving &&
                problems?.map((problem) => (
                  <Notice key={problem.channel} message={{ type: "error", text: problem.todo }} />
                ))}
              {unsaved.includes(kind) && (
                <Notice message={{ type: "error", text: "End could not be saved, so also stop OBS or the phone app." }} />
              )}
              {((over && status.held && !status.source) || (!busy && status.unreachable && status.savedEnd)) && (
                <div className="space-y-3">
                  {endError?.kind === kind && <Notice message={{ type: "error", text: endError.text }} />}
                  {/* A camera already told of the End stays off until it starts again, which the site cannot see now. */}
                  {status.unreachable && (
                    <p className={lineClass}>If the camera is on, stop it, and start it again after you press this.</p>
                  )}
                  <button type="button" disabled={lifting} onClick={() => goLiveAgain(kind)} className={secondaryButtonClass}>
                    Allow a new live
                  </button>
                </div>
              )}
              {(receiving || busy || dropped) && (
                <div className="flex flex-wrap gap-2">
                  {/* Both buttons share a row. What they open goes under it, never under the finger. */}
                  {endError?.kind === kind && (
                    <div className="order-1 basis-full">
                      <Notice message={{ type: "error", text: endError.text }} />
                    </div>
                  )}
                  {/* Keyed: a question asked on one tab never carries to the other. */}
                  <EndLive key={`end-${kind}`} kind={kind} ending={busy} onEnd={() => end(kind)} />
                  {/* Gone while the on air screen is up, so nothing it plays can reach the mic. */}
                  {receiving && !busy && !covered && !inLiveApp() && <Preview key={`preview-${kind}`} kind={kind} />}
                </div>
              )}
              {/* Under End, so the alert arriving never moves it. */}
              {(instagramOff || instagramRetry) && (
                <div className="space-y-1">
                  {restartError && <Notice message={{ type: "error", text: restartError }} />}
                  <button type="button" disabled={restarting} onClick={() => restartInstagram(kind)} className={primaryButtonClass}>
                    {instagramRetry ? "Try Instagram again" : "Start Instagram again"}
                  </button>
                  <p className={helperClass}>
                    {kind === "practice"
                      ? "This makes a new practice live."
                      : `This makes a new live. Followers may be notified${instagramRetry ? "" : " again"}.`}
                  </p>
                </div>
              )}
      <Channels
        kind={kind}
        receiving={receiving}
        ended={over}
        verdicts={verdicts}
        unended={receiving ? [] : (problems?.map((p) => p.channel) ?? [])}
        silent={status.silent || status.unheard}
        unknown={unreachable}
        state={{ ...state, status: streams }}
        now={now}
        reload={reload}
        open={channelPane}
        onToggle={(channel) => (pane === channel ? closePane() : openPane(channel))}
        checks={isFresh(checked, now) ? checked.channels : undefined}
      />
      {/* Under the channels, so neither moves what is above. One row of buttons, what they say under it. */}
      <div className="grid grid-cols-2 gap-x-2 gap-y-1">
        {!statusFirst && (
          <Preflight
            key={`check-${kind}`}
            kind={kind}
            checked={checked}
            now={now}
            onChecked={(result) => {
              setChecks((old) => ({ ...old, [kind]: { ...result, at: Date.now(), marks: setupMarks(state, kind) } }));
              setNow(Date.now());
            }}
          />
        )}
        {alarm.on && <Alarm alarm={alarm} wide={statusFirst} />}
      </div>
    </div>
  );

  return (
    <>
    {onAir && (
      <OnAir
        state={state}
        kind={chosen}
        unreachable={lost}
        hidden={settingsOpen}
        alarm={alarm}
        ending={ending === chosen}
        endError={endError?.kind === chosen ? endError.text : ""}
        onEnd={() => end(chosen)}
        instagramOff={instagramOff || instagramRetry}
        instagramRetry={instagramRetry}
        restarting={restarting}
        restartError={restartError}
        onRestart={() => restartInstagram(kind)}
        onSettings={() => {
          setLooked(null);
          setSettingsOpen(true);
        }}
      />
    )}
    {/* The on air screen shows the problems itself. */}
    {!covered && <AlarmBanner alarm={alarm} />}
    <div className={shellClass} inert={covered}>
      <div className={stackClass}>
        {onAir && (
          <button type="button" onClick={() => setSettingsOpen(false)} className={secondaryButtonClass}>
            Back to on air
          </button>
        )}
        <div className={awayOnPhones}>
          <AlarmTop alarm={alarm} />
        </div>
        {message && <Notice message={message} />}
        <NextStreamForm settings={state.settings} instagramAuto={state.instagramAuto} schedule={schedule} reload={reload}>
          {({ shared, notice, rest, saving, set }) => {
            const header = pane && (
              <div
                key="header"
                className={`flex min-h-11 items-center gap-3 lg:col-start-2 lg:row-start-1 lg:self-center ${channelPane ? "" : "lg:hidden"}`}
              >
                <button
                  type="button"
                  onClick={closePane}
                  className={`-ml-2 flex min-h-11 items-center gap-1 rounded px-2 text-neutral-700 dark:text-neutral-300 lg:hidden ${textBody} ${focusRingClass}`}
                >
                  <CaretLeftIcon size={16} aria-hidden />
                  Back
                </button>
                {PaneMark && <PaneMark className={brandIconClass} />}
                <h2
                  ref={paneHeadingRef}
                  tabIndex={-1}
                  className="min-w-0 text-xl font-bold text-neutral-900 outline-none dark:text-white"
                >
                  {channelPane ? CHANNEL_LABELS[channelPane] : moreLabel}
                </h2>
                {channelPane ? (
                  <button type="button" onClick={closePane} className={`ml-auto underlg:hidden ${secondaryButtonClass}`}>
                    Close
                  </button>
                ) : (
                  kind === "public" && !statusFirst && (
                    <button type="submit" form="stream-details" disabled={saving} className={`ml-auto ${primaryButtonClass}`}>
                      {saving ? "Saving..." : "Save"}
                    </button>
                  )
                )}
              </div>
            );
            const tabs = (
              <div key="tabs" className={`${tabsPlace} ${awayOnPhones}`}>
                <Segmented
                  label="Stream"
                  name="stream"
                  value={kind}
                  options={[
                    { value: "public", label: "Live", dot: live },
                    { value: "practice", label: "Rehearsal", dot: rehearsal },
                  ]}
                  onChange={(next) => {
                    setPicked(next);
                    if (settingsOpen) setLooked(next);
                    // Rehearsal has no details of its own to leave open.
                    if (pane === "more") closePane();
                  }}
                />
              </div>
            );
            // Both stay mounted when hidden, so typed text survives a tab switch or an open pane.
            const details = (
              <div key="details" className={channelPane ? "hidden" : formPlace}>
                <div hidden={kind !== "public"} className="space-y-3">
                  {/* On a phone with a stream to watch, the title gives its place on the page to End. */}
                  <div className={!!pane === statusFirst ? "" : "underlg:hidden"}>{shared}</div>
                  {notice}
                  <div className={pane ? "" : "underlg:hidden"}>{rest}</div>
                </div>
                {kind === "practice" && <p className={helperClass}>Title and thumbnail come from the Live tab.</p>}
              </div>
            );
            const parts = [
              header,
              tabs,
              ...(statusFirst ? [statusBlock, details] : [details, statusBlock]),
              kind === "public" && (
                <MoreRow key="more" label={moreLabel} set={set} onClick={() => openPane("more")} className={`lg:hidden ${awayOnPhones}`} />
              ),
              <div key="setups" className={channelPane ? "lg:col-start-2 lg:row-start-2" : "hidden"}>
                <ChannelSetups kind={kind} open={channelPane} state={state} now={now} reload={reload} />
              </div>,
            ];
            return <div className={columnsClass}>{parts}</div>;
          }}
        </NextStreamForm>
      </div>
    </div>
    </>
  );
}
