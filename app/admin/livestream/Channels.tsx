"use client";

import { useState, type ReactNode } from "react";
import { CaretRightIcon, SlidersHorizontalIcon } from "@phosphor-icons/react";
import { CHANNEL_MARKS } from "../../components/ChannelMarks";
import { CHANNEL_LABELS, type Channel, type ChannelState } from "../../lib/live-network";
import type { SocialKind } from "../../lib/social-destinations";
import FacebookConnect from "./FacebookConnect";
import InstagramConnect from "./InstagramConnect";
import SocialBlock from "./SocialBlock";
import type { Check } from "../../lib/preflight";
import TwitchConnect, { TwitchLabels } from "./TwitchConnect";
import YouTubeBlock, { usePlaylists } from "./YouTubeBlock";
import { channelStatus, shapesLabel, type Status, type Verdict, type Verdicts } from "./status";
import { FACEBOOK_STEPS, INSTAGRAM_STEPS, TWITCH_STEPS } from "./steps";
import type { PageState } from "./types";
import { useSaved } from "./useSaved";
import {
  Notice,
  brandIconClass,
  focusRingClass,
  helperClass,
  secondaryButtonClass,
  sendJson,
  textHelper,
} from "./ui";

const TONES = {
  ok: "text-blue-700 dark:text-blue-400",
  alert: "text-red-700 dark:text-red-400",
  quiet: "text-neutral-500 dark:text-neutral-400",
};
const WARN_MS = 14 * 86_400_000;

// Every row that opens something, the channels and More details, looks the same.
const rowClass = "flex items-center gap-2 rounded-lg px-2";
const rowButtonClass = `flex h-12 min-w-0 flex-1 items-center gap-3 rounded text-left [@media(max-height:600px)]:h-11 [@media(min-width:1600px)_and_(min-height:900px)]:h-14 ${focusRingClass}`;
const chevron = <CaretRightIcon size={16} aria-hidden className="shrink-0 text-neutral-400" />;

function facebookWarning(facebook: PageState["facebook"], now: number) {
  if (!facebook) return null;
  const left = facebook.expiresAt ? new Date(facebook.expiresAt).getTime() - now : Infinity;
  if (facebook.expired || left <= 0) return "Login expired";
  if (left > WARN_MS) return null;
  const days = Math.ceil(left / 86_400_000);
  return `Login expires in ${days} ${days === 1 ? "day" : "days"}`;
}

/** What the run says is wrong. A live that Instagram ended is not a settings problem. */
function instagramProblem(channels: ChannelState[]) {
  const instagram = channels.find((c) => c.channel === "instagram");
  return instagram?.over ? undefined : instagram?.note;
}

function CopyButton({ label, text }: { label: string; text: string }) {
  const [said, setSaid] = useState("");
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => setSaid("Copied"),
      () => setSaid("Could not copy"),
    );
  return (
    <button type="button" onClick={copy} onBlur={() => setSaid("")} className={secondaryButtonClass}>
      {said || label}
    </button>
  );
}

function ChannelSetup({
  channel,
  kind,
  state,
  now,
  playlists,
  reload,
}: {
  channel: Channel;
  kind: SocialKind;
  playlists: ReturnType<typeof usePlaylists>;
  state: PageState;
  now: number;
  reload: () => Promise<void>;
}): ReactNode {
  if (channel === "youtube") {
    const account = kind === "public" ? "main" : "practice";
    return <YouTubeBlock account={account} state={state} playlists={playlists} reload={reload} />;
  }
  const keys = (
    <SocialBlock
      platform={channel}
      kind={kind}
      saved={state.destinations[channel][kind]}
      now={now}
      reload={reload}
    />
  );
  if (channel === "facebook") {
    return (
      <>
        <p className={helperClass}>
          {state.facebook?.expired
            ? "Renew the login to have it made automatically again."
            : FACEBOOK_STEPS[kind][state.facebook ? "auto" : "manual"]}
        </p>
        <FacebookConnect facebook={state.facebook} reload={reload} />
        {!state.facebook && keys}
      </>
    );
  }
  if (channel === "twitch") {
    return (
      <div className="grid gap-x-8 gap-y-3 lg:grid-cols-2 lg:items-start">
        <div className="space-y-3">
          <p className={helperClass}>{TWITCH_STEPS[kind]}</p>
          <p className={helperClass}>
            Keep the /live chat off your shared screen. Twitch doesn&apos;t allow other sites&apos; chat on stream.
          </p>
          {keys}
          <TwitchConnect twitch={state.twitch} reload={reload} />
        </div>
        {kind === "public" && <TwitchLabels saved={state.settings.twitchLabels ?? []} reload={reload} />}
      </div>
    );
  }
  const auto = state.instagramAuto;
  // Its stream key sits with the tokens, under Connection settings.
  return (
    <>
      <p className={helperClass}>{INSTAGRAM_STEPS[kind][auto ? "auto" : "manual"]}</p>
      <div className="flex flex-wrap gap-2">
        {!auto && <CopyButton label="Copy title" text={state.settings.title || "Live"} />}
        {state.settings.greeting && <CopyButton label="Copy greeting" text={state.settings.greeting} />}
      </div>
      {state.settings.greeting && (
        <p className={helperClass}>Once live, paste the greeting as a comment, tap it and choose Pin comment.</p>
      )}
    </>
  );
}

