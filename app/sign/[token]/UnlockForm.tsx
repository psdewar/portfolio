"use client";

import { useEffect, useRef, useState } from "react";

export function UnlockForm({ token }: { token: string }) {
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch(`/api/sign/${token}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode: code }),
      });
      if (res.ok) {
        window.location.reload();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.status === 429) setMsg(`Too many tries. Try again in ${data.minutes ?? 15} minutes.`);
      else if (res.status === 401) setMsg("That is not right. Check the spelling.");
      else setMsg("Something went wrong. Try again.");
    } catch {
      setMsg("No connection. Try again.");
    }
    setBusy(false);
  }

  return (
    <div className="ph-no-capture min-h-dvh bg-slate-100 px-5 py-10 text-slate-900 [color-scheme:light]">
      <form onSubmit={submit} className="mx-auto max-w-sm text-left">
        <h1 className="text-xl font-semibold">Your first name</h1>
        <p className="mt-1 text-slate-600">Type it to open your letter.</p>
        <input
          ref={inputRef}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          maxLength={40}
          aria-label="Your first name"
          autoFocus
          className="mt-5 h-14 w-full rounded-lg border border-slate-300 bg-white px-4 text-xl text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30"
        />
        <p aria-live="polite" className="mt-2 min-h-6 text-sm text-red-700">
          {msg}
        </p>
        <button
          type="submit"
          disabled={!code.trim() || busy}
          className="mt-2 h-12 w-full rounded-lg bg-blue-600 font-medium text-white disabled:bg-slate-300 disabled:text-slate-500"
        >
          {busy ? "Opening..." : "Open letter"}
        </button>
      </form>
    </div>
  );
}
