"use client";

import { useEffect, useState } from "react";
import { GlobeIcon } from "@phosphor-icons/react";
import { AdlibChat } from "../../components/AdlibChat";
import { CHANNEL_MARKS } from "../../components/ChannelMarks";
import StayConnected from "../../components/StayConnected";
import { useAdlibSocket } from "../../hooks/useAdlibSocket";
import { CHANNEL_LABELS, type Channel, type ChannelState } from "../../lib/live-network";
import type { SocialKind } from "../../lib/social-destinations";
import { AlarmTop, type AlarmState } from "./Alarm";
import { INSTAGRAM_STARTING_MS, signalNote, STARTING_MS, type Problem } from "./alarmRules";
import EndLive from "./EndLive";
import { Watch } from "./Preview";
import { channelStatus, type Status } from "./status";
import type { PageState } from "./types";
import { secondaryButtonClass, textBody } from "./ui";

// Every reconnect passes through "Not confirmed yet": it is a fault only when it lasts.
const PENDING = "Not confirmed yet";
const PENDING_QUIET_MS = 30_000;

function Pending() {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), PENDING_QUIET_MS);
    return () => clearTimeout(timer);
  }, []);
  return <span className={late ? "text-red-700 dark:text-red-400" : "text-neutral-600 dark:text-neutral-400"}>{PENDING}</span>;
}

// Enough to read back through, few enough for a phone to hold all night.
const KEEP_COMMENTS = 300;

/** `sent`: video is going there and the site cannot ask whether it is on air. */
// A narrow phone held upright: smaller and closer, so all five fit the same height.
const NARROW_LIST = "[@media(orientation:portrait)_and_(max-width:369px)]:gap-x-2 [@media(orientation:portrait)_and_(max-width:369px)]:gap-y-0";
const NARROW_ROW =
  "[@media(orientation:portrait)_and_(max-width:369px)]:text-sm [@media(orientation:portrait)_and_(max-width:369px)]:leading-[18px]";
const NARROW_MARK =
  "[@media(orientation:portrait)_and_(max-width:369px)]:h-[18px] [@media(orientation:portrait)_and_(max-width:369px)]:w-[18px]";

type Entry = { key: Channel | "website"; name: string; word: string; sent?: boolean };

/** The page's own status rules, said in the fewest words. An empty word is on air. */
function word(status: Status): string {
  if (status.tone === "ok") return "";
  if (status.label === "Unknown") return "Can't check";
  if (["Off air", "Partly on air", "Press Go live", "Check it", "Not set up", "No answer"].includes(status.label)) {
    return status.label;
  }
  return PENDING;
}

/** A first start, still inside the time the alarm allows it. */
function starting(c: ChannelState, status: Status, since: number | null) {
  if (!["Starting", "Sending"].includes(status.label) || c.retry || c.urgent || !since) return false;
  return Date.now() - since < (c.auto ? INSTAGRAM_STARTING_MS : STARTING_MS);
}

/** `seen`: channels this screen has had on air, or has found wrong. They are never "Starting" again. */
function entries(state: PageState, kind: SocialKind, unreachable: boolean, seen: Set<string>, wrong: Problem[]): Entry[] {
  const room = kind === "public" ? state.status.live : state.status.rehearsal;
  const channels = state.network[kind]
    .filter((c) => c.enabled)
    .map((c) => {
      const id = `${kind === "public" ? "live" : "rehearsal"}:${c.channel}`;
      const status = channelStatus(c, kind, room.receiving, state.settings.privacy, false, false, room.silent, unreachable);
      // Platforms can hold a live open for a while after the feed stops, so only the feed is spoken for.
      let said = !unreachable && !room.silent && !room.receiving ? "No picture" : word(status);
      if (!said || wrong.some((p) => p.key.startsWith(`${id}:`))) seen.add(id);
      if (said === PENDING && !seen.has(id) && starting(c, status, room.since)) said = "Starting";
      return { key: c.channel, name: CHANNEL_LABELS[c.channel], word: said, sent: !said && c.confirm !== "yes" };
    });
  const website = unreachable ? "Can't check" : !room.receiving ? "Off air" : "";
  return [...channels, { key: "website" as const, name: "Website", word: website, sent: false }];
}

const mark = (key: Entry["key"]) => (key === "website" ? GlobeIcon : CHANNEL_MARKS[key]);