function ChannelRow({
  channel,
  kind,
  receiving,
  ended,
  unended,
  verdict,
  silent,
  unknown,
  state,
  now,
  reload,
  open,
  onToggle,
  check,
}: {
  check?: Check;
  verdict?: Verdict;
  channel: ChannelState;
  kind: SocialKind;
  receiving: boolean;
  ended: boolean;
  unended: boolean;
  silent: boolean;
  unknown: boolean;
  state: PageState;
  now: number;
  reload: () => Promise<void>;
  open: boolean;
  onToggle: () => void;
}) {
  const [enabled, setEnabled, error] = useSaved(
    channel.enabled,
    (value) =>
      sendJson("/api/admin/livestream/channel", "POST", { platform: channel.channel, enabled: value }),
    reload,
  );
  const Mark = CHANNEL_MARKS[channel.channel];
  const name = CHANNEL_LABELS[channel.channel];
  const read = channelStatus({ ...channel, enabled }, kind, receiving, state.settings.privacy, ended, unended, silent, unknown, verdict);
  // After the camera drops, a privacy label in the on air colour would read as on air.
  const { dropped } = state.status[kind === "public" ? "live" : "rehearsal"];
  const usual: Status = dropped && !receiving && !ended && read.tone === "ok" ? { label: "No picture", tone: "alert" } : read;
  // Before a stream, a fresh check says more than where it would go.
  const asked = check && enabled && !receiving && !ended && !unknown ? check : undefined;
  const status: Status = asked
    ? asked.go
      ? { label: `Go. ${asked.text}`, tone: "ok" }
      : asked.unchecked
        ? { label: asked.untested ? "Not tested yet" : "Not checked", detail: asked.text, tone: "quiet" }
        : { label: "No go", detail: asked.text, tone: "alert" }
    : usual;
  const warning = channel.channel === "facebook" ? facebookWarning(state.facebook, now) : null;
  const noteId = `${kind}-${channel.channel}-note`;

  return (
    <li>
      <div className={`${rowClass} ${open ? "bg-neutral-100 dark:bg-neutral-800" : ""}`}>
        <button
          type="button"
          id={`pane-row-${channel.channel}`}
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={`${kind}-${channel.channel}-setup`}
          aria-describedby={status.detail || warning ? noteId : undefined}
          className={rowButtonClass}
        >
          <Mark className={brandIconClass} />
          <span className="block min-w-0 flex-1 leading-tight">
            <span className={`block font-semibold text-neutral-900 dark:text-white ${textHelper}`}>{name}</span>
            <span className={`block font-semibold ${textHelper} ${TONES[status.tone]}`}>{status.label}</span>
          </span>
          {chevron}
        </button>
        <label className="relative flex h-12 w-11 shrink-0 cursor-pointer items-center [@media(max-height:700px)]:h-11 [@media(min-width:1600px)_and_(min-height:900px)]:h-14">
          <input
            type="checkbox"
            role="switch"
            aria-label={`Send to ${name}`}
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="peer sr-only"
          />
          <span className="relative h-6 w-11 rounded-full bg-neutral-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-[#d4a553] peer-checked:after:translate-x-5 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#d4a553] motion-reduce:transition-none motion-reduce:after:transition-none dark:bg-neutral-700" />
        </label>
      </div>
      {/* Under its own row, in line with the name: the icon and both gaps in. */}
      {(status.detail || warning || error) && (
        <div className="pb-1 pl-12 pr-2 [@media(min-width:1600px)_and_(min-height:900px)]:pl-[52px]">
          {(status.detail || warning) && (
            <p id={noteId} className={textHelper}>
              {status.detail && <span className={`block ${TONES[status.tone]}`}>{status.detail}</span>}
              {warning && <span className={`block ${TONES.alert}`}>{warning}</span>}
            </p>
          )}
          {error && <Notice message={{ type: "error", text: error }} />}
        </div>
      )}
    </li>
  );
}

