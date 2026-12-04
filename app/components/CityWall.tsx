"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { Lightbox, type Crop } from "../moments/MomentsGallery";
import { formatMonthYear } from "../lib/dates";
import { ACCENT_LINK, ACCENT_OUTLINE } from "../book/book-tokens";
import FormCtaLink from "../book/FormCtaLink";
import type { GalleryItem } from "../api/shared/moments";

export interface Thumb {
  x: string;
  y: string;
  zoom: number;
}

export interface WallCity {
  name: string;
  thumb?: Thumb;
  crop?: Crop;
  date?: string;
  items: GalleryItem[];
}

export default function CityWall({ cities }: { cities: WallCity[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  // One lightbox across every linked city, in wall order.
  const entries = cities.flatMap((c) => c.items.map((item) => ({ item, date: c.date, crop: c.crop })));
  const items = entries.map((e) => e.item);

  const close = () => {
    setOpen(null);
    trigger.current?.focus();
  };

  return (
    <>
      <ul
        className="flex flex-wrap gap-x-[11px] text-[15px] font-bold uppercase leading-[1] tracking-[0.01em] lg:gap-x-[13px] lg:text-[17px]"
        style={{ fontFamily: "var(--font-parkinsans), sans-serif" }}
      >
        {cities.map((c) => (
          <li key={c.name} className="flex min-h-11 items-center text-neutral-700 dark:text-neutral-300">
            {c.items.length > 0 ? (
              <button
                type="button"
                aria-label={`${c.name} group photo`}
                onClick={(e) => {
                  trigger.current = e.currentTarget;
                  setOpen(items.indexOf(c.items[0]));
                }}
                className={`flex min-h-11 items-center gap-[0.3em] uppercase ${ACCENT_LINK} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${ACCENT_OUTLINE}`}
              >
                {c.items[0].src && <CityThumb item={c.items[0]} thumb={c.thumb} />}
                {c.name}
              </button>
            ) : (
              c.name
            )}
          </li>
        ))}
        <li className="flex min-h-11 items-center">
          <FormCtaLink
            targetId="confirm-form"
            className={`uppercase hover:underline ${ACCENT_LINK} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${ACCENT_OUTLINE}`}
          >
            Your city?
          </FormCtaLink>
        </li>
      </ul>
      {open !== null && (
        <Lightbox
          square
          navPlacement="caption"
          caption={[items[open].city, entries[open].date && formatMonthYear(entries[open].date)].filter(Boolean).join(" · ")}
          items={items}
          crop={entries[open].crop}
          index={open}
          onClose={close}
          onStep={(dir) =>
            setOpen((o) => (o === null ? o : (o + dir + items.length) % items.length))
          }
        />
      )}
    </>
  );
}

function CityThumb({ item, thumb }: { item: GalleryItem; thumb?: Thumb }) {
  const w = item.w ?? 4;
  const h = item.h ?? 3;
  const zoom = thumb?.zoom ?? 1;
  const fx = parseFloat(thumb?.x ?? "50") / 100;
  const fy = parseFloat(thumb?.y ?? "50") / 100;
  const wide = w >= h;
  const width = (wide ? w / h : 1) * zoom;
  const height = (wide ? 1 : h / w) * zoom;
  return (
    <span className="relative block h-[1.1em] w-[1.1em] shrink-0 overflow-hidden">
      <Image
        src={item.src!}
        alt=""
        width={w}
        height={h}
        sizes="80px"
        className="absolute max-w-none"
        style={{
          width: `${width * 100}%`,
          height: `${height * 100}%`,
          left: `${(0.5 - fx * width) * 100}%`,
          top: `${(0.5 - fy * height) * 100}%`,
        }}
      />
    </span>
  );
}
