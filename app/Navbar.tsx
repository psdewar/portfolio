"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { HandHeartIcon, HeadphonesIcon, TShirtIcon, BroadcastIcon, TicketIcon, FileTextIcon, type Icon } from "@phosphor-icons/react";
import { ArrowIcon } from "./ArrowIcon";
import { useSupporterStatus, useSupporterTier } from "./hooks/useSupporterStatus";
import { SUPPORTER_TIERS } from "./data/supporter-tiers";
import { LIVE_DESKTOP_HIDDEN } from "./live/live-breakpoint";
import { hidesDesktopHeader, isFundPath, isLivePath, navColumnClass, navSurfaceClass } from "./lib/route-checks";
import BrandWordmark from "./components/BrandWordmark";

export const navItems = [
  { href: "/support", label: "Support" },
  { href: "/listen", label: "Listen" },
  { href: "/shop", label: "Shop" },
  { href: "/live", label: "Live" },
  { href: "/rsvp", label: "From The Ground Up" },
];

export const NAV_ICON: Record<string, Icon> = {
  "/support": HandHeartIcon,
  "/listen": HeadphonesIcon,
  "/shop": TShirtIcon,
  "/live": BroadcastIcon,
  "/rsvp": TicketIcon,
};

export const NAV_COLOR: Record<string, string> = {
  "/support": "#d4a553",
  "/listen": "#34d399",
  "/shop": "#a78bfa",
  "/live": "#ff3b5c",
  "/rsvp": "#38bdf8",
};

const HIRE_LINKS = [
  { href: "/resume", label: "Resume" },
  { href: "/peer-reviews.pdf", label: "Peer Reviews" },
];

const DRAWER_ICON_GUTTER = "pl-[calc(1rem-9px)] sm:pl-[calc(1.5rem-9px)]";

