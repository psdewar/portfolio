"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  ReactNode,
  useRef,
  useCallback,
  Suspense,
} from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { getVideoMetadata } from "app/lib/videos.config";
import { useScrollLock } from "app/hooks/useScrollLock";
import { canPlayInline } from "app/lib/inlineVideo";

interface VideoContextType {
  videoState: {
    isOpen: boolean;
    videoId: string | null;
    startTime: number;
  };
  openVideo: (videoId: string, videoSrc: string, instagramUrl?: string) => void;
  closeVideo: () => void;
  registerVideo: (videoId: string, videoSrc: string, instagramUrl?: string) => void;
}

const VideoContext = createContext<VideoContextType | null>(null);

export const useVideo = () => {
  const context = useContext(VideoContext);
  if (!context) {
    throw new Error("useVideo must be used within VideoProvider");
  }
  return context;
};

function VideoParamsHandler({
  onVideoFromUrl,
  handledRef,
}: {
  onVideoFromUrl: (videoId: string, startTime: number) => void;
  handledRef: { current: string | null };
}) {
  const searchParams = useSearchParams();

  useEffect(() => {
    const videoParam = searchParams.get("video");
    const timeParam = searchParams.get("t");
    const lastHandled = handledRef.current;

    if (videoParam && videoParam !== lastHandled) {
      handledRef.current = videoParam;
      onVideoFromUrl(videoParam, timeParam ? parseInt(timeParam, 10) : 0);
    } else if (!videoParam && lastHandled) {
      handledRef.current = null;
    }
  }, [searchParams, onVideoFromUrl, handledRef]);

  return null;
}

export function VideoProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [videoState, setVideoState] = useState<{
    isOpen: boolean;
    videoId: string | null;
    startTime: number;
  }>({ isOpen: false, videoId: null, startTime: 0 });
  const [modalData, setModalData] = useState<{
    videoSrc: string;
    instagramUrl?: string;
    poster?: string;
    fromUrl?: boolean; // Track if video was opened via URL parameter
  } | null>(null);

  const videoRegistryRef = useRef<Map<string, { videoSrc: string; instagramUrl?: string }>>(
    new Map()
  );
  const videoRef = useRef<HTMLVideoElement>(null);
  const handledVideoFromUrlRef = useRef<string | null>(null);
  const fullscreenTriedRef = useRef(false);

  const registerVideo = useCallback((videoId: string, videoSrc: string, instagramUrl?: string) => {
    videoRegistryRef.current.set(videoId, { videoSrc, instagramUrl });
  }, []);

  const handleVideoFromUrl = useCallback((videoId: string, startTime: number) => {
    setVideoState({
      isOpen: true,
      videoId,
      startTime,
    });

    // Try registry first, then fall back to manual registration
    const registryData = getVideoMetadata(videoId);
    const manualData = videoRegistryRef.current.get(videoId);

    if (registryData) {
      setModalData({
        videoSrc: registryData.src,
        instagramUrl: registryData.instagramUrl,
        poster: registryData.thumbnail,
        fromUrl: true,
      });
    } else if (manualData) {
      setModalData({ ...manualData, fromUrl: true });
    } else {
      console.warn(`Video "${videoId}" not found in registry or manual registrations`);
    }
  }, []);

  // Play on open. A click carries a user gesture, so the unmuted (fromUrl=false)
  // case starts with sound; URL-opened stays muted since arriving has no gesture.
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !videoState.isOpen || !modalData) return;
    // A link must not open the native player by itself; the poster waits for a tap, with sound.
    const byItself = !!modalData.fromUrl;
    el.muted = byItself && canPlayInline();
    if (videoState.startTime > 0) el.currentTime = videoState.startTime;
    if (!byItself || canPlayInline()) el.play().catch(() => {});
  }, [videoState.isOpen, modalData, videoState.startTime]);

  const openVideo = (videoId: string, videoSrc: string, instagramUrl?: string) => {
    handledVideoFromUrlRef.current = videoId; // mark handled so the URL sync below doesn't re-open it muted
    const url = new URL(window.location.href);
    url.searchParams.set("video", videoId);
    router.replace(url.pathname + url.search);
    setVideoState({ isOpen: true, videoId, startTime: 0 });
    setModalData({
      videoSrc,
      instagramUrl,
      poster: getVideoMetadata(videoId)?.thumbnail,
      fromUrl: false,
    }); // User-initiated, not from URL
  };

  const closeVideo = useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete("video");
    url.searchParams.delete("t");
    router.replace(url.pathname + url.search);
    setVideoState({ isOpen: false, videoId: null, startTime: 0 });
    setModalData(null);
    fullscreenTriedRef.current = false;
    if (typeof document !== "undefined" && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }
  }, [router]);

  const handleEnded = useCallback(() => {
    closeVideo();
  }, [closeVideo]);

  // Best-effort: on phones, take a landscape clip fullscreen the first time it plays.
  const enterFullscreenIfLandscape = useCallback(() => {
    const el = videoRef.current;
    if (!el || fullscreenTriedRef.current) return;
    if (!window.matchMedia?.("(pointer: coarse)")?.matches) return;
    if (el.videoWidth < el.videoHeight) return;
    fullscreenTriedRef.current = true;
    const iosVideo = el as HTMLVideoElement & { webkitEnterFullscreen?: () => void };
    try {
      if (el.requestFullscreen) {
        el.requestFullscreen()
          .then(() => {
            const orientation = screen.orientation as ScreenOrientation & {
              lock?: (o: string) => Promise<void>;
            };
            return orientation?.lock?.("landscape");
          })
          .catch(() => {});
      } else if (iosVideo.webkitEnterFullscreen) {
        iosVideo.webkitEnterFullscreen();
      }
    } catch {
      // fullscreen unsupported or blocked; leave the video playing inline
    }
  }, []);

  // Dimensions are only known at readyState >= 1; with preload="none" play can fire earlier.
  const handlePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.readyState >= 1) {
      enterFullscreenIfLandscape();
    } else {
      el.addEventListener("loadedmetadata", enterFullscreenIfLandscape, { once: true });
    }
  }, [enterFullscreenIfLandscape]);

  useScrollLock(videoState.isOpen && !!modalData);

  return (
    <VideoContext.Provider value={{ videoState, openVideo, closeVideo, registerVideo }}>
      <Suspense fallback={null}>
        <VideoParamsHandler onVideoFromUrl={handleVideoFromUrl} handledRef={handledVideoFromUrlRef} />
      </Suspense>
      {children}

      {videoState.isOpen && modalData && (
        <div className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-8">
          <div className="absolute inset-0" onClick={closeVideo} />
          <video
            ref={videoRef}
            src={modalData.videoSrc}
            poster={modalData.poster}
            controls
            muted={modalData.fromUrl}
            className="relative h-full max-h-screen w-auto max-w-full object-contain rounded"
            onEnded={handleEnded}
            onPlay={handlePlay}
            playsInline
            preload="none"
          />
          <div>
            <button
              aria-label="Close video"
              onClick={closeVideo}
              className="absolute top-4 right-4 text-white/80 hover:text-white text-2xl font-medium"
            >
              ✕
            </button>
            {modalData.instagramUrl && (
              <a
                aria-label="Open IG reel"
                href={modalData.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="absolute top-16 right-4 text-white/80 hover:text-white text-2xl font-medium flex items-center justify-center"
              >
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
                </svg>
              </a>
            )}
          </div>
        </div>
      )}
    </VideoContext.Provider>
  );
}
