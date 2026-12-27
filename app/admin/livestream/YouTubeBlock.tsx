"use client";

import { useEffect, useState } from "react";
import type { AdminState } from "../../lib/livestream";
import type { PageState } from "./types";
import { useSaved } from "./useSaved";
import {
  Notice,
  Select,
  checkRowClass,
  checkboxClass,
  helperClass,
  labelClass,
  secondaryButtonClass,
  sendJson,
  textBody,
  type Message,
} from "./ui";

const DEFAULTS = [
  { id: "embeddable", label: "Allow embedding" },
  { id: "dvr", label: "Let viewers rewind" },
  { id: "madeForKids", label: "Made for kids" },
] as const;

const saveDefault = (body: object) => sendJson("/api/admin/livestream/defaults", "POST", body);

type Playlists = { list: { id: string; title: string }[]; failed: boolean };

/** Asks YouTube once, the first time it is wanted. */
export function usePlaylists(wanted: boolean): Playlists {
  const [playlists, setPlaylists] = useState<Playlists>({ list: [], failed: false });
  useEffect(() => {
    if (!wanted) return;
    sendJson<{ playlists: Playlists["list"] }>("/api/admin/youtube/playlists", "GET")
      .then((data) => setPlaylists({ list: data.playlists, failed: false }))
      .catch(() => setPlaylists({ list: [], failed: true }));
  }, [wanted]);
  return playlists;
}

function PlaylistSelect({
  saved,
  playlists,
  reload,
}: {
  saved: string;
  playlists: Playlists;
  reload: () => Promise<void>;
}) {
  const [warnings, setWarnings] = useState<string[]>([]);
  const [value, setValue, error] = useSaved(
    saved,
    async (playlist) => {
      const reply = await sendJson<{ warnings?: string[] }>("/api/admin/livestream", "POST", { playlist });
      setWarnings(reply.warnings ?? []);
    },
    reload,
  );
  return (
    <div>
      <label htmlFor="streamPlaylist" className={labelClass}>
        Playlist
      </label>
      <Select id="streamPlaylist" value={value} onChange={(e) => setValue(e.target.value)}>
        <option value="">None</option>
        {playlists.list.map((playlist) => (
          <option key={playlist.id} value={playlist.id}>
            {playlist.title}
          </option>
        ))}
        {/* A saved choice stays choosable while the list loads or if it cannot. */}
        {value && !playlists.list.some((playlist) => playlist.id === value) && (
          <option value={value}>Saved playlist</option>
        )}
      </Select>
      {playlists.failed && <span className={`mt-1 block ${helperClass}`}>Playlists could not be loaded.</span>}
      {error && <Notice message={{ type: "error", text: error }} />}
      {warnings.length > 0 && <Notice message={{ type: "error", text: warnings.join(" ") }} />}
    </div>
  );
}

function DefaultCheck({
  id,
  label,
  checked,
  reload,
}: {
  id: (typeof DEFAULTS)[number]["id"];
  label: string;
  checked: boolean;
  reload: () => Promise<void>;
}) {
  const [value, setValue, error] = useSaved(checked, (next) => saveDefault({ [id]: next }), reload);
  return (
    <>
      <label className={checkRowClass}>
        <input
          type="checkbox"
          checked={value}
          onChange={(e) => setValue(e.target.checked)}
          className={checkboxClass}
        />
        <span className={`${textBody} text-neutral-900 dark:text-white`}>{label}</span>
      </label>
      {error && <Notice message={{ type: "error", text: error }} />}
    </>
  );
}

export default function YouTubeBlock({
  account,
  state,
  playlists,
  reload,
}: {
  account: keyof AdminState["channels"];
  state: PageState;
  playlists: Playlists;
  reload: () => Promise<void>;
}) {
  const [privacy, setPrivacy, privacyError] = useSaved(
    state.settings.privacy,
    (value) => saveDefault({ privacy: value }),
    reload,
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const channel = state.channels[account];

  const createTall = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await sendJson("/api/admin/youtube/tall", "POST", {});
      await reload().catch(() => undefined);
    } catch (error) {
      setMessage({
        type: "error",
        text: `Not created: ${error instanceof Error ? error.message : "unknown error"}`,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-x-8 gap-y-3 lg:grid-cols-2 lg:items-start">
      <div className="space-y-3">
        {account === "main" ? (
          <>
            <div>
              <label htmlFor="youtube-privacy" className={labelClass}>
                YouTube only: Facebook and Twitch stay public
              </label>
              <Select
                id="youtube-privacy"
                value={privacy}
                onChange={(e) => setPrivacy(e.target.value as typeof privacy)}
              >
                <option value="public">Public</option>
                <option value="unlisted">Unlisted</option>
                <option value="private">Private</option>
              </Select>
              {privacyError && <Notice message={{ type: "error", text: privacyError }} />}
            </div>
            <PlaylistSelect saved={state.settings.playlist ?? ""} playlists={playlists} reload={reload} />
          </>
        ) : (
          <p className={helperClass}>Made automatically as Private.</p>
        )}

        <p className={`${helperClass} break-words`}>{channel ? `Account: ${channel}` : "Not connected."}</p>
        <div className="flex flex-wrap gap-2">
          {account === "main" && (
            <a href="/api/admin/youtube/connect" className={secondaryButtonClass}>
              {channel ? "Switch account" : "Connect YouTube"}
            </a>
          )}
          {!state.youtubeTall[account] && channel && (
            <button type="button" onClick={createTall} disabled={busy} className={secondaryButtonClass}>
              {busy ? "Creating..." : "Create tall stream"}
            </button>
          )}
        </div>
        {state.youtubeTall[account] && (
          <p className={helperClass}>
            On YouTube Studio, turn on Vertical before you start and choose the Portfolio relay tall key.
          </p>
        )}
        {message && <Notice message={message} />}
      </div>

      <div>
        {DEFAULTS.map(({ id, label }) => (
          <DefaultCheck key={id} id={id} label={label} checked={state.settings[id]} reload={reload} />
        ))}
        <p className={helperClass}>These three apply to Live and Rehearsal.</p>
      </div>
    </div>
  );
}