/** One line or one button: what to do about a problem. */
function advice(problem: Problem, state: PageState, kind: SocialKind) {
  const [, subject, type] = problem.key.split(":");
  if (subject === "camera") return "Open the phone app or OBS again.";
  if (subject === "server") return "Keep going. Checking again by itself.";
  if (subject === "unknown") return "To end, stop OBS or the phone app.";
  if (subject === "sound") return "Check the mic and the sound mixer in OBS or the phone app.";
  if (subject === "picture") return "Check the camera in OBS or the phone app.";
  if (subject === "upload") return "Check the internet where the camera is.";
  if (type === "setup") return "Set it up in Settings, or switch it off.";
  if (type === "off") return "Trying again by itself.";
  if (type === "note") return state.network[kind].find((c) => c.channel === subject)?.note ?? "";
  return "Still checking.";
}

function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ""}${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

function TimeOnAir({ since }: { since: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <span aria-label="Time on air" className="min-w-[4.5rem] text-lg font-semibold tabular-nums">
      {since ? clock(now - since) : ""}
    </span>
  );
}

/** The one screen while live: comments first, then what is wrong, then End. Never makes a sound. */
export default function OnAir({
  state,
  kind,
  unreachable,
  hidden,
  alarm,
  ending,
  endError,
  onEnd,
  instagramOff,
  instagramRetry,
  restarting,
  restartError,
  onRestart,
  onSettings,
}: {
  state: PageState;
  kind: SocialKind;
  unreachable: boolean;
  hidden: boolean;
  alarm: AlarmState;
  ending: boolean;
  endError: string;
  onEnd: () => void;
  instagramOff: boolean;
  instagramRetry: boolean;
  restarting: boolean;
  restartError: string;
  onRestart: () => void;
  onSettings: () => void;
}) {
  const path = kind === "public" ? "live" : "rehearsal";
  const room = state.status[path];
  // A hidden screen rings only while it is up with a show that has not been ended.
  const { onScreen } = alarm;
  useEffect(() => (room.held ? undefined : onScreen()), [room.held, onScreen]);
  const [signIn, setSignIn] = useState(false);
  const socket = useAdlibSocket(() => setSignIn(true), path, KEEP_COMMENTS);
  const [picture, setPicture] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const [seen] = useState(() => new Set<string>());
  const all = entries(state, kind, unreachable, seen, alarm.problems);
  const fine = all.every((e) => !e.word);
  const unchecked = all.filter((e) => e.sent).map((e) => e.name);
  const sure = all.length - unchecked.length;
  const wrong = alarm.problems.filter((p) => !(instagramOff && p.key === `${path}:instagram:off`));
  // Alone, its button sits beside Quiet, where a small phone cannot cover it.
  const lone = wrong.length === 1 && !endError && !instagramOff && /:(sound|picture):/.test(wrong[0].key);
  const purposeButton = (key: string, className: string) => (
    <button type="button" onClick={() => alarm.onPurpose(key)} className={`min-h-11 rounded-lg bg-white font-bold text-red-800 ${className}`}>
      This is on purpose
    </button>
  );
  const trouble = !!endError || instagramOff || wrong.length > 0;
  // While the stream cannot be checked, the time runs on from the start last known.
  const [start, setStart] = useState<{ path: string; since: number | null }>({ path, since: null });
  const since = unreachable ? (start.path === path ? start.since : null) : room.receiving ? room.since : null;
  if (!unreachable && (start.since !== since || start.path !== path)) setStart({ path, since });
  const readers = room.comments;
  // With no answer, or no video to read beside, the last readings say nothing.
  const blind = unreachable || room.silent || !room.receiving;
  const note = unreachable ? "" : signalNote(room, path, alarm.purpose, alarm.warned[path]);
  const listening = blind ? [] : state.network[kind].filter((c) => c.enabled && readers?.[c.channel] === "ok");
  const deaf = blind ? [] : state.network[kind].filter((c) => c.enabled && readers?.[c.channel] !== "ok");

  return (
    <section
      aria-label="On air"
      className={`fixed inset-0 z-40 grid-cols-[minmax(0,1fr)] bg-white pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] text-neutral-900 dark:bg-neutral-950 dark:text-white landscape:grid-cols-[minmax(0,1fr)_14rem] [@media(orientation:landscape)_and_(max-width:479px)]:grid-cols-[minmax(0,1fr)_8rem] ${
        kind === "practice"
          ? "grid-rows-[auto_auto_minmax(0,1fr)] border-8 border-blue-600 landscape:grid-rows-[auto_minmax(0,1fr)]"
          : "grid-rows-[auto_minmax(0,1fr)] landscape:grid-rows-[minmax(0,1fr)]"
      } ${hidden ? "hidden" : "grid"}`}
    >
      {/* Read from two metres: nothing else on the screen looks like this. */}
      {kind === "practice" && (
        <p className="bg-blue-600 px-3 pb-1 text-center text-3xl [@media(max-height:480px)]:text-base font-extrabold uppercase tracking-widest text-white landscape:col-start-1 landscape:row-start-1">
          Rehearsal
        </p>
      )}
      <div
        className={`relative z-20 flex min-w-0 flex-col gap-2 px-3 py-2 landscape:col-start-2 landscape:row-start-1 ${
          kind === "practice" ? "landscape:row-span-2" : ""
        }`}
      >
        <AlarmTop alarm={alarm} />
        <div aria-live="polite" className="flex h-14 shrink-0 items-center overflow-hidden [@media(orientation:portrait)_and_(max-height:480px)]:hidden [@media(orientation:landscape)_and_(max-height:260px)]:hidden landscape:h-36 [@media(orientation:landscape)_and_(max-height:340px)]:h-28">
          {fine ? (
            <p className={textBody}>
              {kind === "public" ? "On air" : "Rehearsing"} on {sure} {sure === 1 ? "channel" : "channels"}
              {unchecked.length > 0 && `. Can't check ${unchecked.join(", ")}.`}
            </p>
          ) : (
            <ul className={`flex flex-wrap items-center gap-x-3 gap-y-1 landscape:flex-col landscape:items-start [@media(orientation:landscape)_and_(max-height:340px)]:gap-y-0 ${NARROW_LIST} ${
              // The rehearsal border takes 16px, enough to push the last mark onto a third row.
              kind === "practice" ? "[@media(orientation:portrait)_and_(max-width:377px)]:gap-x-2" : ""
            }`}>
              {all.map(({ key, name, word, sent }) => {
                const Mark = mark(key);
                return (
                  <li key={key} className={`flex items-center gap-1 text-base font-semibold leading-6 [@media(orientation:landscape)_and_(max-height:340px)]:text-sm [@media(orientation:landscape)_and_(max-height:340px)]:leading-5 ${NARROW_ROW}`}>
                    <Mark className={`h-6 w-6 shrink-0 [@media(orientation:landscape)_and_(max-height:340px)]:h-5 [@media(orientation:landscape)_and_(max-height:340px)]:w-5 ${NARROW_MARK}`} />
                    <span className={word && word !== "Starting" ? "text-red-700 dark:text-red-400" : word || sent ? "text-neutral-600 dark:text-neutral-400" : "sr-only"}>
                      <span className="sr-only">{name}: </span>
                      {word === PENDING ? <Pending /> : word || (sent ? "Sending" : "On air")}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="relative flex flex-wrap items-center gap-2 [&>[role=group]]:absolute [&>[role=group]]:inset-x-0 [&>[role=group]]:top-full [&>[role=group]]:z-30 [&>[role=group]]:mt-2 [&>[role=group]]:rounded-lg [&>[role=group]]:bg-white [&>[role=group]]:p-3 [&>[role=group]]:shadow-xl dark:[&>[role=group]]:bg-neutral-900 [@media(orientation:landscape)_and_(max-height:430px)]:[&>[role=group]]:fixed [@media(orientation:landscape)_and_(max-height:430px)]:[&>[role=group]]:left-auto [@media(orientation:landscape)_and_(max-height:430px)]:[&>[role=group]]:top-auto [@media(orientation:landscape)_and_(max-height:430px)]:[&>[role=group]]:bottom-0 [@media(orientation:landscape)_and_(max-height:430px)]:[&>[role=group]]:mt-0 [@media(orientation:landscape)_and_(max-height:430px)]:[&>[role=group]]:w-56">
          <EndLive key={kind} kind={kind} ending={ending} onEnd={onEnd} />
          <TimeOnAir since={since} />
          <div className="ml-auto flex gap-2 landscape:ml-0 landscape:w-full [@media(orientation:portrait)_and_(max-height:480px)]:hidden [@media(orientation:landscape)_and_(max-height:260px)]:hidden [@media(orientation:landscape)_and_(max-width:479px)]:hidden">
            <button
              type="button"
              aria-pressed={picture}
              onClick={() => setPicture(!picture)}
              className={`${secondaryButtonClass} !px-2 text-sm leading-tight`}
            >
              {/* Both labels hold the width, so nothing shifts when tapped. */}
              <span className="grid [&>span]:col-start-1 [&>span]:row-start-1">
                <span className={picture ? "invisible" : ""}>Show picture</span>
                <span className={picture ? "" : "invisible"}>Hide picture</span>
              </span>
            </button>
            <button type="button" onClick={onSettings} className={`${secondaryButtonClass} !px-2 text-sm`}>
              Settings
            </button>
          </div>
        </div>
        <p className="flex h-6 shrink-0 items-center gap-1 overflow-hidden whitespace-nowrap text-sm text-neutral-600 dark:text-neutral-400 landscape:h-auto landscape:flex-wrap landscape:whitespace-normal">
          Comments:
          <GlobeIcon aria-label={socket.connected ? "Website" : "Website not connected"} className="h-4 w-4 shrink-0" />
          {listening.map((c) => {
            const Mark = CHANNEL_MARKS[c.channel];
            return <Mark key={c.channel} aria-label={CHANNEL_LABELS[c.channel]} className="h-4 w-4 shrink-0" />;
          })}
          {blind && (
            <span className="ml-2 min-w-0 truncate font-semibold text-red-700 dark:text-red-400">
              {!socket.connected && "Not from Website. "}Can&apos;t check the rest
            </span>
          )}
          {!blind && (deaf.length > 0 || !socket.connected) && (
            <span className="ml-2 min-w-0 truncate font-semibold text-red-700 dark:text-red-400">
              Not from {[...(socket.connected ? [] : ["Website"]), ...deaf.map((c) => CHANNEL_LABELS[c.channel])].join(", ")}
            </span>
          )}
        </p>
        {/* Always holds its line, so nothing moves when a note arrives. */}
        <p className="min-h-5 shrink-0 text-sm leading-5 text-neutral-600 dark:text-neutral-400">{note}</p>
      </div>

      <div
        className={`relative min-h-0 landscape:col-start-1 ${
          kind === "practice" ? "landscape:row-start-2" : "landscape:row-start-1"
        }`}
      >
        <AdlibChat key={path} socket={socket} textClassName="text-2xl xl:text-4xl" rowClassName="py-1 leading-snug" steady />
        {/* Over the comments, so nothing moves when it arrives. */}
        {(trouble || picture) && (
          <div className="absolute inset-x-0 top-0 z-10 max-h-[max(3.5rem,calc(100%-4.75rem))] overflow-y-auto">
            {trouble && (
              <div role="alert" className="space-y-3 bg-red-700 p-4 text-white">
                {endError && <p className="text-lg font-bold leading-snug sm:text-2xl sm:leading-tight">{endError}</p>}
                {instagramOff && (
                  <div className="space-y-2">
                    <p className="text-2xl font-bold leading-tight">{instagramRetry ? "Instagram has no live" : "Instagram is off air"}</p>
                    {restartError && <p className={textBody}>{restartError}</p>}
                    <button
                      type="button"
                      disabled={restarting}
                      onClick={onRestart}
                      className="min-h-11 rounded-lg bg-white px-4 py-2 text-lg font-bold text-red-800 disabled:opacity-60"
                    >
                      {instagramRetry ? "Try Instagram again" : "Start Instagram again"}
                    </button>
                    <p className="text-sm">
                      {kind === "practice"
                        ? "This makes a new practice live."
                        : `This makes a new live. Followers may be notified${instagramRetry ? "" : " again"}.`}
                      {instagramRetry && " Or save a key in Settings and go live by hand."}
                    </p>
                  </div>
                )}
                {wrong.map((problem) => (
                  <div key={problem.key}>
                    <p className="text-2xl font-bold leading-tight">{problem.text}</p>
                    <p className="text-lg leading-snug">
                      {advice(problem, state, problem.key.startsWith("live:") ? "public" : "practice")}
                    </p>
                    {!lone && /:(sound|picture):/.test(problem.key) && purposeButton(problem.key, "mt-1 px-4 py-2 text-lg")}
                  </div>
                ))}
                {(alarm.texts.length > 0 || lone) && (
                  <div className="sticky bottom-0 -mx-4 !-mb-4 !mt-0 flex gap-2 bg-red-700 px-4 pb-4 pt-2">
                    {lone && purposeButton(wrong[0].key, "px-2 py-1 text-sm leading-tight")}
                    {alarm.texts.length > 0 && (
                      <button type="button" onClick={alarm.gotIt} className="min-h-11 rounded-lg border-2 border-white px-4 py-1 font-bold [@media(max-width:359px)]:px-2 [@media(max-width:359px)]:text-sm">
                        Quiet the alarm
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
            {picture && (
              <div className="ml-auto w-40 p-2 landscape:w-56">
                <Watch key={`${kind}-${attempt}`} kind={kind} context={null} look onRetry={() => setAttempt(attempt + 1)} />
              </div>
            )}
          </div>
        )}
      </div>

      {signIn && !alarm.texts.length && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={() => setSignIn(false)}>
          <div onClick={(e) => e.stopPropagation()}>
            <StayConnected isModal shouldShow purpose="chat" onClose={() => setSignIn(false)} />
          </div>
        </div>
      )}
    </section>
  );
}
