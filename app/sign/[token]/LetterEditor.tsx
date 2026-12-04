"use client";

import { useEffect, useRef, useState } from "react";
import { formatLetterDate, PLACEHOLDER_SPLIT, splitLines, type LetterDefinition } from "../../lib/sign-shared";
import { SentState } from "./SentState";

const CANVAS_W = 360;
const CANVAS_H = 120;

function Editable({
  value,
  onChange,
  single,
  label,
  placeholder,
  onFocus,
  onBlur,
  inputRef,
  className = "",
}: {
  value: string;
  onChange: (v: string) => void;
  single?: boolean;
  label: string;
  placeholder?: string;
  onFocus?: () => void;
  onBlur?: () => void;
  inputRef?: (el: HTMLTextAreaElement | null) => void;
  className?: string;
}) {
  return (
    <div
      className={`grid rounded-[3px] outline-2 outline-offset-2 outline-blue-500/45 focus-within:outline ${className}`}
    >
      <div
        aria-hidden
        className="pointer-events-none whitespace-pre-wrap break-words text-transparent [grid-area:1/1]"
      >
        {value.split(PLACEHOLDER_SPLIT).map((part, i) =>
          part.startsWith("[") ? (
            <mark key={i} className="rounded-[2px] bg-yellow-200 text-transparent">
              {part}
            </mark>
          ) : (
            part
          ),
        )}
        {"​"}
      </div>
      <textarea
        ref={inputRef}
        rows={1}
        value={value}
        aria-label={label}
        placeholder={placeholder}
        spellCheck
        onFocus={onFocus}
        onBlur={onBlur}
        onClick={(e) => {
          const el = e.currentTarget;
          requestAnimationFrame(() => {
            if (el.selectionStart !== el.selectionEnd) return;
            const caret = el.selectionStart;
            for (const m of el.value.matchAll(/\[[^\]]*\]?/g)) {
              const end = m.index + m[0].length;
              if (caret >= m.index && caret <= end) {
                el.setSelectionRange(m.index, end);
                return;
              }
            }
          });
        }}
        onChange={(e) => onChange(single ? e.target.value.replace(/\n/g, " ") : e.target.value)}
        className="m-0 block h-full w-full resize-none overflow-hidden whitespace-pre-wrap break-words border-0 bg-transparent p-0 text-inherit caret-blue-600 outline-none [font:inherit] [grid-area:1/1] [letter-spacing:inherit] placeholder:text-slate-400"
      />
    </div>
  );
}

function TextButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="min-h-11 whitespace-nowrap px-2 font-sans text-base text-blue-700 underline-offset-2 active:underline"
    >
      {children}
    </button>
  );
}

function SignaturePad({
  onChange,
  canvasRef,
  disabled,
}: {
  onChange: (has: boolean) => void;
  canvasRef: React.RefObject<HTMLCanvasElement>;
  disabled: boolean;
}) {
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [has, setHas] = useState(false);
  const ratio = useRef(2);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    ratio.current = Math.max(2, Math.min(3, window.devicePixelRatio || 1));
    c.width = CANVAS_W * ratio.current;
    c.height = CANVAS_H * ratio.current;
    const ctx = c.getContext("2d")!;
    ctx.scale(ratio.current, ratio.current);
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0b1f4d";
  }, [canvasRef]);

  const point = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * CANVAS_W, y: ((e.clientY - r.top) / r.height) * CANVAS_H };
  };

  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const p = point(e);
    last.current = p;
    const ctx = canvasRef.current!.getContext("2d")!;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 1.2, 0, Math.PI * 2);
    ctx.fillStyle = "#0b1f4d";
    ctx.fill();
    if (!has) {
      setHas(true);
      onChange(true);
    }
  };

  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !last.current) return;
    e.preventDefault();
    const ctx = canvasRef.current!.getContext("2d")!;
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
  };

  const up = () => {
    drawing.current = false;
    last.current = null;
  };

  const clear = () => {
    const c = canvasRef.current!;
    const ctx = c.getContext("2d")!;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.restore();
    setHas(false);
    onChange(false);
  };

  return (
    <div className="relative w-full max-w-[360px]" style={{ aspectRatio: `${CANVAS_W} / ${CANVAS_H}` }}>
      <canvas
        ref={canvasRef}
        aria-label="Signature"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={up}
        style={{ touchAction: "none" }}
        className="block h-full w-full rounded-[3px] bg-blue-50/60"
      />
      {!has && (
        <div className="pointer-events-none absolute inset-0 flex items-center px-4 font-sans text-[15px] text-slate-400">
          {disabled ? "Signature goes here" : "Sign here with your finger (or mouse)"}
        </div>
      )}
      {has && (
        <div className="absolute right-1 top-1 rounded-full bg-white/85">
          <TextButton onClick={clear}>Clear</TextButton>
        </div>
      )}
    </div>
  );
}

