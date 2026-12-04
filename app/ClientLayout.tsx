"use client";

import dynamic from "next/dynamic";
import { Suspense, useEffect, useRef } from "react";
import { useSearchParams, usePathname, useRouter } from "next/navigation";
import { PostHogProvider } from "./components/PostHogProvider";
import { AudioProvider } from "./contexts/AudioContext";
import { VideoProvider } from "./contexts/VideoContext";
import { DevToolsProvider } from "./contexts/DevToolsContext";
import { ToastProvider } from "./contexts/ToastContext";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Footer } from "./components/Footer";
import { useAudio } from "./contexts/AudioContext";
import { TRACK_DATA } from "./data/tracks";
import { isSupporterTrack } from "./data/supporter-config";
import { useSupporterStatus } from "./hooks/useSupporterStatus";
import SingleOverlay from "./components/SingleOverlay";
import { SiteRail } from "./components/SiteRail";
import { hasSiteRail, hidesDesktopHeader, isFundPath, isSignPath } from "./lib/route-checks";
import { LIVE_DESKTOP_HIDDEN } from "./live/live-breakpoint";

const RELOAD_KEY = "chunk-reloaded";
function withChunkRecovery<T>(load: () => Promise<T>): () => Promise<T> {
  return () =>
    load().then(
      (mod) => {
        sessionStorage.removeItem(RELOAD_KEY);
        return mod;
      },
      (err) => {
        if (!sessionStorage.getItem(RELOAD_KEY)) {
          sessionStorage.setItem(RELOAD_KEY, "1");
          window.location.reload();
        }
        throw err;
      },
    );
}

function NavbarPlaceholder() {
  const pathname = usePathname() ?? "/";
  if (isFundPath(pathname) || isSignPath(pathname)) return null;
  return (
    <div
      aria-hidden
      className={`w-full h-[65px] shrink-0 ${hasSiteRail(pathname) ? "hidden" : hidesDesktopHeader(pathname) ? LIVE_DESKTOP_HIDDEN : ""}`}
    />
  );
}

const Navbar = dynamic(
  withChunkRecovery(() => import("./Navbar").then((mod) => mod.Navbar)),
  { ssr: false, loading: () => <NavbarPlaceholder /> },
);
const GlobalAudioPlayer = dynamic(
  withChunkRecovery(() =>
    import("./components/GlobalAudioPlayer").then((mod) => mod.GlobalAudioPlayer),
  ),
  { ssr: false },
);
const MissingResourceIndicator = dynamic(
  withChunkRecovery(() =>
    import("./components/MissingResourceIndicator").then((mod) => mod.MissingResourceIndicator),
  ),
  { ssr: false },
);
const DevToolsPanel = dynamic(
  withChunkRecovery(() => import("./components/DevToolsPanel").then((mod) => mod.DevToolsPanel)),
  { ssr: false },
);

function SiteTools() {
  return (
    <>
      <Analytics />
      <SpeedInsights />
      <MissingResourceIndicator />
      <DevToolsPanel />
    </>
  );
}

