"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  Notice,
  helperClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  sendJson,
  focusRingClass,
  textBody,
  textHelper,
} from "./ui";

const API = "/api/admin/instagram";

type Account = { username: string; expiresAt?: string; commentsOnBackup?: boolean } | null;
type Accounts = { account: Account; live: Account };

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

function commentLine(account: Account) {
  if (!account) return "Not connected.";
  if (!account.expiresAt) return `@${account.username}, connected.`;
  if (Date.parse(account.expiresAt) <= Date.now()) return `@${account.username}: token expired.`;
  return `@${account.username}, renews itself. Good until ${formatDate(account.expiresAt)}.`;
}

/** The one line outside Connection settings, and whether they need opening. */
function summary({ account, live }: Accounts, problem?: string) {
  const comment = account && !(Date.parse(account.expiresAt ?? "") <= Date.now());
  if (!live) {
    const comments = comment ? "Comments are read with the comment token." : "Comments are not being read.";
    const text = [problem, "Lives are started by hand.", comments].filter(Boolean).join(" ");
    // Opened either way: by hand, the key and the tokens are what there is to set.
    return { text, attention: true, wrong: !!problem || !comment };
  }
  if (!live.commentsOnBackup && !problem) {
    return { text: `Connected as @${live.username}. Lives and comments are working.`, attention: false, wrong: false };
  }
  const comments = !live.commentsOnBackup ? "" : comment ? "Comments are on the backup token." : "Comments are not being read.";
  return { text: [`Connected as @${live.username}.`, problem, comments].filter(Boolean).join(" "), attention: true, wrong: true };
}

const liveLine = (account: Account) => (account ? `@${account.username}, connected.` : "Not connected.");

const TOKENS = {
  comments: {
    title: "Instagram comments",
    field: "Comment token",
    hint: "Meta app dashboard: Instagram, API setup with Instagram business login, Generate token.",
    line: commentLine,
    remove: "Disconnect",
    query: "",
  },
  live: {
    title: "Instagram live",
    field: "Live token",
    hint: "Meta Business settings: System users, Generate token, with Instagram publishing.",
    line: liveLine,
    remove: "Remove",
    query: "?use=live",
  },
};

function TokenForm({
  use,
  account,
  failed,
  load,
  save,
}: {
  use: keyof typeof TOKENS;
  account: Account | undefined;
  failed: string;
  load: () => void;
  save: (account: Account) => void;
}) {
  const { title, field, hint, line, remove, query } = TOKENS[use];
  const [token, setToken] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (action: () => Promise<Account>, failure: string) => {
    setBusy(true);
    setError("");
    try {
      save(await action());
      setToken("");
      setEditing(false);
    } catch (e) {
      setError(`${failure}: ${e instanceof Error ? e.message : "unknown error"}`);
    } finally {
      setBusy(false);
    }
  };

  const cancel = () => {
    setEditing(false);
    setToken("");
    setError("");
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => sendJson<Account>(API, "POST", { token, use }), "Not connected");
      }}
      aria-label={title}
      className="mt-2 space-y-1"
    >
      <h3 className={`font-semibold text-neutral-900 dark:text-white ${textBody}`}>{title}</h3>
      {/* Two lines are kept on phones whatever it says, so the answer arriving moves nothing. */}
      <p className={`min-h-10 break-words sm:min-h-0 ${helperClass}`}>
        {account === undefined ? (failed ? "Login unknown." : "Checking...") : line(account)}
      </p>
      {editing && (
        <>
          <p className={helperClass}>{hint}</p>
          <label className="block">
            <span className={labelClass}>{field}</span>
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
      {(error || failed) && <Notice message={{ type: "error", text: error || failed }} />}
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
          failed && (
            <button type="button" onClick={load} className={secondaryButtonClass}>
              Try again
            </button>
          )
        ) : (
          <>
            <button key="edit" type="button" onClick={() => setEditing(true)} disabled={busy} className={secondaryButtonClass}>
              {`${account ? "Replace" : "Add"} ${field.toLowerCase()}`}
            </button>
            {account && (
              <button
                type="button"
                onClick={() =>
                  run(async () => {
                    await sendJson(`${API}${query}`, "DELETE");
                    return null;
                  }, "Not disconnected")
                }
                disabled={busy}
                className={secondaryButtonClass}
              >
                {remove}
              </button>
            )}
          </>
        )}
      </div>
    </form>
  );
}

// Two tokens: one reads live comments, one makes and ends the live. The pasted key needs neither.
export default function InstagramConnect({
  problem,
  reload,
  children,
}: {
  problem?: string;
  reload: () => Promise<void>;
  /** The stream key. */
  children: ReactNode;
}) {
  const [accounts, setAccounts] = useState<Accounts | undefined>(undefined);
  const [failed, setFailed] = useState("");

  const load = useCallback(
    () =>
      sendJson<Accounts>(API, "GET").then(
        (now) => {
          setAccounts(now);
          setFailed("");
        },
        (e) => setFailed(`Not checked: ${e instanceof Error ? e.message : "unknown error"}`),
      ),
    [],
  );

  useEffect(() => {
    load();
  }, [load]);

  const status = accounts && summary(accounts, problem);

  return (
    <>
      {/* Kept tall on phones, so the answer arriving moves nothing. */}
      <p className={`min-h-10 break-words sm:min-h-5 ${status?.wrong ? "text-red-700 dark:text-red-400" : "text-neutral-600 dark:text-neutral-400"} ${textHelper}`}>
        {status ? status.text : failed ? "Login unknown." : "Checking..."}
      </p>
      <details open={!!failed || !!status?.attention}>
        <summary className={`flex min-h-11 cursor-pointer items-center rounded font-semibold text-neutral-900 dark:text-white ${textBody} ${focusRingClass}`}>
          Connection settings
        </summary>
        <div className="space-y-3">{children}</div>
        <TokenForm
          use="comments"
          account={accounts?.account}
          failed={failed}
          load={load}
          save={(account) => setAccounts((old) => old && { ...old, account })}
        />
        <TokenForm
          use="live"
          account={accounts?.live}
          failed=""
          load={load}
          save={(live) => {
            setAccounts((old) => old && { ...old, live });
            reload().catch(() => undefined);
          }}
        />
      </details>
    </>
  );
}
