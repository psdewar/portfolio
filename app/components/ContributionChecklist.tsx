"use client";

import { useState } from "react";
import { CaretDownIcon, CheckSquareIcon, SquareIcon } from "@phosphor-icons/react";
import {
  CORE_ITEMS,
  COVER_ITEMS,
  SPECIAL_ITEMS,
  HONORARIUM_ITEM,
  HONORARIUM_DEFINITION,
} from "../lib/sponsor";

type Props = {
  checked: Set<string>;
  onToggle: (item: string) => void;
  locked?: string[];
  special?: boolean;
  readOnly?: boolean;
  compact?: boolean;
  limit?: number;
  omit?: string[];
  className?: string;
};

function ItemLabel({ item, compact }: { item: string; compact: boolean }) {
  return (
    <span>
      {item}
      {item === HONORARIUM_ITEM && (
        <span
          className={`block ${compact ? "text-xs" : "text-sm"} text-neutral-400 dark:text-neutral-500`}
        >
          {HONORARIUM_DEFINITION}
        </span>
      )}
    </span>
  );
}

function CheckRow({
  item,
  isChecked,
  onToggle,
  size,
  compact,
  readOnly,
}: {
  item: string;
  isChecked: boolean;
  onToggle: (item: string) => void;
  size: number;
  compact: boolean;
  readOnly: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={isChecked}
      onClick={() => onToggle(item)}
      disabled={readOnly}
      className={`w-full flex items-start gap-2 ${compact ? "py-1" : "min-h-11 items-center py-1.5 lg:min-h-0 lg:items-start lg:py-1"} text-left ${compact ? "text-sm" : "text-base"} text-neutral-700 dark:text-neutral-300${readOnly ? " opacity-75 cursor-default" : ""}`}
    >
      {isChecked ? (
        <CheckSquareIcon
          size={size}
          weight="fill"
          className="mt-0.5 shrink-0 text-neutral-900 dark:text-white"
        />
      ) : (
        <SquareIcon size={size} className="mt-0.5 shrink-0 text-neutral-400" />
      )}
      <ItemLabel item={item} compact={compact} />
    </button>
  );
}

export default function ContributionChecklist({
  checked,
  onToggle,
  locked = [],
  special = false,
  readOnly = false,
  compact = false,
  limit,
  omit = [],
  className = "",
}: Props) {
  const size = compact ? 16 : 20;
  const [expanded, setExpanded] = useState(false);
  const rowPadding = compact ? "py-1" : "py-1.5 lg:py-1";
  const [coverOpen] = useState(() =>
    [...COVER_ITEMS, ...(special ? SPECIAL_ITEMS : [])].some((item) => checked.has(item)),
  );

  if (limit !== undefined) {
    const all = [HONORARIUM_ITEM, ...CORE_ITEMS.filter((i) => i !== HONORARIUM_ITEM), ...COVER_ITEMS].filter((item) => !omit.includes(item));
    const shown = expanded ? all : all.slice(0, limit);
    const hidden = all.length - shown.length;
    return (
      <div className={className}>
        {shown.map((item) => (
          <CheckRow
            key={item}
            item={item}
            isChecked={checked.has(item)}
            onToggle={onToggle}
            size={size}
            compact={compact}
            readOnly={readOnly}
          />
        ))}
        {hidden > 0 && (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className={`flex items-center gap-2 ${compact ? "pt-1.5 pb-1" : "min-h-11 lg:min-h-0 lg:pt-2 lg:pb-1"} text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white`}
          >
            <CaretDownIcon size={size} className="shrink-0" />
            Show {hidden} more
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={className}>
      {CORE_ITEMS.map((item) => (
        <CheckRow
          key={item}
          item={item}
          isChecked={checked.has(item)}
          onToggle={onToggle}
          size={size}
          compact={compact}
          readOnly={readOnly}
        />
      ))}

      <details open={coverOpen} className="group">
        <summary
          className={`flex cursor-pointer select-none items-start gap-2 list-none ${compact ? "pt-1.5 pb-1" : "pt-2.5 pb-1.5 lg:pt-2 lg:pb-1"} text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white`}
        >
          <CaretDownIcon size={size} className="mt-0.5 shrink-0 transition-transform group-open:rotate-180" />
          You can also cover
        </summary>
        {COVER_ITEMS.map((item) => (
          <CheckRow
            key={item}
            item={item}
            isChecked={checked.has(item)}
            onToggle={onToggle}
            size={size}
            compact={compact}
            readOnly={readOnly}
          />
        ))}
        {special &&
          SPECIAL_ITEMS.map((item) => (
            <CheckRow
              key={item}
              item={item}
              isChecked={checked.has(item)}
              onToggle={onToggle}
              size={size}
              compact={compact}
              readOnly={readOnly}
            />
          ))}
      </details>

      {locked.map((item) => (
        <div
          key={item}
          className={`flex items-start gap-2 ${rowPadding} text-neutral-700 dark:text-neutral-300`}
        >
          <CheckSquareIcon
            size={size}
            weight="fill"
            className="mt-0.5 shrink-0 text-neutral-900 dark:text-white"
          />
          <ItemLabel item={item} compact={compact} />
        </div>
      ))}
    </div>
  );
}
