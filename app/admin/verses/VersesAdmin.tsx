"use client";

import { useState } from "react";
import { MAX_DOWNLOADS } from "../../lib/verse-limits";
import type { VerseInvite, VerseUpload } from "../../lib/verse";

type Song = { id: string; title: string };

const INPUT_CLASS =
  "px-4 py-3 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 focus:outline-none focus:border-[#d4a553] text-sm";
const SMALL_BUTTON =
  "px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-sm text-neutral-600 dark:text-neutral-300 hover:border-[#d4a553]";

const fileSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : "");

export function VersesAdmin({
  initialInvites,
  uploads,
  songs,
}: {
  initialInvites: VerseInvite[];
  uploads: Record<string, VerseUpload[]>;
  songs: Song[];
}) {
  const [invites, setInvites] = useState(initialInvites);
  const [name, setName] = useState("");
  const [song, setSong] = useState(songs[0]?.id ?? "");
  const [line, setLine] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  const songTitle = (id: string) => songs.find((s) => s.id === id)?.title ?? id;

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/admin/verses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, song, line }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Failed to create.");
        return;
      }
      setInvites((prev) => [data.invite, ...prev]);
      setName("");
      setLine("");
    } finally {
      setSaving(false);
    }
  }

  async function toggle(invite: VerseInvite) {
    const res = await fetch("/api/admin/verses", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: invite.token, active: !invite.active }),
    });
    if (!res.ok) return;
    const { invite: next } = await res.json();
    setInvites((prev) => prev.map((i) => (i.token === next.token ? next : i)));
  }

  async function resetDownloads(invite: VerseInvite) {
    const res = await fetch("/api/admin/verses", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: invite.token, resetDownloads: true }),
    });
    if (!res.ok) return;
    const { invite: next } = await res.json();
    setInvites((prev) => prev.map((i) => (i.token === next.token ? next : i)));
  }

  async function copy(token: string) {
    await navigator.clipboard.writeText(`${window.location.origin}/verse/${token}`);
    setCopied(token);
    setTimeout(() => setCopied((c) => (c === token ? "" : c)), 1500);
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <header>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">Verses</h1>
        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
          One private link per person. They hear the beat, download it, and send a verse back.
        </p>
      </header>

      <form onSubmit={create} className="space-y-4">
        <div className="flex flex-wrap gap-3">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name"
            className={`${INPUT_CLASS} flex-1 min-w-[160px]`}
          />
          <select
            required
            value={song}
            onChange={(e) => setSong(e.target.value)}
            className={`${INPUT_CLASS} flex-1 min-w-[160px]`}
          >
            {songs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            value={line}
            onChange={(e) => setLine(e.target.value)}
            placeholder="Line on the page"
            className={`${INPUT_CLASS} flex-[3] min-w-[240px]`}
          />
        </div>
        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-lg text-[#0a0a0a] font-medium text-sm disabled:opacity-50"
            style={{ background: "linear-gradient(to right, #d4a553, #e0b860)" }}
          >
            {saving ? "Creating..." : "Create invite"}
          </button>
          {error && <span className="text-sm text-red-600 dark:text-red-400">{error}</span>}
        </div>
      </form>

      <ul className="space-y-4">
        {invites.map((invite) => {
          const files = uploads[invite.token] ?? [];
          return (
            <li
              key={invite.token}
              className="border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden"
            >
              <div className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-neutral-900 dark:text-white">
                    {invite.name}
                    <span className="ml-2 font-normal text-neutral-500 dark:text-neutral-400">
                      {songTitle(invite.song)}
                    </span>
                  </div>
                  <div className="text-neutral-500 dark:text-neutral-400 break-words">{invite.line}</div>
                </div>
                <span className="shrink-0 text-xs text-neutral-500 dark:text-neutral-400">
                  Downloads {invite.downloads} of {MAX_DOWNLOADS}
                </span>
                <button type="button" onClick={() => resetDownloads(invite)} className={SMALL_BUTTON}>
                  Reset
                </button>
                <button type="button" onClick={() => copy(invite.token)} className={SMALL_BUTTON}>
                  {copied === invite.token ? "Copied" : "Copy link"}
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={invite.active}
                  onClick={() => toggle(invite)}
                  className={`px-3 py-1.5 rounded-full border text-sm transition-colors ${
                    invite.active
                      ? "border-[#d4a553] bg-[#d4a553]/15 text-[#d4a553]"
                      : "border-neutral-300 dark:border-neutral-700 text-neutral-500"
                  }`}
                >
                  {invite.active ? "On" : "Off"}
                </button>
              </div>
              {files.length > 0 && (
                <ul className="divide-y divide-neutral-200 dark:divide-neutral-800 border-t border-neutral-200 dark:border-neutral-800">
                  {files.map((f) => (
                    <li key={f.key} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                      <span className="min-w-0 flex-1 truncate text-neutral-900 dark:text-white">{f.fileName}</span>
                      <span className="shrink-0 text-xs text-neutral-500 dark:text-neutral-400">
                        {fileSize(f.size)} · {day(f.uploadedAt)}
                      </span>
                      <audio controls preload="none" src={f.playUrl} className="h-9 w-full sm:w-64" />
                      <a href={f.downloadUrl} className={SMALL_BUTTON}>
                        Download
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
