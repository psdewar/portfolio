"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  SpeakerHighIcon,
  SpeakerSlashIcon,
  UserIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useAudio } from "../contexts/AudioContext";
import Image from "next/image";
import posthog from "posthog-js";
import { viewportClass } from "../lib/player-analytics";
import { canPlayInline, type NativePlayerVideo } from "../lib/inlineVideo";
import { PlayGlyph } from "./MediaGlyphs";
import { originalOnError, posterSrc, retryBroken } from "../lib/posterSrc";
import Link from "next/link";
import BlurredBackdrop from "./BlurredBackdrop";
import { ACCENT_BG, BOOK_CTA, CONTROL_RADIUS } from "../book/book-tokens";
import { HERO_TYPE } from "./SupportPill";
import { BLUE_FILL, ENERGY_VIDEO_IDS, getVideoMetadata } from "../lib/videos.config";

export type FeedClip = {
  id: string;
  src: string;
  thumbnail?: string;
  title?: string;
  contain?: boolean;
  backdrop?: string;
  backdropFill?: string;
};

export function feedClipFor(id: string): FeedClip | null {
  const m = getVideoMetadata(id);
  if (!m) return null;
  return {
    id,
    src: m.src,
    thumbnail: m.thumbnail,
    title: m.title,
    contain: !!m.backdropFill || (!!m.srcLandscape && m.src === m.srcLandscape),
    backdrop: m.thumbnailLandscape ?? m.thumbnail,
    backdropFill: m.backdropFill,
  };
}

export const ENERGY_FEED_CLIPS = ENERGY_VIDEO_IDS.map((id) => feedClipFor(id)!);

// The feed keeps its order and opens at the tapped clip. A clip from outside the feed goes first.
export function feedAt(id: string): { clips: FeedClip[]; startIndex: number } | null {
  const startIndex = ENERGY_FEED_CLIPS.findIndex((c) => c.id === id);
  if (startIndex >= 0) return { clips: ENERGY_FEED_CLIPS, startIndex };
  const clip = feedClipFor(id);
  return clip && { clips: [clip, ...ENERGY_FEED_CLIPS], startIndex: 0 };
}

// A 9:16 clip with a plain fill always spans the full width: no side gaps on short screens, no side crop on tall ones.
const clipFit = (clip: FeedClip) =>
  clip.backdropFill
    ? "absolute inset-x-0 top-1/2 aspect-[9/16] w-full -translate-y-1/2 object-cover"
    : `absolute inset-0 h-full w-full ${clip.contain ? "object-contain" : "object-cover"}`;

const HERO = {
  photo: "/images/home/new-era-1.jpg",
  positionTall: "55% 40%",
  holdMs: 3000,
};

const GLIDE_MS = 450;

const SOUND_HINT_MS = 4000;
const SOUND_HEARD_KEY = "clip-sound-heard";

// `top` is where the bubble's top edge sits, in percent of the video's height, clear of the burned-in captions.
type ClipComment = { avatar: string; text: string; at: number; top: number };

const COMMENTS: Record<string, ClipComment> = {
  "concert-where-i-wanna-be": {
    avatar: "mkgeezy",
    text: "What a vibe!! Energy on\u00A0\u{1F525}",
    at: 16,
    top: 30,
  },
  "concert-fulton-md": {
    avatar: "jaspy",
    text: "Seeing you in your element gives me true happiness",
    at: 70,
    top: 12,
  },
  "concert-so-gone-mexico": {
    avatar: "gigikmd",
    text: "Another excellent performance\u2026 the momentum is building",
    at: 13,
    top: 64,
  },
};

const COMMENT_HOLD_S = 5;

// The feed of / and /watch: these many clips, a choice slide, the rest, then a final slide laid out like it.
const CHOICE_AFTER = 3;
const CHOICE_HOLD_MS = 4000;
const BOOK_HREF = "/book";

const END_CTA = `inline-flex min-h-11 items-center justify-center whitespace-nowrap ${CONTROL_RADIUS} ${ACCENT_BG} px-5`;
const END_FONT = { fontFamily: "var(--font-parkinsans), system-ui, sans-serif" };
const BOOK_CLASS = `inline-flex min-h-11 items-center justify-center whitespace-nowrap ${CONTROL_RADIUS} bg-blue-600 px-5 text-lg font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white`;
const SUPPORT_CLASS = `inline-flex h-11 items-stretch overflow-hidden whitespace-nowrap ${CONTROL_RADIUS} bg-white/15 text-lg font-semibold text-white hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white`;
const QUIET_CLASS = "inline-flex min-h-11 min-w-11 items-center justify-center px-4 text-lg font-semibold text-white/80 [-webkit-tap-highlight-color:transparent] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";


const QUOTE_SHADOW = "0 1px 2px rgba(0,0,0,.6), 0 0 18px rgba(0,0,0,.45)";

