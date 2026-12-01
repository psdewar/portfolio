// One blue for every accent on the book pages. No dark: variants on purpose, so both color schemes show the same blue-600.
export const ACCENT_TEXT = "text-blue-600";
export const ACCENT_LINK = "text-blue-600 hover:text-blue-700";
export const ACCENT_BG = "bg-blue-600 hover:bg-blue-700";
export const ACCENT_FOCUS = "focus:border-blue-600 focus:ring-blue-600";
export const ACCENT_OUTLINE = "focus-visible:outline-blue-600";

// Desktop space under a row that ends in captions; gaps between tiles stay at --grid-gap.
export const ROW_GAP_AFTER_CAPTION = "lg:gap-y-8";

export const BOOK_CTA = "Bring my concert to you";
export const SUBMIT_LABEL = "Send request";

export const PAYMENT_OPTIONS = [
  {
    value: "honorarium",
    label: "We pay you an honorarium",
    email: "Honorarium",
  },
  { value: "audience", label: "Ticket sales" },
  { value: "both", label: "Both" },
  { value: "unsure", label: "Open to recommendations" },
] as { value: string; label: string; email?: string }[];

// Things you touch get a small radius; things you look at stay square.
export const CONTROL_RADIUS = "rounded-[4px]";
// For controls rendered inside shared components, applied from the book shell.
export const CONTROL_RADIUS_NESTED = "[&_ul.shadow-lg]:rounded-[4px] [&_[role=checkbox]]:rounded-[4px]";
