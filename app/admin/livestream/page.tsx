"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CaretLeftIcon } from "@phosphor-icons/react";
import { CHANNEL_MARKS } from "../../components/ChannelMarks";
import { useVisibleInterval } from "../../hooks/useVisibleInterval";
import type { EndProblem } from "../../lib/livestream";
import type { SocialKind } from "../../lib/social-destinations";
import { CHANNEL_LABELS, type Channel } from "../../lib/live-network";
import Channels, { ChannelSetups, MoreRow } from "./Channels";
import EndLive from "./EndLive";
import Preview from "./Preview";
import NextStreamForm from "./NextStreamForm";
import Segmented from "./Segmented";
import { endedHeadline, headline } from "./status";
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

type Ended = Partial<Record<SocialKind, EndProblem[]>>;
const PROBLEMS_KEY = "live-end-problems";
const UNSAVED_KEY = "live-end-unsaved";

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
  const [picked, setPicked] = useState<SocialKind | null>(null);
  // The one thing open: a channel's settings, or on a phone the rest of the details.
  const [pane, setPane] = useState<Channel | "more" | null>(null);
  const paneHeadingRef = useRef<HTMLHeadingElement>(null);
  const paneReturn = useRef<{ row: string; scroll: number } | null>(null);
  const closing = useRef(false);
  const [ending, setEnding] = useState<SocialKind | null>(null);
  const [ended, setEnded] = useState<Ended>({});
  const [endError, setEndError] = useState<{ kind: SocialKind; text: string } | null>(null);
  const [unsaved, setUnsaved] = useState<SocialKind[]>([]);
  const [lifting, setLifting] = useState(false);
  const [focusResult, setFocusResult] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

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
  }, [keepEnded, keepUnsaved]);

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

  useVisibleInterval(() => {
    reload().catch(() => undefined);
  }, 15000);

  // After End, the keyboard goes to what happened: the button that was pressed is gone.
  useEffect(() => {
    if (!focusResult || ending) return;
    headingRef.current?.focus();
    setFocusResult(false);
  }, [focusResult, ending]);

  // Each fresh load asks again about what is still marked, and unmarks what has closed since.
  useEffect(() => {
    for (const target of ["public", "practice"] as const) {
      if (!ended[target]?.length) continue;
      sendJson<{ closed: Channel[] }>(`/api/admin/livestream/end?kind=${target}`, "GET")
        .then(({ closed }) =>
          keepEnded((old) => ({ ...old, [target]: old[target]?.filter((p) => !closed.includes(p.channel)) })),
        )
        .catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const end = async (target: SocialKind) => {
    setPicked(target);
    setEnding(target);
    setEndError(null);
    try {
      const reply = await sendJson<{ problems: EndProblem[]; unsaved?: boolean }>("/api/admin/livestream/end", "POST", {
        kind: target,
      });
      const { problems } = reply;
      keepUnsaved((old) => (reply.unsaved ? [...old, target] : old.filter((k) => k !== target)));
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
      setEndError({ kind: target, text: e instanceof Error ? e.message : "Could not end it" });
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
  const rehearsalOnly =
    (rehearsal || state.status.rehearsal.held || state.status.rehearsal.dropped || !!ended.practice?.length) &&
    !(live || state.status.live.held || (state.status.live.dropped && !rehearsal) || !!ended.public?.length);
  const kind = picked ?? (rehearsalOnly ? "practice" : "public");
  const status = kind === "public" ? state.status.live : state.status.rehearsal;
  const { receiving } = status;
  const busy = ending === kind;
  const problems = ended[kind];
  const unreachable = status.unreachable || misses >= 2;
  const over = !busy && !unreachable && (status.held || !!problems?.length);
  // The camera left lately: End stays, so it cannot come back on its own.
  const dropped = !busy && !over && status.dropped;
  const { title, line } = busy
    ? { title: "Ending", line: "Closing every channel. This takes a few seconds." }
    : unreachable
      ? { title: "Can't check right now", line: "To end, stop OBS or the phone app." }
      : over
      ? endedHeadline(problems, status.held, status.source, status.returned, status.unheard, unsaved.includes(kind))
      : dropped
        ? { title: "Camera stopped", line: "If it comes back, it goes live again. End it to stop that." }
        : headline(state.network[kind], kind, receiving, state.settings.privacy, status.silent);
  const onInstagram = state.network[kind].some((c) => c.channel === "instagram" && c.enabled && c.ready);
  // With a stream to watch or stop, End has to be on screen, so this part goes first.
  const statusFirst = receiving || busy || over || dropped || unreachable;

  const openPane = (next: Channel | "more") => {
    if (!pane && !window.history.state?.adminPane) window.history.pushState({ adminPane: true }, "");
    paneReturn.current = { row: `pane-row-${next}`, scroll: pane ? (paneReturn.current?.scroll ?? 0) : window.scrollY };
    // The tab stays put under an open pane, whatever the stream does.
    setPicked(kind);
    setPane(next);
  };
  const channelPane = pane === "more" ? null : pane;
  const PaneMark = channelPane && CHANNEL_MARKS[channelPane];
  const awayOnPhones = pane ? "underlg:hidden" : "";

  const moreLabel = statusFirst ? "Title and details" : "More details";

  const statusBlock = (
    <div key="status" className={`${stackClass} ${statusPlace} ${awayOnPhones}`}>
              <header aria-live="polite">
                <h1 ref={headingRef} tabIndex={-1} className="text-xl font-bold text-neutral-900 outline-none lg:text-2xl dark:text-white [@media(max-height:600px)]:text-lg [@media(max-height:600px)]:leading-tight">{title}</h1>
                <p className={lineClass}>{line}</p>
                {over && onInstagram && (
                  <p className={lineClass}>
                    If Instagram was live, press End live video there too.
                  </p>
                )}
              </header>
              {!receiving &&
                problems?.map((problem) => (
                  <Notice key={problem.channel} message={{ type: "error", text: problem.todo }} />
                ))}
              {unsaved.includes(kind) && (
                <Notice message={{ type: "error", text: "End could not be saved, so also stop OBS or the phone app." }} />
              )}
              {over && status.held && !status.source && (
                <div className="space-y-3">
                  {endError?.kind === kind && <Notice message={{ type: "error", text: endError.text }} />}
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
                  {receiving && !busy && <Preview key={`preview-${kind}`} kind={kind} />}
                </div>
              )}
      <Channels
        kind={kind}
        receiving={receiving}
        ended={over}
        unended={receiving ? [] : (problems?.map((p) => p.channel) ?? [])}
        silent={status.silent || status.unheard}
        unknown={unreachable}
        state={state}
        now={now}
        reload={reload}
        open={channelPane}
        onToggle={(channel) => (pane === channel ? closePane() : openPane(channel))}
      />
    </div>
  );

  return (
    <div className={shellClass}>
      <div className={stackClass}>
        {message && <Notice message={message} />}
        <NextStreamForm settings={state.settings} schedule={schedule} reload={reload}>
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
  );
}
