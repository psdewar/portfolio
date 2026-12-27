"use client";

import { useState } from "react";
import {
  SOCIAL_LABELS,
  type SocialDestinationState,
  type SocialKind,
  type SocialPlatform,
} from "../../lib/social-destinations";
import {
  Notice,
  helperClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  sendJson,
  type Message,
} from "./ui";

const KEY_HINTS = { instagram: undefined, facebook: "FB-...", twitch: "live_..." };

function savedAgo(savedAt: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - new Date(savedAt).getTime()) / 60000));
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}

export default function SocialBlock({
  platform,
  kind,
  saved,
  now,
  reload,
}: {
  platform: SocialPlatform;
  kind: SocialKind;
  saved: SocialDestinationState | null;
  now: number;
  reload: () => Promise<void>;
}) {
  const [url, setUrl] = useState("");
  const [key, setKey] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const needsUrl = platform === "instagram";
  const showInputs = !saved || editing;
  const id = `${platform}-${kind}`;

  const close = () => {
    setUrl("");
    setKey("");
    setEditing(false);
  };

  const run = async (action: () => Promise<unknown>, failure: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      await reload().catch(() => undefined);
      close();
    } catch (error) {
      setMessage({
        type: "error",
        text: `${failure}: ${error instanceof Error ? error.message : "unknown error"}`,
      });
    } finally {
      setBusy(false);
    }
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    run(
      () => sendJson("/api/admin/livestream/social", "POST", { platform, kind, url, key }),
      "Not saved",
    );
  };

  const clear = () =>
    run(
      () => sendJson(`/api/admin/livestream/social?platform=${platform}&kind=${kind}`, "DELETE"),
      "Not cleared",
    );

  return (
    <form onSubmit={save} className="space-y-3">
      {saved && (
        <p className={helperClass}>
          Key ending {saved.tail}, saved {savedAgo(saved.savedAt, now)}.
        </p>
      )}
      {showInputs && needsUrl && (
        <div>
          <label htmlFor={`${id}-url`} className={labelClass}>
            {SOCIAL_LABELS[platform]} stream URL
          </label>
          <input
            id={`${id}-url`}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="rtmps://"
            autoComplete="off"
            required
            autoFocus={editing}
            className={inputClass}
          />
        </div>
      )}
      {showInputs && (
        <div>
          <label htmlFor={`${id}-key`} className={labelClass}>
            {platform === "facebook" ? "Stream key or ingest URL" : "Stream key"}
          </label>
          <input
            id={`${id}-key`}
            type="password"
            placeholder={KEY_HINTS[platform]}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            autoComplete="off"
            required
            autoFocus={editing && !needsUrl}
            className={inputClass}
          />
        </div>
      )}
      {message && <Notice message={message} />}
      <div className="flex flex-wrap gap-2">
        {showInputs ? (
          <>
            <button key="save" type="submit" disabled={busy || (needsUrl && !url) || !key} className={primaryButtonClass}>
              Save key
            </button>
            {saved && (
              <button type="button" onClick={close} disabled={busy} className={secondaryButtonClass}>
                Cancel
              </button>
            )}
          </>
        ) : (
          <>
            <button key="replace" type="button" onClick={() => setEditing(true)} className={secondaryButtonClass}>
              Replace key
            </button>
            <button type="button" onClick={clear} disabled={busy} className={secondaryButtonClass}>
              Clear
            </button>
          </>
        )}
      </div>
    </form>
  );
}
