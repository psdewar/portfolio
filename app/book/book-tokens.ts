// Accent = poster gold #d4a553 (hover #e0b860) on /book, in light and dark. ACCENT_BG is a hard gold fill with a navy
// label (no fallback). The other tokens read CSS variables set once by GOLD_SCOPE on the /book layout root; outside it
// they fall back to the old blue, so shared components on other pages are unchanged.
export const GOLD_SCOPE = "[--gold:theme(colors.ftgu-gold.DEFAULT)] [--gold-hover:theme(colors.ftgu-gold.light)]";
export const ACCENT_TEXT = "text-[color:var(--gold,theme(colors.blue.600))]";
export const ACCENT_DISPLAY_LG = "lg:text-[color:var(--gold,theme(colors.blue.600))]";
export const ACCENT_LINK = "text-[color:var(--gold,theme(colors.blue.600))] hover:text-[color:var(--gold-hover,theme(colors.blue.700))]";
export const ACCENT_BG = "border border-transparent bg-ftgu-gold text-lg font-semibold text-ftgu-blue hover:bg-ftgu-gold-light"; // CTA buttons: poster gold fill, navy label
// Gold border plus a 2px gold outline over it, replacing the browser's default blue focus outline.
export const ACCENT_FOCUS = "focus:border-[color:var(--gold,theme(colors.blue.600))] focus:ring-0 focus:outline-2 focus:[outline-style:solid] focus:outline-offset-[-1px] focus:outline-[color:var(--gold,theme(colors.blue.600))]";
export const ACCENT_FOCUS_WITHIN = "group-focus-within:border-[color:var(--gold,theme(colors.blue.600))]";
export const ACCENT_OUTLINE = "focus-visible:outline-[color:var(--gold,theme(colors.blue.600))]";

// Desktop space under a row that ends in captions; gaps between tiles stay at --grid-gap.
export const ROW_GAP_AFTER_CAPTION = "lg:gap-y-8";

export const BOOK_CTA = "Bring my concert to you";
export const SUBMIT_LABEL = "Book the concert";

// Things you touch get a small radius; things you look at stay square.
export const CONTROL_RADIUS = "rounded-[4px]";
// For controls rendered inside shared components, applied from the book shell.
export const CONTROL_RADIUS_NESTED = "[&_ul.shadow-lg]:rounded-[4px] [&_[role=checkbox]]:rounded-[4px]";