function OverlayManager() {
  const pathname = usePathname() ?? "/";
  const searchParams = useSearchParams();
  const router = useRouter();
  const { loadTrack, setPlaylist, pause } = useAudio();
  const isSupporter = useSupporterStatus();

  const overlayTrackId = searchParams?.get("play") ?? null;
  const arrivalId = useRef(overlayTrackId ?? TRACK_DATA.find((t) => `/${t.id}` === pathname)?.id ?? null);
  const trackIndex = overlayTrackId ? TRACK_DATA.findIndex((t) => t.id === overlayTrackId) : -1;
  const overlayTrackData = trackIndex >= 0 ? TRACK_DATA[trackIndex] : null;
  const hasPrevNext = TRACK_DATA.length > 1 && trackIndex >= 0;
  const prevTrackData = hasPrevNext
    ? TRACK_DATA[(trackIndex - 1 + TRACK_DATA.length) % TRACK_DATA.length]
    : null;
  const nextTrackData = hasPrevNext
    ? TRACK_DATA[(trackIndex + 1) % TRACK_DATA.length]
    : null;

  const isOgMode = searchParams?.get("og") === "true";
  const isAdminPage = pathname.startsWith("/admin");

  useEffect(() => {
    const playable = TRACK_DATA
      .filter((t) => (t.source ?? "hosted") === "hosted" && (!isSupporterTrack(t.id) || isSupporter))
      .map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
        src: t.audioUrl,
        thumbnail: t.thumbnail,
        duration: t.duration,
      }));
    if (playable.length) setPlaylist(playable);
  }, [isSupporter, setPlaylist]);

  useEffect(() => {
    if (!overlayTrackData) return;
    const isHosted = (overlayTrackData.source ?? "hosted") === "hosted";
    const isGated = isSupporterTrack(overlayTrackData.id) && !isSupporter;
    if (!isHosted || isGated) {
      pause();
      return;
    }
    const arrival = overlayTrackData.id === arrivalId.current;
    arrivalId.current = null;
    loadTrack(
      {
        id: overlayTrackData.id,
        title: overlayTrackData.title,
        artist: overlayTrackData.artist,
        src: overlayTrackData.audioUrl,
        thumbnail: overlayTrackData.thumbnail,
        duration: overlayTrackData.duration,
      },
      true,
      arrival,
    );
  }, [overlayTrackId, isSupporter, loadTrack, pause]);

  if (!overlayTrackData || isOgMode || isAdminPage) return null;

  const openOverlayTrack = (trackId: string) => {
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    params.set("play", trackId);
    router.push(`${pathname}?${params.toString()}`);
  };

  const closeOverlay = () => {
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    params.delete("play");
    const search = params.toString();
    router.replace(pathname + (search ? `?${search}` : ""));
  };

  return (
    <SingleOverlay
      trackId={overlayTrackData.id}
      coverSrc={overlayTrackData.thumbnail}
      artworkPending={overlayTrackData.artworkPending}
      prevCoverSrc={prevTrackData?.thumbnail}
      nextCoverSrc={nextTrackData?.thumbnail}
      prevArtworkPending={prevTrackData?.artworkPending}
      nextArtworkPending={nextTrackData?.artworkPending}
      onPrev={hasPrevNext && prevTrackData ? () => openOverlayTrack(prevTrackData.id) : undefined}
      onNext={hasPrevNext && nextTrackData ? () => openOverlayTrack(nextTrackData.id) : undefined}
      onClose={closeOverlay}
    />
  );
}

type SiteShellProps = {
  children: React.ReactNode;
  mainClassName?: string;
  showFooter?: boolean;
  bare?: boolean;
  clearPlayer?: boolean;
};

function SiteShell({ children, mainClassName, showFooter, bare, clearPlayer }: SiteShellProps) {
  const base = mainClassName ?? "flex-auto min-w-0 flex flex-col";

  if (bare) {
    return (
      <>
        <Navbar />
        <SiteRail />
        <Suspense>{children}</Suspense>
        <GlobalAudioPlayer />
        <SiteTools />
      </>
    );
  }
  return (
    <>
      <Navbar />
      <SiteRail />
      <main className={base} style={clearPlayer ? { paddingBottom: "var(--player-h, 0px)" } : undefined}>
        <Suspense>{children}</Suspense>
      </main>
      {showFooter && <Footer />}
      <GlobalAudioPlayer />
      <SiteTools />
    </>
  );
}

function ClientLayoutInner({ children }: { children: React.ReactNode }) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const isOgMode = searchParams?.get("og") === "true";
  const isAdminPage = pathname?.startsWith("/admin");
  const isHomePage = pathname === "/" || pathname === "/2026";

  if (isOgMode || isAdminPage) {
    return (
      <main className="flex-auto min-w-0 flex flex-col">
        <Suspense>{children}</Suspense>
      </main>
    );
  }

  if (isHomePage || pathname === "/moments" || pathname === "/ftgu") {
    return (
      <>
        <div className="h-[100dvh] overflow-hidden">
          <Suspense>{children}</Suspense>
        </div>
        <SiteTools />
      </>
    );
  }

  if (pathname === "/book" || pathname?.startsWith("/book/")) {
    return (
      <>
        <main className="flex-auto min-w-0 flex flex-col">
          <Suspense>{children}</Suspense>
        </main>
        <GlobalAudioPlayer />
        <SiteTools />
      </>
    );
  }

  if (isSignPath(pathname)) {
    return <SiteShell bare>{children}</SiteShell>;
  }

  if (pathname === "/support") {
    return <SiteShell bare>{children}</SiteShell>;
  }

  if (pathname === "/listen") {
    return <SiteShell clearPlayer mainClassName="flex-auto min-w-0 flex flex-col bg-neutral-900">{children}</SiteShell>;
  }

  if (pathname === "/live") {
    return <SiteShell>{children}</SiteShell>;
  }

  return <SiteShell showFooter>{children}</SiteShell>;
}

export function ClientLayout({ children }: { children: React.ReactNode }) {
  return (
    <PostHogProvider>
      <DevToolsProvider>
        <AudioProvider>
          <VideoProvider>
            <ToastProvider>
              <Suspense>
                <OverlayManager />
                <ClientLayoutInner>{children}</ClientLayoutInner>
              </Suspense>
            </ToastProvider>
          </VideoProvider>
        </AudioProvider>
      </DevToolsProvider>
    </PostHogProvider>
  );
}
