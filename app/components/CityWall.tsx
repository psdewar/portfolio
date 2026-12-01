"use client";

import { useRef, useState } from "react";
import { Lightbox } from "../moments/MomentsGallery";
import type { GalleryItem } from "../api/shared/moments";

export interface WallCity {
  name: string;
  items: GalleryItem[];
}

const bebas = { fontFamily: "var(--font-bebas), sans-serif" };

export default function CityWall({ cities }: { cities: WallCity[] }) {
  const [open, setOpen] = useState<{ city: number; index: number } | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const items = open ? cities[open.city].items : [];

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
        {cities.map((c, i) => (
          <li key={c.name} className="flex min-h-11 items-center text-neutral-700 dark:text-neutral-300">
            {c.items.length > 0 ? (
              <button
                type="button"
                aria-label={`${c.name}, ${c.items.length} photos and videos`}
                onClick={(e) => {
                  trigger.current = e.currentTarget;
                  setOpen({ city: i, index: 0 });
                }}
                className="min-h-11 rounded-sm uppercase text-blue-600 hover:text-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-blue-400 dark:hover:text-blue-300"
              >
                {c.name}
              </button>
            ) : (
              c.name
            )}
          </li>
        ))}
      </ul>
      {open && (
        <Lightbox
          items={items}
          index={open.index}
          onClose={close}
          onStep={(dir) =>
            setOpen((o) => (o ? { ...o, index: (o.index + dir + items.length) % items.length } : o))
          }
        />
      )}
    </>
  );
}
