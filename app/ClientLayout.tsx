"use client";

import dynamic from "next/dynamic";
import { Suspense, useContext, useEffect, useRef, useState } from "react";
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
import { LISTEN_ORDER } from "./data/listen-order";
import { isSupporterTrack } from "./data/supporter-config";
import { useSupporterStatus } from "./hooks/useSupporterStatus";
import SingleOverlay from "./components/SingleOverlay";
import { isLivePath, isSignPath, isStandalonePath, isVersePath } from "./lib/route-checks";
import type { NavPlacement } from "./Navbar";
import { InlineNavContext, UpcomingShowsContext } from "./lib/site-nav";
import { useOgMode } from "./lib/useOgMode";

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

const PLACEHOLDER_CLASS: Record<"top" | "bottom", string> = {
  top: "md:h-14",
  bottom: "mt-auto md:h-[72px]",
};

function NavbarPlaceholder({ placement }: { placement: "top" | "bottom" }) {
  return (
    <div
      aria-hidden
      className={`w-full h-[65px] shrink-0 ${PLACEHOLDER_CLASS[placement]}`}
    />
  );
}

const NavbarTop = dynamic(
  withChunkRecovery(() => import("./Navbar").then((mod) => mod.Navbar)),
  { ssr: false, loading: () => <NavbarPlaceholder placement="top" /> },
);
const NavbarBottom = dynamic(
  withChunkRecovery(() => import("./Navbar").then((mod) => mod.Navbar)),
  { ssr: false, loading: () => <NavbarPlaceholder placement="bottom" /> },
);

function SiteNav({ placement }: { placement: NavPlacement | "none" }) {
  const hasUpcomingShows = useContext(UpcomingShowsContext);
  const { active: inlineNav } = useContext(InlineNavContext);
  if (placement === "none" || (placement === "bottom" && inlineNav)) return null;
  return placement === "bottom" ? <NavbarBottom placement="bottom" hasUpcomingShows={hasUpcomingShows} /> : <NavbarTop placement="top" hasUpcomingShows={hasUpcomingShows} />;
}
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
  const overlayTrackData = overlayTrackId ? (TRACK_DATA.find((t) => t.id === overlayTrackId) ?? null) : null;
  const orderIndex = overlayTrackId ? LISTEN_ORDER.indexOf(overlayTrackId) : -1;
  const hasPrevNext = LISTEN_ORDER.length > 1 && orderIndex >= 0;
  const prevTrackData = hasPrevNext
    ? (TRACK_DATA.find((t) => t.id === LISTEN_ORDER[(orderIndex - 1 + LISTEN_ORDER.length) % LISTEN_ORDER.length]) ?? null)
    : null;
  const nextTrackData = hasPrevNext
    ? (TRACK_DATA.find((t) => t.id === LISTEN_ORDER[(orderIndex + 1) % LISTEN_ORDER.length]) ?? null)
    : null;

  const isOgMode = searchParams?.get("og") === "true";
  const isAdminPage = pathname.startsWith("/admin") || isVersePath(pathname);

  useEffect(() => {
    const playable = LISTEN_ORDER.flatMap((id) => TRACK_DATA.find((t) => t.id === id) ?? [])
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
  placement?: NavPlacement | "none";
};

function SiteShell({ children, mainClassName, showFooter, bare, clearPlayer, placement = "top" }: SiteShellProps) {
  const base = mainClassName ?? "flex-auto min-w-0 flex flex-col";
  const nav = <SiteNav placement={placement} />;
  const atTop = placement === "top";

  if (bare) {
    return (
      <>
        {atTop && nav}
        <Suspense>{children}</Suspense>
        {!atTop && nav}
        <GlobalAudioPlayer />
        <SiteTools />
      </>
    );
  }
  return (
    <>
      {atTop && nav}
      <main className={base} style={clearPlayer ? { paddingBottom: "var(--player-h, 0px)" } : undefined}>
        <Suspense>{children}</Suspense>
      </main>
      {!atTop && nav}
      {showFooter && <Footer />}
      <GlobalAudioPlayer />
      <SiteTools />
    </>
  );
}

function ClientLayoutInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isOgMode = useOgMode();
  const isAdminPage = pathname?.startsWith("/admin") || isVersePath(pathname ?? "");
  // Vercel re-renders the cached homepage with the pathname "/index".
  const isHomePage = pathname === "/" || pathname === "/index" || pathname === "/2026";

  if (isOgMode || isAdminPage) {
    return (
      <main className="flex-auto min-w-0 flex flex-col">
        <Suspense>{children}</Suspense>
      </main>
    );
  }

  if (isHomePage) {
    return (
      <>
        <div className="h-[100dvh] overflow-hidden">
          <Suspense>{children}</Suspense>
        </div>
        <SiteTools />
      </>
    );
  }

  if (pathname === "/moments" || pathname === "/ftgu") {
    return (
      <>
        <div className="h-[100dvh] overflow-hidden">
          <Suspense>{children}</Suspense>
        </div>
        <SiteNav placement="bottom" />
        <SiteTools />
      </>
    );
  }

  const isStandalone = isStandalonePath(pathname ?? "/") || TRACK_DATA.some((t) => `/${t.id}` === pathname);

  if (pathname === "/book" || pathname?.startsWith("/book/")) {
    return (
      <>
        <main className="flex-auto min-w-0 flex flex-col">
          <Suspense>{children}</Suspense>
        </main>
        <SiteNav placement="bottom" />
        <GlobalAudioPlayer />
        <SiteTools />
      </>
    );
  }

  if (isSignPath(pathname)) {
    return <SiteShell bare placement="bottom">{children}</SiteShell>;
  }

  if (pathname === "/support") {
    return <SiteShell bare>{children}</SiteShell>;
  }

  if (pathname === "/listen") {
    return <SiteShell clearPlayer mainClassName="flex-auto min-w-0 flex flex-col bg-neutral-900 [--sc-dark:#1a1a1d]">{children}</SiteShell>;
  }

  if (isLivePath(pathname ?? "")) {
    return <SiteShell>{children}</SiteShell>;
  }

  return <SiteShell showFooter placement={pathname?.startsWith("/checkin") ? "none" : isStandalone ? "bottom" : "top"}>{children}</SiteShell>;
}

export function ClientLayout({ children, hasUpcomingShows }: { children: React.ReactNode; hasUpcomingShows: boolean }) {
  const [inlineNav, setInlineNav] = useState(false);
  return (
    <UpcomingShowsContext.Provider value={hasUpcomingShows}>
    <InlineNavContext.Provider value={{ active: inlineNav, claim: setInlineNav }}>
    <PostHogProvider>
      <DevToolsProvider>
        <AudioProvider>
          <VideoProvider>
            <ToastProvider>
              <Suspense>
                <OverlayManager />
              </Suspense>
              <Suspense>
                <ClientLayoutInner>{children}</ClientLayoutInner>
              </Suspense>
            </ToastProvider>
          </VideoProvider>
        </AudioProvider>
      </DevToolsProvider>
    </PostHogProvider>
    </InlineNavContext.Provider>
    </UpcomingShowsContext.Provider>
  );
}
