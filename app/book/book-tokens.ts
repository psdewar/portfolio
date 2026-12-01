// One blue for every accent on the book pages. No dark: variants on purpose, so both color schemes show the same blue-600.
export const ACCENT_TEXT = "text-blue-600";
export const ACCENT_LINK = "text-blue-600 hover:text-blue-700";
export const ACCENT_BG = "bg-blue-600 hover:bg-blue-700";
export const ACCENT_FOCUS = "focus:border-blue-600 focus:ring-blue-600";
export const ACCENT_OUTLINE = "focus-visible:outline-blue-600";

export const BOOK_CTA = "Book the concert";

// Things you touch get a small radius; things you look at stay square.
export const CONTROL_RADIUS = "rounded-[4px]";
// For controls rendered inside shared components, applied from the book shell.
export const CONTROL_RADIUS_NESTED = "[&_ul.shadow-lg]:rounded-[4px] [&_[role=checkbox]]:rounded-[4px]";