let nextId = 1;
const newPara = (text: string) => ({ id: nextId++, text });

export function LetterEditor({
  token,
  mode,
  definition,
}: {
  token: string;
  mode: "admin" | "signer";
  definition: LetterDefinition;
}) {
  const admin = mode === "admin";
  const [addressee, setAddressee] = useState(definition.addressee.join("\n"));
  const [salutation, setSalutation] = useState(definition.salutation);
  const [paras, setParas] = useState(() => definition.paragraphs.map(newPara));
  const [closing, setClosing] = useState(definition.closing);
  const [name, setName] = useState(definition.signerName);
  const [date, setDate] = useState("");
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [hasSig, setHasSig] = useState(false);
  const [focusedId, setFocusedId] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paraEls = useRef(new Map<number, HTMLTextAreaElement | null>());
  const pendingFocus = useRef<number | null>(null);
  useEffect(() => setDate(definition.date ?? formatLetterDate()), [definition.date]);

  useEffect(() => {
    if (pendingFocus.current != null) {
      paraEls.current.get(pendingFocus.current)?.focus();
      pendingFocus.current = null;
    }
  }, [paras.length]);

  const addParagraph = () => {
    const p = newPara("");
    pendingFocus.current = p.id;
    setParas((ps) => [...ps, p]);
  };
  const removeParagraph = (id: number) => {
    setParas((ps) => (ps.length > 1 ? ps.filter((p) => p.id !== id) : ps));
    setFocusedId(null);
  };

  const body = () => ({
    addressee: splitLines(addressee),
    salutation,
    paragraphs: paras.map((p) => p.text),
    closing,
    signerName: name,
  });

  const validate = (): string | null => {
    const b = body();
    const texts = [salutation, closing, name, date, addressee, ...b.paragraphs, ...Object.values(fieldValues)];
    if (texts.some((t) => t.includes("["))) return "Type over the yellow text before sending.";
    if ([salutation, closing, name, date].some((t) => !t.trim())) return "Fill in every line before sending.";
    if (b.paragraphs.some((t) => !t.trim())) return "Fill in or remove the empty paragraph.";
    if (definition.fields.some((f) => !fieldValues[f.key]?.trim())) return "Fill in every field under your signature.";
    return null;
  };

  const send = async () => {
    if (busy) return;
    setMsg(null);
    if (admin) {
      setBusy(true);
      try {
        const res = await fetch(`/api/sign/${token}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body()),
        });
        if (res.status === 409) setSent(true);
        else setMsg(res.ok ? { text: "Draft saved.", ok: true } : { text: "Could not save. Try again.", ok: false });
      } catch {
        setMsg({ text: "No connection. Try again.", ok: false });
      }
      setBusy(false);
      return;
    }
    const problem = validate();
    if (problem) return setMsg({ text: problem, ok: false });
    if (!hasSig) return setMsg({ text: "Sign above the line first.", ok: false });
    setBusy(true);
    try {
      const res = await fetch(`/api/sign/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...body(),
          date,
          fieldValues,
          signature: canvasRef.current!.toDataURL("image/png"),
        }),
      });
      if (res.ok || res.status === 409) {
        setSent(true);
        window.scrollTo(0, 0);
        return;
      }
      setMsg({ text: res.status === 401 ? "Session expired. Reload and enter your code." : "Could not send. Try again.", ok: false });
    } catch {
      setMsg({ text: "No connection. Try again.", ok: false });
    }
    setBusy(false);
  };

  if (sent) return <SentState token={token} />;

  const enabled = admin || hasSig;

  return (
    <div className="ph-no-capture min-h-dvh bg-slate-100 pb-40 text-slate-900 [color-scheme:light]">
      {admin ? (
        <p className="mx-auto mb-3 mt-3 max-w-[816px] px-3 text-left font-sans text-[15px] text-slate-600">
          Editing the draft. The signer sees your changes when they open the link.
        </p>
      ) : (
        <div className="mb-3 w-full bg-blue-600/10">
          <div className="mx-auto flex max-w-[816px] flex-col gap-3 px-5 py-3 text-left font-sans">
            {definition.note && (
              <p className="text-base font-semibold text-slate-900 min-[840px]:text-lg">
                {definition.note.link && definition.note.summary.includes(definition.note.link.label) ? (
                  <>
                    {definition.note.summary.slice(0, definition.note.summary.indexOf(definition.note.link.label))}
                    <a
                      href={definition.note.link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline"
                    >
                      {definition.note.link.label}
                    </a>
                    {definition.note.summary.slice(
                      definition.note.summary.indexOf(definition.note.link.label) + definition.note.link.label.length,
                    )}
                  </>
                ) : (
                  definition.note.summary
                )}
              </p>
            )}
            <ol className="flex list-none flex-col gap-2 text-base font-semibold text-blue-700 min-[840px]:flex-row min-[840px]:gap-8 min-[840px]:text-lg">
              {["Type over any text to edit", "Sign with your finger (or mouse)", "Tap \u201cSign and send\u201d"].map((t, i) => (
                <li key={t} className="flex items-center gap-3">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">
                    {i + 1}
                  </span>
                  {t}
                </li>
              ))}
            </ol>
            {definition.note?.details && (
              <details className="text-base text-blue-700 min-[840px]:text-lg">
                <summary className="cursor-pointer font-semibold">Why this letter matters</summary>
                <p className="mt-1">{definition.note.details}</p>
              </details>
            )}
          </div>
        </div>
      )}
      <div className="mx-auto w-full max-w-[816px]">
        <div
          className="bg-white px-5 py-8 text-base leading-relaxed shadow-sm min-[840px]:min-h-[1056px] min-[840px]:p-24 min-[840px]:leading-normal"
          style={{ fontFamily: '"Times New Roman", var(--font-tinos), Tinos, Times, serif' }}
        >
          {admin ? (
            <div className="mb-4 text-slate-500">{date}</div>
          ) : (
            <Editable value={date} onChange={setDate} single label="Date" className="mb-4" />
          )}
          <Editable value={addressee} onChange={setAddressee} label="Addressee" className="mb-4" />
          <Editable value={salutation} onChange={setSalutation} single label="Salutation" className="mb-4" />
          {paras.map((p) => (
            <div key={p.id} className="relative mb-4">
              <Editable
                value={p.text}
                label="Paragraph"
                inputRef={(el) => void paraEls.current.set(p.id, el)}
                onChange={(v) => setParas((ps) => ps.map((q) => (q.id === p.id ? { ...q, text: v } : q)))}
                onFocus={() => setFocusedId(p.id)}
                onBlur={() => setFocusedId((cur) => (cur === p.id ? null : cur))}
              />
              {focusedId === p.id && paras.length > 1 && (
                <div className="flex justify-end">
                  <TextButton onClick={() => removeParagraph(p.id)}>Remove paragraph</TextButton>
                </div>
              )}
            </div>
          ))}
          <div className="mb-3">
            <button
              type="button"
              onPointerDown={(e) => e.preventDefault()}
              onMouseDown={(e) => e.preventDefault()}
              onClick={addParagraph}
              className="min-h-11 rounded-full border border-slate-300 bg-white px-4 font-sans text-base text-blue-700"
            >
              Add paragraph
            </button>
          </div>
          <Editable value={closing} onChange={setClosing} single label="Closing" className="mb-2" />
          <div className="mb-1 w-full max-w-[360px] border-b border-slate-900">
            <SignaturePad canvasRef={canvasRef} onChange={setHasSig} disabled={admin} />
          </div>
          <Editable value={name} onChange={setName} single label="Printed name" className="mt-1" />
          {definition.fields.map((f) => (
            <div key={f.key} className="mt-1 flex gap-2">
              <span className="shrink-0 text-slate-500">{f.label}:</span>
              <Editable
                className="min-w-0 flex-1"
                value={fieldValues[f.key] ?? ""}
                single
                label={f.label}
                placeholder={admin ? "" : (f.placeholder ?? "Required")}
                onChange={(v) => setFieldValues((fv) => ({ ...fv, [f.key]: v }))}
              />
            </div>
          ))}
        </div>
      </div>

      <div
        className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 px-3 pt-2 backdrop-blur"
        style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom, 0px))" }}
      >
        <div className="mx-auto max-w-[816px] text-left font-sans">
          <p aria-live="polite" className={`min-h-5 text-sm leading-5 ${msg?.ok ? "text-slate-600" : "text-red-700"}`}>
            {msg?.text}
          </p>
          <button
            type="button"
            onClick={send}
            disabled={!enabled || busy}
            className="mt-1 h-12 w-full rounded-lg bg-blue-600 text-base font-medium text-white disabled:bg-slate-300 disabled:text-slate-500"
          >
            {admin ? (busy ? "Saving..." : "Save draft") : busy ? "Sending..." : "Sign and send"}
          </button>
        </div>
      </div>
    </div>
  );
}
