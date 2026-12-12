import { BOOK_CTA } from "../book/book-tokens";

export type FeedEndSpec = {
  label: string;
  targetId?: string;
  form?: boolean;
  onSelect?: () => void;
};

export const BOOK_END: FeedEndSpec = {
  label: BOOK_CTA,
  targetId: "confirm-form",
  form: true,
};

export const FUND_END: FeedEndSpec = {
  label: "Cover my trip",
  targetId: "cover",
};
