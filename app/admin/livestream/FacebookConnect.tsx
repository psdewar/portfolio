"use client";

import { useState } from "react";
import type { PageState } from "./types";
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

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

export default function FacebookConnect({
  facebook,
  reload,
}: {
  facebook: PageState["facebook"];
  reload: () => Promise<void>;
}) {
  const [token, setToken] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const showInput = !facebook || editing;

  const close = () => {
    setToken("");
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
    run(() => sendJson("/api/admin/livestream/facebook", "POST", { token }), "Not connected");
  };

  const disconnect = () =>
    run(() => sendJson("/api/admin/livestream/facebook", "DELETE"), "Not disconnected");

  return (
    <form onSubmit={save} className="space-y-3">
      <p className={helperClass}>
        {!facebook
          ? "To connect, paste a token from Graph API Explorer (app social-mcp, permissions publish_video and user_videos)."
          : facebook.expired
            ? `Connected as ${facebook.userName}. The login expired.`
            : `Connected as ${facebook.userName}${facebook.expiresAt ? `, login lasts until ${formatDate(facebook.expiresAt)}` : ""}.`}
      </p>
      {showInput && (
        <div>
          <label htmlFor="facebook-token" className={labelClass}>
            Access token
          </label>
          <input
            id="facebook-token"
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            autoComplete="off"
            required
            autoFocus={editing}
            className={inputClass}
          />
        </div>
      )}
      {message && <Notice message={message} />}
      <div className="flex flex-wrap gap-2">
        {showInput ? (
          <>
            <button key="save" type="submit" disabled={busy || !token} className={primaryButtonClass}>
              Save login
            </button>
            {facebook && (
              <button type="button" onClick={close} disabled={busy} className={secondaryButtonClass}>
                Cancel
              </button>
            )}
          </>
        ) : (
          <>
            <button key="renew" type="button" onClick={() => setEditing(true)} className={secondaryButtonClass}>
              Renew login
            </button>
            <button type="button" onClick={disconnect} disabled={busy} className={secondaryButtonClass}>
              Disconnect
            </button>
          </>
        )}
      </div>
    </form>
  );
}