const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const track = (event: string, props: Record<string, string | number> = {}) =>
  posthog.capture(event, { ...props, route: window.location.pathname, viewport: viewportClass() });

const feedSource = (path: string) => (path === "/" ? "home" : path.split("/")[1]);

export type FeedEnd = { label: string; href?: string; target?: string; onSelect?: () => void };

export type ClipFeedHandle = { silence: () => void };

export type ClipFeedProps = {
  withPhoto: boolean;
  startIndex?: number;
  startTime?: number;
  top?: ReactNode;
  onClose?: () => void;
  onLoudPlay?: () => void;
  onLoudEnd?: () => void;
  initialSound?: boolean;
  clips?: FeedClip[];
  end?: FeedEnd;
  choices?: boolean;
};

const useIsoLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

const ClipFeed = forwardRef<ClipFeedHandle, ClipFeedProps>(function ClipFeed(
  {
    withPhoto,
    startIndex,
    startTime,
    top,
    onClose,
    onLoudPlay,
    onLoudEnd,
    initialSound = false,
    clips: CLIPS = ENERGY_FEED_CLIPS,
    end,
    choices = false,
  },
  ref,
) {
  const off = withPhoto ? 1 : 0;
  const items: (FeedClip | "photo" | "choice")[] = withPhoto ? ["photo", ...CLIPS] : [...CLIPS];
  const choiceAt = choices && CLIPS.length > CHOICE_AFTER ? off + CHOICE_AFTER : -1;
  if (choiceAt >= 0) items.splice(choiceAt, 0, "choice");
  // The clip on a slide; null on the photo, the choice slide and the end card.
  const clipAt = (i: number) => {
    const item = items[i];
    return typeof item === "object" ? item : null;
  };
  // Slide index as analytics counts it: the choice slide is not a clip.
  const statIndex = (i: number) => (choiceAt >= 0 && i > choiceAt ? i - 1 : i);
  const clipEnd = items.length;
  const hasEnd = !!end || choices;
  const count = clipEnd + (hasEnd ? 1 : 0);
  const endBackdrop = CLIPS[CLIPS.length - 1]?.backdrop ?? CLIPS[CLIPS.length - 1]?.thumbnail;
  const firstSlide =
    Math.min(Math.max(startIndex ?? 0, 0), CLIPS.length - 1) +
    (startIndex == null ? 0 : off);
  const [soundOn, setSoundOn] = useState(initialSound);
  // "Tap for sound" beside the speaker: once per feed, never in a dialog or after sound has been on.
  const [hint, setHint] = useState(false);
  const hinted = useRef(false);
  const [cur, setCur] = useState(firstSlide);
  const [onCard, setOnCard] = useState(false);
  const [atTop, setAtTop] = useState(firstSlide === 0);
  // On the photo only.
  const pillOn = withPhoto && cur === 0;
  const viewed = useRef(new Set<string>());
  const viewAcc = useRef({ c: -1, t: 0, acc: 0 });
  const maxIdx = useRef(firstSlide);
  const openedTracked = useRef(false);
  const closeTracked = useRef(false);
  const prevCur = useRef<number | null>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const slides = useRef<(HTMLDivElement | null)[]>([]);
  const curRef = useRef(firstSlide);
  const soundRef = useRef(initialSound);
  const loudRef = useRef(false);
  const cbs = useRef({ onLoudPlay, onLoudEnd, onClose });
  cbs.current = { onLoudPlay, onLoudEnd, onClose };
  const trackClose = (method: string) => {
    if (closeTracked.current) return;
    closeTracked.current = true;
    track("clip_feed_closed", { method, clips_seen: viewed.current.size, max_index: maxIdx.current });
  };
  const closeFeed = (method: string) => {
    trackClose(method);
    cbs.current.onClose?.();
  };
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  const down = useRef<{ x: number; y: number } | null>(null);
  const photoStart = useRef(0);
  const glide = useRef(0);
  const countdown = useRef<HTMLSpanElement>(null);
  const commentEl = useRef<HTMLDivElement>(null);
  const commentText = useRef<HTMLSpanElement>(null);
  const commentAvatar = useRef<HTMLImageElement>(null);
  const commentShown = useRef(-1);
  const covers = useRef<(HTMLImageElement | null)[]>([]);
  const { pause: pauseSong } = useAudio();
  // Without inline playback: the one video in the native player, and the slide of the clip it shows.
  // From the second clip on, that element belongs to an earlier slide.
  const native = useRef<NativePlayerVideo | null>(null);
  const watched = useRef(firstSlide);
  const unhook = useRef(() => {});
  const closing = useRef(false);
  const [tapOnly, setTapOnly] = useState(false);

  const setLoud = (on: boolean) => {
    if (loudRef.current === on) return;
    loudRef.current = on;
    if (on) cbs.current.onLoudPlay?.();
    else cbs.current.onLoudEnd?.();
  };

  const silence = () => {
    soundRef.current = false;
    videos.current.forEach((v) => {
      if (v) v.muted = true;
    });
    setSoundOn(false);
    setLoud(false);
  };

  useImperativeHandle(ref, () => ({ silence }));

  const offerHint = () => {
    if (hinted.current || onClose || initialSound || soundRef.current) return;
    hinted.current = true;
    if (!sessionStorage.getItem(SOUND_HEARD_KEY)) setHint(true);
  };

  useEffect(() => {
    if (!hint) return;
    const t = window.setTimeout(() => setHint(false), SOUND_HINT_MS);
    return () => window.clearTimeout(t);
  }, [hint]);

  useEffect(() => {
    if (!soundOn) return;
    sessionStorage.setItem(SOUND_HEARD_KEY, "1");
    setHint(false);
  }, [soundOn]);

  const playCurrent = (v: HTMLVideoElement) => {
    v.muted = !soundRef.current;
    v.play().catch(() => {
      if (v.muted) return;
      silence();
      v.play().catch(() => {});
    });
  };

  const loadClip = (i: number, preload: "auto" | "metadata") => {
    const video = videos.current[i];
    const clip = clipAt(i);
    if (!video || !clip) return;
    if (!video.src) {
      video.preload = preload;
      video.src = clip.src;
    } else if (preload === "auto") {
      video.preload = "auto";
    }
  };

  // After webkitExitFullscreen() the player is still closing: a new src or load() now leaves it on screen,
  // black, for good. So leave the element as it is; playNative gives it its own clip back.
  const closeNative = (e?: Event) => {
    const video = native.current;
    if (!video) return;
    native.current = null;
    unhook.current();
    video.pause();
    if (e?.type !== "webkitendfullscreen" && video.webkitDisplayingFullscreen) {
      closing.current = true;
      let timer = 0;
      const closed = () => {
        window.clearTimeout(timer);
        video.removeEventListener("webkitendfullscreen", closed);
        closing.current = false;
      };
      timer = window.setTimeout(closed, 3000); // in case the event never comes
      video.addEventListener("webkitendfullscreen", closed);
      video.webkitExitFullscreen?.();
    }
    setLoud(false);
    goTo(watched.current, false);
  };

  const playInPlayer = (video: NativePlayerVideo) =>
    video.play().catch((e) => {
      // AbortError: our own pause or a new src got there first.
      if (e?.name !== "AbortError" && native.current === video) closeNative();
    });

  const playNative = (i: number) => {
    const video = videos.current[i];
    const clip = clipAt(i);
    if (!video || !clip || native.current || closing.current) return;
    // It may hold the clip it went on to, or one that failed to load.
    if (video.error || video.getAttribute("src") !== clip.src) video.src = clip.src;
    video.preload = "auto";
    pauseSong();
    native.current = video;
    watched.current = i;
    video.addEventListener("webkitendfullscreen", closeNative);
    video.addEventListener("error", closeNative);
    unhook.current = () => {
      video.removeEventListener("webkitendfullscreen", closeNative);
      video.removeEventListener("error", closeNative);
    };
    video.muted = false;
    playInPlayer(video);
    if (i !== curRef.current) goTo(i, false);
  };

  // At a clip's end the next one goes into the same element, which stays in the player without a tap.
  const nextInPlayer = (video: NativePlayerVideo) => {
    const next = watched.current + 1;
    const clip = clipAt(next);
    watched.current = Math.min(next, count - 1);
    if (!clip || !video.webkitDisplayingFullscreen) return closeNative();
    video.src = clip.src;
    playInPlayer(video);
    goTo(next, false);
  };

  useIsoLayoutEffect(() => {
    setTapOnly(!canPlayInline());
    const feed = feedRef.current;
    if (feed && firstSlide > 0) feed.scrollTop = firstSlide * feed.clientHeight;
    if (startIndex != null && startTime) {
      loadClip(firstSlide, "auto");
      const v = videos.current[firstSlide];
      if (v) {
        if (v.readyState >= 1) v.currentTime = startTime;
        else
          v.addEventListener(
            "loadedmetadata",
            () => {
              v.currentTime = startTime;
            },
            { once: true },
          );
      }
    }
  }, []);

  useEffect(() => {
    if (!openedTracked.current) {
      openedTracked.current = true;
      track("clip_feed_opened", {
        source: feedSource(window.location.pathname),
        clip_id: clipAt(firstSlide)?.id ?? "photo",
        index: firstSlide,
      });
    }
    feedRef.current?.focus({ preventScroll: true });
    if (initialSound) {
      pauseSong();
      setLoud(true);
      // A dialog was opened by a tap, so its clip may start at once.
      if (!canPlayInline()) playNative(firstSlide);
    }
    return () => {
      closeNative();
      if (loudRef.current) {
        loudRef.current = false;
        cbs.current.onLoudEnd?.();
      }
    };
  }, []);

  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeFeed("escape");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [!!onClose]);

  useEffect(() => {
    const feed = feedRef.current;
    if (!feed) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            const i = Number((e.target as HTMLElement).dataset.slide);
            curRef.current = i;
            setCur(i);
            setOnCard(i >= clipEnd || i === choiceAt);
          }
        }
      },
      { root: feed, threshold: 0.6 },
    );
    slides.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    maxIdx.current = Math.max(maxIdx.current, Math.min(cur, clipEnd - 1));
    if (hasEnd && cur >= clipEnd) track("clip_end_card_shown", { clips_seen: viewed.current.size });
    if (cur === choiceAt) track("clip_choice_shown", { clips_seen: viewed.current.size });
  }, [cur]);

  useEffect(() => {
    const arrived = prevCur.current !== null && prevCur.current !== cur;
    prevCur.current = cur;
    // The player has the one video; no slide loads or plays under it.
    if (native.current) return;
    if (withPhoto && cur === 0) {
      videos.current.forEach((v) => v?.pause());
      setLoud(false);
      photoStart.current = performance.now();
      const preload = window.setTimeout(() => loadClip(1, "auto"), 1000);
      const advance = reducedMotion()
        ? 0
        : window.setTimeout(() => goTo(1), HERO.holdMs);
      return () => {
        window.clearTimeout(preload);
        window.clearTimeout(advance);
      };
    }
    if (!clipAt(cur)) {
      videos.current.forEach((v) => v?.pause());
      setLoud(false);
      if (cur === choiceAt) loadClip(cur + 1, "auto");
      return;
    }
    loadClip(cur, "auto");
    loadClip(cur + 1 === choiceAt ? cur + 2 : cur + 1, "metadata");
    videos.current.forEach((v, i) => {
      if (!v) return;
      if (i === cur) {
        if (arrived) v.currentTime = 0;
        if (canPlayInline()) playCurrent(v);
      } else {
        v.pause();
      }
    });
    const video = videos.current[cur];
    if (!video || !canPlayInline()) return;
    let skip = 0;
    const onError = () => {
      skip = window.setTimeout(() => onEnded(cur), HERO.holdMs);
    };
    if (video.error) onError();
    video.addEventListener("error", onError);
    return () => {
      video.removeEventListener("error", onError);
      window.clearTimeout(skip);
    };
  }, [cur]);

  // The choice slide moves on by itself; the line under "Continue watching" shows it, and any interaction cancels.
  useEffect(() => {
    const fill = countdown.current;
    const slide = slides.current[choiceAt];
    if (cur !== choiceAt || !fill || !slide || reducedMotion()) return;
    const run = fill.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: CHOICE_HOLD_MS });
    run.onfinish = () => goTo(choiceAt + 1);
    const stop = () => run.cancel();
    // Only a pointer that moves counts: a resting mouse gets events when a slide scrolls under it.
    let at = "";
    const onMove = (e: PointerEvent) => {
      const next = `${e.clientX},${e.clientY}`;
      if (at && at !== next) stop();
      at = next;
    };
    slide.addEventListener("pointerdown", stop);
    slide.addEventListener("pointermove", onMove);
    slide.addEventListener("focusin", stop);
    window.addEventListener("keydown", stop);
    document.addEventListener("visibilitychange", stop);
    return () => {
      stop();
      slide.removeEventListener("pointerdown", stop);
      slide.removeEventListener("pointermove", onMove);
      slide.removeEventListener("focusin", stop);
      window.removeEventListener("keydown", stop);
      document.removeEventListener("visibilitychange", stop);
    };
  }, [cur]);

  useEffect(() => {
    let resume = false;
    const onVisibility = () => {
      const video = videos.current[curRef.current];
      if (!video || !canPlayInline()) return;
      if (document.hidden) {
        resume = !video.paused;
        video.pause();
      } else if (resume) {
        playCurrent(video);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    const last: number[] = [];
    const tick = () => {
      const c = native.current ? watched.current : curRef.current;
      const videoAt = (i: number) => (native.current && i === c ? native.current : videos.current[i]);
      const video = videoAt(c);
      const progress =
        withPhoto && c === 0
          ? Math.min((performance.now() - photoStart.current) / HERO.holdMs, 1)
          : video && video.duration > 0
            ? Math.min(video.currentTime / video.duration, 1)
            : 0;
      const cv = videoAt(c);
      if (cv && c >= off && !cv.paused) {
        const va = viewAcc.current;
        if (va.c !== c) {
          va.c = c;
          va.t = cv.currentTime;
          va.acc = 0;
        } else {
          const d = cv.currentTime - va.t;
          if (d > 0 && d < 0.5) va.acc += d;
          va.t = cv.currentTime;
        }
        const id = clipAt(c)?.id;
        if (id && va.acc >= 2 && !viewed.current.has(id)) {
          viewed.current.add(id);
          track("clip_viewed", { clip_id: id, index: statIndex(c) });
        }
      }
      bars.current.forEach((bar, i) => {
        if (!bar) return;
        const scale =
          i < c
            ? 1
            : i === c
              ? reduced.matches
                ? 1
                : Math.round(progress * 200) / 200
              : 0;
        if (last[i] === scale) return;
        last[i] = scale;
        bar.style.transform = `scaleY(${scale})`;
      });
      const bubble = commentEl.current;
      const bubbleText = commentText.current;
      if (bubble && bubbleText) {
        const comment = COMMENTS[clipAt(c)?.id ?? ""];
        const v = videoAt(c);
        const show =
          !!comment &&
          !!v &&
          !v.paused &&
          v.currentTime >= comment.at &&
          v.currentTime < comment.at + COMMENT_HOLD_S;
        const key = show ? c : -1;
        if (commentShown.current !== key) {
          commentShown.current = key;
          const still = reduced.matches;
          if (show) {
            bubbleText.textContent = comment.text;
            const avatar = commentAvatar.current;
            const avatarSrc = `/images/comments/${comment.avatar}.webp`;
            if (avatar && avatar.getAttribute("src") !== avatarSrc) {
              avatar.style.display = "none";
              avatar.src = avatarSrc;
            }
            // Videos are 9:16 and centred in the frame, so a cover crop moves and scales the point with them.
            // The limits keep it on screen, below the Close button.
            bubble.style.top = `min(100% - 120px, max(env(safe-area-inset-top, 0px) + 76px, 50% + ${(comment.top - 50) / 100} * max(100%, 100cqw * 16 / 9)))`;
          }
          bubble.style.transition = show
            ? still
              ? "opacity 300ms ease"
              : "opacity 300ms ease, transform 300ms ease"
            : "opacity 600ms ease, transform 0s linear 600ms";
          bubble.style.opacity = show ? "1" : "0";
          bubble.style.transform = show || still ? "none" : "translateY(8px)";
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const feed = feedRef.current;
    const sec = sectionRef.current;
    if (!feed || !sec || !cbs.current.onClose) return;
    const still = reducedMotion();
    let y0 = 0;
    let t0 = 0;
    let dy = 0;
    let armed = false;
    let closing = false;
    let timer = 0;
    const settle = () => {
      sec.style.transition = "transform 250ms ease-out";
      sec.style.transform = "";
      timer = window.setTimeout(() => {
        sec.style.transition = "";
      }, 260);
    };
    const onStart = (e: TouchEvent) => {
      if (closing) return;
      armed = e.touches.length === 1 && feed.scrollTop <= 0 && curRef.current === 0;
      y0 = e.touches[0].clientY;
      t0 = performance.now();
      dy = 0;
      sec.style.transition = "none";
    };
    const onMove = (e: TouchEvent) => {
      if (!armed || closing) return;
      dy = e.touches[0].clientY - y0;
      if (dy <= 0 || feed.scrollTop > 0) {
        if (dy < -4) armed = false;
        sec.style.transform = "";
        return;
      }
      if (e.cancelable) e.preventDefault();
      if (!still) sec.style.transform = `translateY(${dy * 0.5}px)`;
    };
    const onEnd = (e: TouchEvent) => {
      if (!armed || closing) return;
      armed = false;
      const fast = dy > 24 && dy / Math.max(performance.now() - t0, 1) > 0.6;
      if (e.type === "touchend" && (dy > 90 || fast)) {
        closing = true;
        if (still) {
          closeFeed("pull");
          return;
        }
        sec.style.transition = "transform 200ms ease-in";
        sec.style.transform = "translateY(100%)";
        timer = window.setTimeout(() => closeFeed("pull"), 200);
        return;
      }
      settle();
    };
    feed.addEventListener("touchstart", onStart, { passive: true });
    feed.addEventListener("touchmove", onMove, { passive: false });
    feed.addEventListener("touchend", onEnd, { passive: true });
    feed.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      window.clearTimeout(timer);
      feed.removeEventListener("touchstart", onStart);
      feed.removeEventListener("touchmove", onMove);
      feed.removeEventListener("touchend", onEnd);
      feed.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  const revealVideo = (v: HTMLVideoElement, i: number) => {
    const hide = () => {
      const img = covers.current[i];
      if (img) img.style.opacity = "0";
    };
    if (
      typeof HTMLVideoElement.prototype.requestVideoFrameCallback === "function"
    ) {
      v.requestVideoFrameCallback(hide);
      return;
    }
    const onTime = () => {
      if (v.currentTime <= 0) return;
      v.removeEventListener("timeupdate", onTime);
      hide();
    };
    v.addEventListener("timeupdate", onTime);
  };

  const stopGlide = () => {
    cancelAnimationFrame(glide.current);
    glide.current = 0;
    if (feedRef.current) feedRef.current.style.scrollSnapType = "";
  };

  const goTo = (i: number, smooth = true) => {
    const feed = feedRef.current;
    if (!feed) return;
    stopGlide();
    const to = i * feed.clientHeight;
    if (!smooth || reducedMotion()) {
      feed.scrollTop = to;
      return;
    }
    const from = feed.scrollTop;
    const t0 = performance.now();
    feed.style.scrollSnapType = "none";
    const step = (now: number) => {
      const t = Math.min((now - t0) / GLIDE_MS, 1);
      feed.scrollTop =
        from +
        (to - from) * (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
      if (t < 1) glide.current = requestAnimationFrame(step);
      else stopGlide();
    };
    glide.current = requestAnimationFrame(step);
  };

  const tapEnd = (e: FeedEnd) => {
    track("clip_end_card_tapped", { action: "cta", label: e.label, target: e.href ?? e.target ?? "form" });
    if (onClose) trackClose("cta");
    e.onSelect?.();
  };

  const onEnded = (i: number) => {
    const video = native.current;
    if (video && videos.current[i] === video) return nextInPlayer(video);
    if (i !== curRef.current) return;
    if (i + 1 < count) goTo(i + 1);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step =
      e.key === "ArrowDown" || e.key === "PageDown"
        ? 1
        : e.key === "ArrowUp" || e.key === "PageUp"
          ? -1
          : 0;
    if (!step) return;
    e.preventDefault();
    const next = curRef.current + step;
    if (next >= 0 && next < count) goTo(next);
  };

  const onClick = (e: React.MouseEvent) => {
    const d = down.current;
    down.current = null;
    if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) return;
    if (curRef.current >= clipEnd) return;
    if (!canPlayInline()) return playNative(Math.max(curRef.current, off));
    toggleSound();
  };

  const toggleSound = () => {
    const on = !soundRef.current;
    soundRef.current = on;
    if (on) pauseSong();
    videos.current.forEach((v) => {
      if (v) v.muted = !on;
    });
    setSoundOn(on);
    if (on) setLoud(true);
    if (!on) {
      setLoud(false);
      return;
    }
    const i = Math.max(curRef.current, off);
    loadClip(i, "auto");
    videos.current[i]?.play().catch(() => {});
    if (i !== curRef.current) goTo(i);
  };

  // Mid-feed (`index` < clipEnd) and as the last slide: two buttons in the same place; the last swaps "Continue watching" for support.
  const choiceSlide = (index: number) => {
    const last = index === clipEnd;
    const tapped = (action: string, label: string, target: string) =>
      track(last ? "clip_end_card_tapped" : "clip_choice_tapped", { action, label, target });
    return (
      <div
        key={last ? "end" : "choice"}
        data-slide={index}
        ref={(el) => {
          slides.current[index] = el;
        }}
        onClick={(e) => e.stopPropagation()}
        inert={cur !== index}
        className="relative h-full w-full snap-start snap-always overflow-hidden bg-black cursor-default"
      >
        <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: BLUE_FILL }} />
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6">
          <Link href={BOOK_HREF} className={`w-72 ${BOOK_CLASS}`} style={END_FONT} onClick={() => tapped("cta", BOOK_CTA, BOOK_HREF)}>
            {BOOK_CTA}
          </Link>
          {last ? (
            <Link
              href="/support"
              onClick={() => tapped("support", "Support my tour", "/support")}
              className={`w-72 ${SUPPORT_CLASS}`}
              style={END_FONT}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/flag-ca.svg" alt="" className="h-full w-9 object-cover" />
              <span className="flex flex-1 items-center justify-center">Support my tour</span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/flag-us.svg" alt="" className="h-full w-9 object-cover object-left" />
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => {
                tapped("continue", "Continue watching", "feed");
                feedRef.current?.focus({ preventScroll: true });
                goTo(index + 1);
              }}
              className={`w-72 ${QUIET_CLASS}`}
              style={END_FONT}
            >
              <span className="relative">
                Continue watching
                <span
                  ref={countdown}
                  aria-hidden
                  className="absolute inset-x-0 -bottom-1 h-0.5 origin-left scale-x-0 bg-white/70"
                />
              </span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <section ref={sectionRef} className="home-grid relative h-full w-full overflow-hidden">
      <div className="absolute inset-0 overflow-hidden md:overflow-visible md:inset-auto md:left-1/2 md:top-0 md:h-full md:aspect-[9/16] md:-translate-x-1/2 [container-type:inline-size] [--edge:max(0.5rem,env(safe-area-inset-bottom))]">
        <div
          ref={feedRef}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onPointerDown={(e) => {
            down.current = { x: e.clientX, y: e.clientY };
            if (glide.current) stopGlide();
          }}
          onClick={onClick}
          onScroll={(e) => setAtTop(e.currentTarget.scrollTop < 8)}
          className="absolute inset-0 overflow-y-auto snap-y snap-mandatory overscroll-contain cursor-pointer outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [-webkit-tap-highlight-color:transparent]"
        >
          {items.map((item, i) => {
            const clip = clipAt(i);
            if (item === "choice") return choiceSlide(i);
            return (
            <div
              key={clip?.id ?? "photo"}
              ref={(el) => {
                slides.current[i] = el;
              }}
              data-slide={i}
              className="relative h-full w-full snap-start snap-always overflow-hidden bg-black"
            >
              {clip ? (
                <>
                  {clip.contain && clip.backdrop && <BlurredBackdrop src={clip.backdrop} fill={clip.backdropFill} eager={Math.abs(i - cur) <= 1} />}
                  <video
                    ref={(el) => {
                      videos.current[i] = el;
                    }}
                    className={clipFit(clip)}
                    preload="none"
                    muted
                    playsInline
                    aria-hidden
                    onEnded={() => onEnded(i)}
                    onPlaying={(e) => {
                      // The native player shows its own picture; the slide keeps its poster.
                      if (canPlayInline()) revealVideo(e.currentTarget, i);
                      if (i === curRef.current) offerHint();
                      if (native.current === e.currentTarget || (i === curRef.current && soundRef.current))
                        setLoud(true);
                    }}
                    onPause={(e) => {
                      if (i === curRef.current || native.current === e.currentTarget) setLoud(false);
                    }}
                  />
                  {clip.thumbnail && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      ref={(el) => {
                        covers.current[i] = el;
                        retryBroken(el);
                      }}
                      onError={originalOnError(clip.thumbnail)}
                      src={posterSrc(clip.thumbnail, 1080)}
                      // Opened from a tile: its cached 640 cover shows while 1080 loads.
                      style={
                        startIndex != null && i === firstSlide
                          ? { background: `center / ${clip.contain ? "contain no-repeat" : "cover"} url(${posterSrc(clip.thumbnail, 640)})` }
                          : undefined
                      }
                      loading={Math.abs(i - cur) <= 1 ? "eager" : "lazy"}
                      alt=""
                      aria-hidden
                      className={`pointer-events-none ${clipFit(clip)} transition-opacity duration-500 ease-out motion-reduce:transition-none`}
                    />
                  )}
                  {tapOnly && i === cur && (
                    // The click reaches the feed, which opens the native player.
                    <button
                      type="button"
                      aria-label={`Play ${clip.title ?? "clip"}`}
                      className="absolute left-1/2 top-1/2 grid h-16 w-16 -translate-x-1/2 -translate-y-1/2 place-items-center [filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.45))]"
                    >
                      <PlayGlyph width={32} height={36} />
                    </button>
                  )}
                </>
              ) : (
                <Image
                  alt=""
                  src={HERO.photo}
                  fill
                  priority
                  sizes="(min-width: 768px) 56vh, 100vw"
                  className="object-cover [object-position:var(--pos-tall)]"
                  style={
                    { "--pos-tall": HERO.positionTall } as React.CSSProperties
                  }
                />
              )}
            </div>
            );
          })}
          {hasEnd && (choices ? choiceSlide(clipEnd) : end && (
            <div
              data-slide={clipEnd}
              ref={(el) => {
                slides.current[clipEnd] = el;
              }}
              onClick={(e) => e.stopPropagation()}
              className="relative h-full w-full snap-start snap-always overflow-hidden bg-black"
            >
              {endBackdrop && <BlurredBackdrop src={endBackdrop} fill={CLIPS[CLIPS.length - 1]?.backdropFill} />}
              <div className="absolute inset-0 flex flex-col items-center justify-center px-6">
                {end.href ? (
                  <Link href={end.href} className={END_CTA} style={END_FONT} onClick={() => tapEnd(end)}>
                    {end.label}
                  </Link>
                ) : (
                  <button type="button" className={END_CTA} style={END_FONT} onClick={() => tapEnd(end)}>
                    {end.label}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    track("clip_end_card_tapped", { action: "watch_again", label: "Watch again", target: "feed" });
                    goTo(0, false);
                  }}
                  className={`mt-3 ${QUIET_CLASS}`}
                  style={END_FONT}
                >
                  Watch again
                </button>
              </div>
            </div>
          ))}
        </div>

        <div
          aria-hidden
          className="pointer-events-none absolute right-0 top-1/2 z-20 flex -translate-y-1/2 flex-col items-center"
          style={{ opacity: onCard ? 0 : 1 }}
        >
          {items.map((item, i) => item === "choice" ? null : (
            <span
              key={clipAt(i)?.id ?? "photo"}
              className="flex h-9 w-8 items-center justify-center"
            >
              <span
                className="relative block h-6 w-[3px] overflow-hidden rounded-full"
                style={{
                  background: "rgba(255,255,255,.22)",
                  boxShadow: "0 0 2px rgba(0,0,0,.35)",
                }}
              >
                <span
                  ref={(el) => {
                    bars.current[i] = el;
                  }}
                  className="absolute inset-0 origin-top"
                  style={{
                    background: "rgba(255,255,255,.75)",
                    transform: "scaleY(0)",
                  }}
                />
              </span>
            </span>
          ))}
        </div>

        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-32 bg-gradient-to-t from-black/55 to-transparent"
        />

        {onClose && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 z-10 h-24 bg-gradient-to-b from-black/40 to-transparent"
          />
        )}

        {onClose && (
          <button
            type="button"
            onClick={() => closeFeed("close_button")}
            aria-label="Close"
            className="absolute right-[max(0.75rem,env(safe-area-inset-right,0px))] top-[max(1rem,calc(env(safe-area-inset-top,0px)+0.5rem))] md:top-4 z-30 grid h-11 w-11 place-items-center rounded-full text-white [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <XIcon size={24} weight="bold" />
          </button>
        )}

        {!tapOnly && <button
          type="button"
          onClick={toggleSound}
          aria-label={soundOn ? "Turn sound off" : "Turn sound on"}
          aria-pressed={soundOn}
          tabIndex={onCard ? -1 : 0}
          style={{ opacity: onCard ? 0 : 1, pointerEvents: onCard ? "none" : undefined }}
          className={`absolute right-3 bottom-[var(--edge)] z-20 flex h-11 items-center justify-end rounded-full text-white transition-colors duration-300 motion-reduce:transition-none [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
            hint ? "bg-neutral-900/80 backdrop-blur-sm" : "bg-transparent"
          }`}
        >
          <span
            aria-hidden
            className={`overflow-hidden whitespace-nowrap text-base font-semibold transition-[max-width,opacity] duration-300 motion-reduce:transition-none ${
              hint ? "max-w-[10rem] opacity-100" : "max-w-0 opacity-0"
            }`}
            style={END_FONT}
          >
            <span className="block pl-4 pr-0.5">Tap for sound</span>
          </span>
          <span className="grid h-11 w-11 place-items-center">
            {soundOn ? (
              <SpeakerHighIcon size={24} weight="fill" />
            ) : (
              <SpeakerSlashIcon size={24} weight="fill" />
            )}
          </span>
        </button>}

        <div
          className={`absolute inset-x-0 top-0 z-20 flex flex-col items-center pointer-events-none px-6 ${
            onClose && !top
              ? "pt-[calc(max(1rem,calc(env(safe-area-inset-top,0px)+0.5rem))+48px)] md:pt-[calc(1rem+44px)]"
              : "pt-[max(1rem,env(safe-area-inset-top))]"
          }`}
        >
          <div
            className={`flex justify-center w-full transition-opacity duration-200 motion-reduce:transition-none ${
              pillOn ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
            }`}
            aria-hidden={pillOn ? undefined : true}
            inert={!pillOn}
            onClickCapture={
              withPhoto
                ? (e) => {
                    if ((e.target as HTMLElement).closest("a,button")) track("home_support_pill_tapped", { index: cur });
                  }
                : undefined
            }
          >
            {top}
          </div>
        </div>

        <div
          ref={commentEl}
          aria-hidden
          className="pointer-events-none absolute inset-x-0 z-20 mx-auto text-white"
          style={{
            display: "flex",
            alignItems: "center",
            width: "fit-content",
            maxWidth: "min(calc(100vw - 52px), 320px)",
            opacity: 0,
            transform: "translateY(8px)",
            textAlign: "left",
            fontFamily: "var(--font-parkinsans), system-ui, sans-serif",
            fontSize: 15,
            fontWeight: 400,
            lineHeight: 1.35,
            textShadow: QUOTE_SHADOW,
          }}
        >
          <span
            style={{
              display: "flex",
              flex: "none",
              alignItems: "center",
              justifyContent: "center",
              width: 32,
              height: 32,
              boxSizing: "border-box",
              borderRadius: "50%",
              border: "1px solid rgba(255,255,255,.2)",
              background: "linear-gradient(135deg, #c3cad3, #5f6a78)",
              color: "rgba(255,255,255,.6)",
              marginRight: 10,
              position: "relative",
              overflow: "hidden",
            }}
          >
            <UserIcon size={20} weight="fill" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={commentAvatar}
              alt=""
              onLoad={(e) => {
                e.currentTarget.style.display = "block";
              }}
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
              style={{
                display: "none",
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                borderRadius: "50%",
                objectFit: "cover",
              }}
            />
          </span>
          <span style={{ flex: "0 1 auto", minWidth: 0, fontWeight: 400 }}>
            <span ref={commentText} />
          </span>
        </div>

        {withPhoto && (
          <h1
            className={`pointer-events-none absolute left-6 bottom-[var(--edge)] z-20 flex h-11 items-center font-bebas ${HERO_TYPE} leading-none whitespace-nowrap text-left transition-opacity duration-300 ${
              atTop ? "opacity-100" : "opacity-0"
            }`}
          >
            <span className="text-white">PEYT</span>
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-400 to-pink-500">
              SPENCER
            </span>
          </h1>
        )}
      </div>
    </section>
  );
});

export default ClipFeed;
