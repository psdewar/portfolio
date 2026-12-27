"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Notice,
  helperClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  sendJson,
  textBody,
} from "./ui";

const API = "/api/admin/instagram";

type Account = { username: string; expiresAt: string } | null;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

function statusLine(account: Account) {
  if (!account) return "Not connected.";
  if (Date.parse(account.expiresAt) <= Date.now()) return `@${account.username}: token expired.`;
  return `@${account.username}, renews itself. Good until ${formatDate(account.expiresAt)}.`;
}

// The token only reads live comments. Streaming needs the stream key alone.
export default function InstagramConnect() {
  const [account, setAccount] = useState<Account | undefined>(undefined);
  const [token, setToken] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (action: () => Promise<Account>, failure: string) => {
    setBusy(true);
    setError("");
    try {
      setAccount(await action());
      setToken("");
      setEditing(false);
    } catch (e) {
      setError(`${failure}: ${e instanceof Error ? e.message : "unknown error"}`);
    } finally {
      setBusy(false);
    }
  };

  const load = useCallback(async () => {
    setError("");
    try {
      setAccount((await sendJson<{ account: Account }>(API, "GET")).account);
    } catch (e) {
      setError(`Not checked: ${e instanceof Error ? e.message : "unknown error"}`);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const cancel = () => {
    setEditing(false);
    setToken("");
    setError("");
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => sendJson<Account>(API, "POST", { token }), "Not connected");
      }}
      aria-label="Instagram comments"
      className="mt-6 space-y-2"
    >
      <h3 className={`font-semibold text-neutral-900 dark:text-white ${textBody}`}>Instagram comments</h3>
      {/* Two lines on phones whatever it says, so the answer arriving moves nothing. */}
      <p className={`min-h-10 break-words sm:min-h-0 ${helperClass}`}>
        {account === undefined ? (error ? "Login unknown." : "Checking...") : statusLine(account)}
      </p>
      {editing && (
        <>
          <p className={helperClass}>
            Meta app dashboard: Instagram, API setup with Instagram business login, Generate token.
          </p>
          <label className="block">
            <span className={labelClass}>Comment token</span>
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              autoComplete="off"
              required
              autoFocus
              className={inputClass}
            />
          </label>
        </>
      )}
      {error && <Notice message={{ type: "error", text: error }} />}
      <div className="flex min-h-11 flex-wrap gap-2">
        {editing ? (
          <>
            <button key="save" type="submit" disabled={busy || !token} className={primaryButtonClass}>
              Connect
            </button>
            <button type="button" onClick={cancel} disabled={busy} className={secondaryButtonClass}>
              Cancel
            </button>
          </>
        ) : account === undefined ? (
          error && (
            <button type="button" onClick={load} className={secondaryButtonClass}>
              Try again
            </button>
          )
        ) : (
          <>
            <button key="edit" type="button" onClick={() => setEditing(true)} disabled={busy} className={secondaryButtonClass}>
              {account ? "Replace token" : "Add token"}
            </button>
            {account && (
              <button
                type="button"
                onClick={() =>
                  run(async () => {
                    await sendJson(API, "DELETE");
                    return null;
                  }, "Not disconnected")
                }
                disabled={busy}
                className={secondaryButtonClass}
              >
                Disconnect
              </button>
            )}
          </>
        )}
      </div>
    </form>
  );
}
