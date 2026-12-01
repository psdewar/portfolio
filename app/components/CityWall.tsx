"use client";

import { useRef, useState } from "react";
import { Lightbox } from "../moments/MomentsGallery";
import { ACCENT_LINK, ACCENT_OUTLINE } from "../book/book-tokens";
import type { GalleryItem } from "../api/shared/moments";

export interface WallCity {
  name: string;
  items: GalleryItem[];
}

const bebas = { fontFamily: "var(--font-bebas), sans-serif" };

export default function CityWall({ cities }: { cities: WallCity[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  // One lightbox across every linked city, in wall order.
  const items = cities.flatMap((c) => c.items);

  const close = () => {
    setOpen(null);
    trigger.current?.focus();
  };

  return (
    <>
      <ul
        className="flex flex-wrap gap-x-[0.5em] text-[22px] lg:text-[26px] uppercase leading-[1]"
        style={bebas}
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
                className={`min-h-11 uppercase ${ACCENT_LINK} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${ACCENT_OUTLINE}`}
              >
                {c.name}
              </button>
            ) : (
              c.name
            )}
          </li>
        ))}
      </ul>
      {open !== null && (
        <Lightbox
          square
          caption={`${items[open].city} · Group photo`}
          items={items}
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