export function Navbar() {
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const isSupporter = useSupporterStatus();
  const tier = useSupporterTier();
  const tierDef = SUPPORTER_TIERS.find((t) => t.name === tier);
  const pathname = usePathname() ?? "/";
  const isHirePage = pathname === "/hire";
  const isFundPage = isFundPath(pathname);
  const isShopPage = pathname === "/shop" || pathname.startsWith("/shop/");
  const isLivePage = isLivePath(pathname);
  const onDark = pathname === "/listen";
  const ink = onDark ? "text-white" : "text-gray-900 dark:text-white";
  const quiet = onDark ? "text-neutral-300" : "text-gray-600 dark:text-gray-400";
  const rowIdle = onDark
    ? "text-neutral-300 hover:text-[var(--row)] hover:bg-white/10 active:bg-white/10"
    : "text-gray-600 dark:text-gray-400 hover:text-[var(--row)] hover:bg-gray-100 dark:hover:bg-gray-800/60 active:bg-gray-100 dark:active:bg-gray-800/60";
  const rowActive = `${onDark ? "bg-white/10" : "bg-gray-100 dark:bg-gray-800"} text-[var(--row)]`;
  const wash = onDark ? "hover:bg-white/10" : "hover:bg-gray-100 dark:hover:bg-gray-800";

  useEffect(() => {
    if (!isShopPage && !isLivePage) {
      setHidden(false);
      return;
    }
    const clampY = (raw: number) => {
      const max = Math.max(document.documentElement.scrollHeight - window.innerHeight, 0);
      return Math.min(Math.max(raw, 0), max);
    };
    let lastY = clampY(window.scrollY);
    let lastHeight = document.documentElement.scrollHeight;
    let accumDown = 0;
    let accumUp = 0;
    let lastHidden = hidden;
    const onScroll = () => {
      const height = document.documentElement.scrollHeight;
      if (height !== lastHeight) {
        lastHeight = height;
        lastY = clampY(window.scrollY);
        return;
      }
      const y = clampY(window.scrollY);
      const delta = y - lastY;
      lastY = y;
      if (delta === 0) return;
      if (delta > 0) {
        accumDown += delta;
        accumUp = 0;
      } else {
        accumUp += -delta;
        accumDown = 0;
      }
      let next = lastHidden;
      if (y <= 64 || accumUp > 32) {
        next = false;
      } else if (accumDown > 12) {
        next = true;
      }
      if (next !== lastHidden) {
        lastHidden = next;
        setHidden(next);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [isShopPage, isLivePage]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    const onPointer = (e: PointerEvent) => {
      if (!headerRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [menuOpen]);

  useEffect(() => setMenuOpen(false), [pathname]);

  const isActive = (href: string) => {
    const path = href.split("#")[0];
    if (path === "/") return pathname === "/";
    return pathname === path || pathname.startsWith(path + "/");
  };

  useEffect(() => {
    const header = headerRef.current;
    if (!header) {
      document.documentElement.style.removeProperty("--header-h");
      document.documentElement.style.removeProperty("--header-offset");
      return;
    }
    const shown = !hidden || menuOpen;
    const setHeaderHeight = () => {
      const height = header.offsetHeight || 0;
      document.documentElement.style.setProperty("--header-h", `${height}px`);
      document.documentElement.style.setProperty("--header-offset", shown ? `${height}px` : "0px");
    };
    setHeaderHeight();
    const observer = new ResizeObserver(setHeaderHeight);
    observer.observe(header);
    return () => observer.disconnect();
  }, [isFundPage, hidden, menuOpen, pathname]);

  if (isFundPage) return null;

  return (
    <header
      ref={headerRef}
      className={`${isFundPage ? "" : `sticky ${hidden && !menuOpen ? "-top-14" : "top-0"}`} w-full z-40 ${navSurfaceClass(pathname)} transition-[top] duration-300 [container-type:inline-size] ${
        hidesDesktopHeader(pathname) ? LIVE_DESKTOP_HIDDEN : ""
      }`}
    >
      <div className={`mx-auto ${onDark ? "px-4 sm:px-6" : navColumnClass(pathname)}`}>
        <div className="relative flex items-center justify-between h-14">
          <div className="flex items-center gap-4">
            <div className="flex items-center min-w-0">
              <Link
                href="/"
                className={`group min-h-11 font-bebas text-2xl sm:text-3xl tracking-tight leading-none whitespace-nowrap ${ink} flex items-center -mb-1`}
              >
                <BrandWordmark />
              </Link>
              {isSupporter && tierDef && (
                <Link
                  href="/listen"
                  className="shrink-0 ml-2 inline-flex items-center gap-1 text-[10px] font-semibold tracking-wide rounded-full px-2 py-0.5 border"
                  style={{
                    color: tierDef.color,
                    backgroundColor: `${tierDef.color}26`,
                    borderColor: `${tierDef.color}66`,
                  }}
                >
                  <tierDef.icon size={12} weight="bold" />
                  {tierDef.name}
                </Link>
              )}
              {isSupporter && !tierDef && (
                <Link
                  href="/listen"
                  className="shrink-0 ml-2 text-[10px] font-semibold tracking-wide rounded-full px-2 py-0.5 text-[#d4a553] bg-[#d4a553]/15 border border-[#d4a553]/40"
                >
                  Supporter
                </Link>
              )}
            </div>
            {isHirePage && (
              <div className="hidden lg:flex items-center gap-2">
                <Link
                  href="/resume"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-lyrist text-white text-sm font-medium rounded-full hover:bg-lyrist/90 transition-colors whitespace-nowrap"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Resume <ArrowIcon />
                </Link>
                <Link
                  href="/peer-reviews.pdf"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gray-200 dark:bg-gray-700 text-gray-900 dark:text-white text-sm font-medium rounded-full hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors whitespace-nowrap"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Peer Reviews <ArrowIcon />
                </Link>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            {isHirePage && (
              <div className={`md:hidden flex items-center gap-1.5 [@container(max-width:19.9rem)]:hidden`}>
                <Link
                  href="/resume"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-lyrist text-white text-xs font-medium rounded-full hover:bg-lyrist/90 transition-colors whitespace-nowrap"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Resume
                  <ArrowIcon />
                </Link>
                <Link
                  href="/peer-reviews.pdf"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-gray-200 dark:bg-gray-700 text-gray-900 dark:text-white text-xs font-medium rounded-full hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors whitespace-nowrap"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Peers
                  <ArrowIcon />
                </Link>
              </div>
            )}
            <div className="md:relative -mr-2.5">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMenuOpen((s) => !s)}
              aria-expanded={menuOpen}
              aria-controls="site-menu"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              className={`p-2.5 rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current ${quiet} ${wash}`}
            >
              <div className="w-6 h-6 flex flex-col justify-center items-center gap-1.5">
                <span
                  className={`block h-0.5 w-5 bg-current transform transition-all duration-300 ease-in-out origin-center ${
                    menuOpen ? "rotate-45 translate-y-2" : ""
                  }`}
                />
                <span
                  className={`block h-0.5 w-5 bg-current transition-all duration-300 ease-in-out ${
                    menuOpen ? "opacity-0" : "opacity-100"
                  }`}
                />
                <span
                  className={`block h-0.5 w-5 bg-current transform transition-all duration-300 ease-in-out origin-center ${
                    menuOpen ? "-rotate-45 -translate-y-2" : ""
                  }`}
                />
              </div>
            </button>
          <div
            id="site-menu"
            className={`fixed inset-x-0 top-full md:absolute md:inset-x-auto md:right-2.5 md:top-[calc(100%+4px)] md:w-72 md:overflow-hidden md:rounded-xl transition-opacity duration-150 ${
              menuOpen ? "visible opacity-100" : "invisible opacity-0"
            }`}
          >
            <div className={`shadow-lg md:ring-1 ${onDark ? "bg-neutral-900 md:ring-white/10" : "bg-white dark:bg-gray-900 md:ring-gray-200 dark:md:ring-gray-800"}`}>
              <nav className="flex flex-col">
                {navItems.map((item) => {
                  const active = isActive(item.href);
                  const Icon = NAV_ICON[item.href] ?? BroadcastIcon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMenuOpen(false)}
                      aria-current={active ? "page" : undefined}
                      style={{ "--row": NAV_COLOR[item.href] ?? "#737373" } as React.CSSProperties}
                      className={`group flex h-14 items-center gap-2 pr-4 sm:pr-6 ${DRAWER_ICON_GUTTER} text-[17px] font-medium leading-none transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--row)] ${
                        active ? rowActive : rowIdle
                      }`}
                    >
                      <span className="grid h-10 w-10 shrink-0 place-items-center">
                        <Icon size={22} weight={active ? "fill" : "regular"} />
                      </span>
                      <span className="min-w-0 truncate">{item.label}</span>
                    </Link>
                  );
                })}
                {isHirePage &&
                  HIRE_LINKS.map((link) => (
                    <a
                      key={link.href}
                      href={link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setMenuOpen(false)}
                      style={{ "--row": "#737373" } as React.CSSProperties}
                      className={`group hidden [@container(max-width:19.9rem)]:flex h-14 items-center gap-2 pr-4 sm:pr-6 ${DRAWER_ICON_GUTTER} text-[17px] font-medium leading-none transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--row)] ${rowIdle}`}
                    >
                      <span className="grid h-10 w-10 shrink-0 place-items-center">
                        <FileTextIcon size={22} />
                      </span>
                      <span className="min-w-0 truncate">{link.label}</span>
                      <ArrowIcon />
                    </a>
                  ))}
              </nav>
            </div>
          </div>
            </div>
          </div>
        </div>
      </div>

    </header>
  );
}
