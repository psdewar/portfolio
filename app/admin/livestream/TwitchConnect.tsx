"use client";

import { useState } from "react";
import { TWITCH_LABELS } from "../../lib/live-network";
import type { PageState } from "./types";
import { useSaved } from "./useSaved";
import {
  Notice,
  checkRowClass,
  checkboxClass,
  helperClass,
  secondaryButtonClass,
  sendJson,
  textBody,
  type Message,
} from "./ui";

export function TwitchLabels({ saved, reload }: { saved: string[]; reload: () => Promise<void> }) {
  const [warnings, setWarnings] = useState<string[]>([]);
  const [labels, setLabels, error] = useSaved(
    saved,
    async (twitchLabels) => {
      const reply = await sendJson<{ warnings?: string[] }>("/api/admin/livestream", "POST", { twitchLabels });
      setWarnings(reply.warnings ?? []);
    },
    reload,
  );
  return (
    <fieldset className="min-w-0">
      <legend className={`font-semibold text-neutral-900 dark:text-white ${textBody}`}>Content labels</legend>
      <div className="grid grid-cols-2 gap-x-4">
        {TWITCH_LABELS.map(({ id, label }) => (
          <label key={id} className={checkRowClass}>
            <input
              type="checkbox"
              checked={labels.includes(id)}
              onChange={(e) => setLabels(e.target.checked ? [...labels, id] : labels.filter((x) => x !== id))}
              className={checkboxClass}
            />
            <span className={`leading-tight text-neutral-900 dark:text-white ${textBody}`}>{label}</span>
          </label>
        ))}
      </div>
      {error && <Notice message={{ type: "error", text: error }} />}
      {warnings.length > 0 && <Notice message={{ type: "error", text: warnings.join(" ") }} />}
    </fieldset>
  );
}

export default function TwitchConnect({
  twitch,
  reload,
}: {
  twitch: PageState["twitch"];
  reload: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  const disconnect = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await sendJson("/api/admin/twitch", "DELETE");
      await reload().catch(() => undefined);
    } catch (error) {
      setMessage({
        type: "error",
        text: `Not disconnected: ${error instanceof Error ? error.message : "unknown error"}`,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <p className={helperClass}>
        {twitch.login
          ? `Login: ${twitch.login}`
          : twitch.reconnect
            ? "Login: Twitch disconnected. Connect again."
            : twitch.configured
              ? "Login: not connected."
            : "Login: not set up yet."}
      </p>
      {twitch.login ? (
        <button type="button" onClick={disconnect} disabled={busy} className={secondaryButtonClass}>
          Disconnect
        </button>
      ) : (
        twitch.configured && (
          <a href="/api/admin/twitch/connect" className={secondaryButtonClass}>
            {twitch.reconnect ? "Connect Twitch again" : "Connect Twitch"}
          </a>
        )
      )}
      {message && <Notice message={message} />}
    </div>
  );
}