export function MoreRow({
  label,
  set,
  onClick,
  className = "",
}: {
  label: string;
  set: number;
  onClick: () => void;
  className?: string;
}) {
  return (
    <div className={`-mx-2 ${rowClass} ${className}`}>
      <button type="button" id="pane-row-more" onClick={onClick} className={rowButtonClass}>
        <SlidersHorizontalIcon aria-hidden className={`${brandIconClass} p-0.5 text-neutral-500 dark:text-neutral-400`} />
        <span className={`min-w-0 flex-1 font-semibold text-neutral-900 dark:text-white ${textHelper}`}>
          {label}{set ? `, ${set} set` : ""}
        </span>
        {chevron}
      </button>
      {/* The width of a switch, so this chevron sits under the others. */}
      <span aria-hidden className="w-11 shrink-0" />
    </div>
  );
}

export function ChannelSetups({
  kind,
  open,
  state,
  now,
  reload,
}: {
  kind: SocialKind;
  open: Channel | null;
  state: PageState;
  now: number;
  reload: () => Promise<void>;
}) {
  // Held here, above the Live and Rehearsal remount, so the list is asked for only once.
  const [wantPlaylists, setWantPlaylists] = useState(false);
  if (!wantPlaylists && open === "youtube" && kind === "public") setWantPlaylists(true);
  const playlists = usePlaylists(wantPlaylists);
  // All four stay mounted, so closing one keeps what was half typed in it.
  return state.network[kind].map(({ channel, shapes }) => (
    <section
      key={channel}
      id={`${kind}-${channel}-setup`}
      aria-label={`${CHANNEL_LABELS[channel]} setup`}
      hidden={open !== channel}
      className={channel === "youtube" || channel === "twitch" ? "max-w-xl lg:max-w-none" : "max-w-xl"}
    >
      {/* Keyed so a half typed stream key never carries from Live to Rehearsal. */}
      <div key={kind} className="space-y-3">
        <p className={helperClass}>{shapesLabel(shapes)}</p>
        <ChannelSetup
          channel={channel}
          kind={kind}
          playlists={playlists}
          state={state}
          now={now}
          reload={reload}
        />
      </div>
      {/* Outside the key: one login for both, fetched while the setup is still closed. */}
      {channel === "instagram" && (
        <InstagramConnect problem={instagramProblem(state.network[kind])} reload={reload}>
          {state.instagramAuto && <p className={helperClass}>Backup key, used only if making it fails.</p>}
          <SocialBlock
            key={kind}
            platform="instagram"
            kind={kind}
            saved={state.destinations.instagram[kind]}
            now={now}
            reload={reload}
          />
        </InstagramConnect>
      )}
    </section>
  ));
}

export default function Channels({
  kind,
  receiving,
  ended,
  unended,
  silent,
  unknown,
  state,
  now,
  reload,
  open,
  onToggle,
  checks,
  verdicts,
}: {
  verdicts?: Verdicts;
  checks?: Partial<Record<Channel, Check>>;
  kind: SocialKind;
  receiving: boolean;
  ended: boolean;
  unended: Channel[];
  silent: boolean;
  unknown: boolean;
  state: PageState;
  now: number;
  reload: () => Promise<void>;
  open: Channel | null;
  onToggle: (channel: Channel) => void;
}) {
  return (
    <section aria-label="Channels">
      <ul className="-mx-2">
        {/* One fixed order: a row must not move from under a thumb. */}
        {state.network[kind].map((channel) => (
          <ChannelRow
          check={checks?.[channel.channel]}
            key={channel.channel}
            channel={channel}
            kind={kind}
            receiving={receiving}
            ended={ended}
            unended={unended.includes(channel.channel)}
            verdict={verdicts?.[channel.channel]}
            silent={silent}
            unknown={unknown}
            state={state}
            now={now}
            reload={reload}
            open={open === channel.channel}
            onToggle={() => onToggle(channel.channel)}
          />
        ))}
      </ul>
      <p className={`mt-1 [@media(max-height:700px)]:hidden ${helperClass}`}>Switches apply to Live and Rehearsal.</p>
    </section>
  );
}
