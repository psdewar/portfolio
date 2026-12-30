import { originalOnError, posterSrc, retryBroken } from "../lib/posterSrc";

// What sits behind a clip that shows whole inside a taller frame: its blurred poster, or a plain `fill`.
export default function BlurredBackdrop({ src, fill, eager = false }: { src: string; fill?: string; eager?: boolean }) {
  if (fill) return <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: fill }} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={retryBroken}
      onError={originalOnError(src)}
      src={posterSrc(src, 1080)}
      loading={eager ? "eager" : "lazy"}
      alt=""
      aria-hidden
      className="pointer-events-none absolute inset-0 h-full w-full scale-[1.15] object-cover [filter:blur(28px)_brightness(0.55)]"
    />
  );
}
