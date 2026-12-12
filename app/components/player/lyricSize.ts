const MD = "md:text-base md:leading-snug";

export const lyricTextClass = (text: string): string => {
  if (text.length <= 30) return `text-base leading-tight line-clamp-3 md:line-clamp-2 ${MD}`;
  if (text.length <= 44) return `text-sm leading-tight line-clamp-3 md:line-clamp-2 ${MD}`;
  return `text-xs leading-tight line-clamp-4 md:line-clamp-2 ${MD}`;
};
