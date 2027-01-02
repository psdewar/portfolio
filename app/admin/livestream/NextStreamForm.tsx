"use client";

import { useRef, useState, type ReactNode } from "react";
import type { PageState } from "./types";
import {
  FieldLabel,
  FilePicker,
  UsedBy,
  Notice,
  inputClass,
  textBody,
  helperClass,
  checkRowClass,
  checkboxClass,
  primaryButtonClass,
  sendJson,
  type Message,
} from "./ui";

const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024;
const FORM_ID = "stream-details";
const DEFAULT_DESCRIPTION = "Come hang out with me at peytspencer.com/live";

function toLocalInput(iso: string) {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function formatDisplay(iso: string) {
  return new Date(iso).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export default function NextStreamForm({
  settings,
  instagramAuto,
  schedule,
  reload,
  children,
}: {
  settings: PageState["settings"];
  instagramAuto: boolean;
  schedule: string | null;
  reload: () => Promise<void>;
  /** Places the parts: what every channel shares, and the rest. One form, one Save. */
  children: (parts: {
    shared: ReactNode;
    notice: ReactNode;
    rest: ReactNode;
    saving: boolean;
    /** How many of the rest are filled in, so nothing hides unnoticed. */
    set: number;
  }) => ReactNode;
}) {
  const [currentSchedule, setCurrentSchedule] = useState(() =>
    schedule && new Date(schedule).getTime() > Date.now() ? schedule : null,
  );
  const [nextStream, setNextStream] = useState(currentSchedule ? toLocalInput(currentSchedule) : "");
  const [title, setTitle] = useState(settings.title);
  const [description, setDescription] = useState(settings.description || DEFAULT_DESCRIPTION);
  const [tags, setTags] = useState((settings.tags ?? []).join(", "));
  const [greeting, setGreeting] = useState(settings.greeting ?? "");
  const [notify, setNotify] = useState(settings.notify);
  const [paidPromotion, setPaidPromotion] = useState(settings.paidPromotion ?? false);
  const [thumbnail, setThumbnail] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  // Each load signs a new address for the same picture, which would download it again every few seconds.
  // After a save it holds the picture just sent, until a load brings an address other than `old`.
  const [kept, setKept] = useState<{ url: string | null; at: number; old?: string | null }>({
    url: settings.thumbnailUrl,
    at: Date.now(),
  });
  const file = (url: string | null) => url?.split("?")[0];
  // The address lasts an hour.
  const outdated =
    kept.old === undefined
      ? file(kept.url) !== file(settings.thumbnailUrl) || Date.now() - kept.at > 50 * 60_000
      : kept.old !== settings.thumbnailUrl;
  if (outdated) {
    setKept({ url: settings.thumbnailUrl, at: Date.now() });
  }
  const preview = thumbnail ?? kept.url;

  const fields = {
    title,
    description,
    tags: tags.split(",").map((tag) => tag.trim()).filter(Boolean),
    greeting,
    notify,
    paidPromotion,
  };
  // What this tab last loaded or saved: only what differs from it is sent, so an older tab left
  // open does not undo newer edits.
  const baseline = useRef({ fields, nextStream });

  const pickThumbnail = async (file: File) => {
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      setMessage({ type: "error", text: "Thumbnail must be a JPG or PNG" });
      return;
    }
    if (file.size > MAX_THUMBNAIL_BYTES) {
      setMessage({ type: "error", text: "Thumbnail must be under 2 MB" });
      return;
    }
    setMessage(null);
    setThumbnail(await readDataUrl(file));
    setFileName(file.name);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      // Empty clears the date; undefined leaves it as it is.
      const iso =
        nextStream === baseline.current.nextStream ? undefined : nextStream && new Date(nextStream).toISOString();
      const changed: Partial<typeof fields> = Object.fromEntries(
        Object.entries(fields).filter(
          ([key, value]) => JSON.stringify(value) !== JSON.stringify(baseline.current.fields[key as keyof typeof fields]),
        ),
      );
      // The suggested description is saved while there is none.
      if (!settings.description) changed.description = description;
      if (iso !== undefined) {
        await sendJson("/api/livestream", "POST", { nextStream: iso });
        setCurrentSchedule(iso || null);
      }
      const result = await sendJson<{ youtube: boolean; warnings?: string[] }>("/api/admin/livestream", "POST", {
        ...changed,
        nextStream: iso,
        thumbnail,
      });
      baseline.current = { fields, nextStream };
      // A new picture keeps the old one's name, so only a save says it changed.
      if (thumbnail) setKept({ url: thumbnail, at: 0, old: settings.thumbnailUrl });
      setThumbnail(null);
      setFileName("");
      await reload().catch(() => undefined);
      const saved = result.youtube ? "Saved." : "Saved. Connect YouTube to create the broadcast.";
      setMessage(
        result.warnings?.length
          ? { type: "error", text: [saved, ...result.warnings].join(" ") }
          : { type: "success", text: saved },
      );
    } catch (error) {
      setMessage({
        type: "error",
        text: `Not saved: ${error instanceof Error ? error.message : "unknown error"}`,
      });
    } finally {
      setSaving(false);
    }
  };

  const set = [tags.trim(), greeting.trim(), preview, nextStream, notify, paidPromotion].filter(Boolean).length;

  const shared = (
    <form id={FORM_ID} onSubmit={handleSubmit} aria-label="Details" className="space-y-2">
      <div className="space-y-2">
        <div>
          <FieldLabel htmlFor="streamTitle" channels={["youtube", "facebook", "twitch", "instagram"]} note={instagramAuto ? undefined : "Type it on Instagram."}>
            Title
          </FieldLabel>
          <input
            id="streamTitle"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            aria-describedby={instagramAuto ? "streamTitle-to" : "streamTitle-to streamTitle-note"}
            placeholder="Live"
            maxLength={100}
            className={inputClass}
          />
        </div>

        <div>
          <FieldLabel htmlFor="streamDescription" channels={["youtube", "facebook"]}>
            Description
          </FieldLabel>
          <div className="flex items-start gap-2">
            <textarea
              id="streamDescription"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              aria-describedby="streamDescription-to"
              rows={2}
              className={`block min-w-0 flex-1 [@media(max-height:700px)]:h-11 [@media(max-height:700px)]:!py-px [@media(max-height:700px)]:!leading-tight ${inputClass}`}
            />
            <button type="submit" disabled={saving} className={`shrink-0 ${primaryButtonClass}`}>
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );

  const rest = (
    <div className="grid gap-x-6 gap-y-3 lg:grid-cols-2 lg:items-start">
      <div>
        <FieldLabel htmlFor="streamTags" channels={["youtube", "twitch"]}>
          Tags
        </FieldLabel>
        <input
          id="streamTags"
          form={FORM_ID}
          aria-describedby="streamTags-to"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          className={inputClass}
        />
        <p className={`${helperClass} mt-1`}>Separate with commas.</p>
      </div>

      <div>
        <FieldLabel htmlFor="streamGreeting" channels={["youtube", "instagram"]}>
          Chat greeting
        </FieldLabel>
        <textarea
          id="streamGreeting"
          form={FORM_ID}
          aria-describedby="streamGreeting-to"
          value={greeting}
          onChange={(e) => setGreeting(e.target.value)}
          rows={2}
          placeholder="Welcome in. Where are you watching from?"
          className={inputClass}
        />
        <p className={`${helperClass} mt-1`}>Posted on YouTube. Paste it on Instagram.</p>
      </div>

      <div>
        <FieldLabel htmlFor="streamThumbnail" channels={["youtube"]}>
          Thumbnail
        </FieldLabel>
        <div className="flex flex-wrap items-start gap-3">
          {preview && (
            <img
              src={preview}
              alt="Thumbnail preview"
              className="w-32 shrink-0 aspect-video object-cover rounded bg-neutral-100 dark:bg-neutral-800"
            />
          )}
          <div className="min-w-0 flex-1 basis-36">
            <FilePicker
              id="streamThumbnail"
              form={FORM_ID}
              aria-describedby="streamThumbnail-to"
              accept="image/jpeg,image/png"
              fileName={fileName}
              onPick={pickThumbnail}
            />
            <p className={`${helperClass} mt-1`}>
              JPG or PNG, under 2 MB. Reused until you replace it.
            </p>
          </div>
        </div>
      </div>

      <div>
        <FieldLabel htmlFor="nextStream" channels={["youtube"]}>
          Date and time (optional)
        </FieldLabel>
        <input
          type="datetime-local"
          id="nextStream"
          form={FORM_ID}
          aria-describedby="nextStream-to"
          value={nextStream}
          onChange={(e) => setNextStream(e.target.value)}
          className={`${inputClass} min-w-0 appearance-none`}
        />
        {currentSchedule && (
          <p className={`${helperClass} mt-1`}>Scheduled for {formatDisplay(currentSchedule)}</p>
        )}
      </div>

      <label className={`${checkRowClass} !items-start`}>
        <input
          type="checkbox"
          form={FORM_ID}
          checked={notify}
          onChange={(e) => setNotify(e.target.checked)}
          className={`mt-1 ${checkboxClass}`}
        />
        <span>
          <span className={`block ${textBody} text-neutral-900 dark:text-white`}>
            Email subscribers when I go live
          </span>
          <span className={helperClass}>At most once every 6 hours.</span>
        </span>
      </label>
      <div className="flex items-start gap-2">
        <label className={`${checkRowClass} !items-start`}>
          <input
            type="checkbox"
            form={FORM_ID}
            checked={paidPromotion}
            onChange={(e) => setPaidPromotion(e.target.checked)}
            aria-describedby="streamPaid-to"
            className={`mt-1 ${checkboxClass}`}
          />
          <span className={`${textBody} text-neutral-900 dark:text-white`}>Paid promotion</span>
        </label>
        <span className="flex h-6 items-center">
          <UsedBy id="streamPaid-to" channels={["youtube", "twitch"]} />
        </span>
      </div>
    </div>
  );

  return children({ shared, notice: message && <Notice message={message} />, rest, saving, set });
}
