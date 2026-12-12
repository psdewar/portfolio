"use client";
import { useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import posthog from "posthog-js";
import Link from "next/link";
import type { ComponentProps } from "react";
import { HandHeartIcon, HeadphonesIcon, TShirtIcon, BroadcastIcon, TicketIcon, FileTextIcon, type Icon } from "@phosphor-icons/react";
import { ArrowIcon } from "./ArrowIcon";
import { useSupporterStatus, useSupporterTier } from "./hooks/useSupporterStatus";
import { SUPPORTER_TIERS } from "./data/supporter-tiers";
import { isLivePath, isSignPath } from "./lib/route-checks";
import BrandWordmark from "./components/BrandWordmark";
import { UpcomingShowsContext, useClaimInlineNav } from "./lib/site-nav";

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

export function getViewport(): "mobile" | "desktop" {
  return window.matchMedia("(min-width: 768px)").matches ? "desktop" : "mobile";
}

type NavTap = (destination: string, label: string, area: "bar" | "drawer") => void;

function NavLink({ href, ...props }: ComponentProps<"a"> & { href: string }) {
  return /\.pdf$/i.test(href) ? <a href={href} {...props} /> : <Link href={href} {...props} />;
}

function NavColumn({ href, label, active = false, color, external = false, icon: Icon, onTap }: { href: string; label: string; active?: boolean; color?: string; external?: boolean; icon?: Icon; onTap: NavTap }) {
  return (
    <NavLink
      href={href}
      title={label}
      onClick={() => onTap(href, label, "bar")}
      aria-current={active ? "page" : undefined}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      style={{ "--row": color ?? "#737373" } as React.CSSProperties}
      className={`group relative flex items-center gap-1.5 flex-1 min-w-max whitespace-nowrap pt-2 pb-3 text-base leading-5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--row)] ${
        active
          ? "text-gray-900 dark:text-white"
          : "text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
      }`}
    >
      <span
        aria-hidden
        className={`absolute inset-x-0 top-0 transition-colors ${
          active
            ? "h-0.5 bg-[var(--row)]"
            : "h-px bg-gray-300 dark:bg-line group-hover:bg-gray-900 dark:group-hover:bg-white"
        }`}
      />
      {Icon && <Icon size={18} weight={active ? "fill" : "regular"} aria-hidden className={`shrink-0 ${active ? "text-[var(--row)]" : ""}`} />}
      <span className="min-w-0">{label}</span>
      {external && <span className="shrink-0"><ArrowIcon /></span>}
    </NavLink>
  );
}

const HIRE_LINKS = [
  { href: "/resume", label: "Resume" },
  { href: "/peer-reviews.pdf", label: "Peer Reviews" },
];

const DRAWER_ICON_GUTTER = "pl-[calc(1rem-9px)] sm:pl-[calc(1.5rem-9px)]";
const INLINE_DRAWER_ICON_GUTTER = "pl-[calc(1rem-9px)] sm:pl-[calc(2.5rem-9px)]";

export type NavPlacement = "top" | "bottom" | "inline";

export function Navbar({ placement = "top", hasUpcomingShows }: { placement?: NavPlacement; hasUpcomingShows?: boolean }) {
  const upcomingShows = useContext(UpcomingShowsContext);
  const items = (hasUpcomingShows ?? upcomingShows) ? navItems : navItems.filter((item) => item.href !== "/rsvp");
  const inline = placement === "inline";
  const docked = placement !== "top";
  const gutter = inline ? "" : "px-4 sm:px-6 lg:px-8";
  const drawerGutter = inline ? INLINE_DRAWER_ICON_GUTTER : DRAWER_ICON_GUTTER;
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const isSupporter = useSupporterStatus();
  const tier = useSupporterTier();
  const tierDef = SUPPORTER_TIERS.find((t) => t.name === tier);
  const pathname = usePathname() ?? "/";
  const isHirePage = pathname === "/hire";
  const isShopPage = pathname === "/shop" || pathname.startsWith("/shop/");
  const isLivePage = isLivePath(pathname);

  const trackNavTap: NavTap = (destination, label, area) => {
    posthog.capture("nav_link_tap", { destination, label, placement, area, route: pathname, viewport: getViewport() });
  };

  const toggleMenu = () => {
    const open = !menuOpen;
    setMenuOpen(open);
    posthog.capture("nav_menu_toggle", { open, placement, route: pathname });
  };

  useEffect(() => {
    if (docked || (!isShopPage && !isLivePage)) {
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
  }, [docked, isShopPage, isLivePage]);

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
    if (!header || docked) {
      document.documentElement.style.setProperty("--header-h", "0px");
      document.documentElement.style.setProperty("--header-offset", "0px");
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
  }, [docked, hidden, menuOpen, pathname]);

  return (
    <header
      ref={headerRef}
      data-nav-placement={placement}
      data-scheme={placement === "bottom" && isSignPath(pathname) ? "light" : undefined}
      style={placement === "bottom" ? { paddingBottom: "var(--player-h, 0px)" } : undefined}
      className={`${inline ? "relative flex flex-col bg-transparent" : `${placement === "bottom" ? "relative mt-auto flex flex-col border-t md:border-t-0 md:py-4" : `sticky border-b md:border-b-0 md:pt-4 ${hidden && !menuOpen ? "-top-[65px] md:-top-12" : "top-0"}`} bg-white dark:bg-surface md:bg-[var(--nav-bg,#fff)] md:dark:bg-page border-gray-200/50 dark:border-line/50`} w-full z-40 transition-[top] duration-300 `}
    >
      <div className={`md:hidden w-full max-w-7xl mx-auto ${gutter}`}>
        <div className="relative flex items-center justify-between h-16">
          <div className="flex items-center gap-4">
            <div className="flex items-center min-w-0">
              <Link
                href="/"
                onClick={() => trackNavTap("/", "Home", "bar")}
                className="group min-h-11 font-bebas text-3xl tracking-tight leading-none whitespace-nowrap text-gray-900 dark:text-white flex items-center -mb-1"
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
          </div>

          <div className="flex items-center gap-3">
            {isHirePage && (
              <div className={`flex items-center gap-1.5 [@media(max-width:336px)]:hidden`}>
                <Link
                  href="/resume"
                  onClick={() => trackNavTap("/resume", "Resume", "bar")}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-lyrist text-white text-xs font-medium rounded-full hover:bg-lyrist/90 transition-colors whitespace-nowrap"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Resume
                  <ArrowIcon />
                </Link>
                <NavLink
                  href="/peer-reviews.pdf"
                  onClick={() => trackNavTap("/peer-reviews.pdf", "Peers", "bar")}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-gray-200 dark:bg-line text-gray-900 dark:text-white text-xs font-medium rounded-full hover:bg-gray-300 dark:hover:bg-line transition-colors whitespace-nowrap"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Peers
                  <ArrowIcon />
                </NavLink>
              </div>
            )}
            <button
              ref={menuButtonRef}
              type="button"
              onClick={toggleMenu}
              aria-expanded={menuOpen}
              aria-label="Toggle menu"
              className="md:hidden p-2.5 rounded-lg transition-colors text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-raised"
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
          </div>
        </div>
      </div>

      <nav
        aria-label="Primary"
        className={`hidden md:flex w-full max-w-7xl mx-auto gap-4 lg:gap-8 ${inline ? "" : "px-6 lg:px-8"}`}
      >
        <div className="flex-1 min-w-max flex items-start relative">
          <Link
            href="/"
            onClick={() => trackNavTap("/", "Home", "bar")}
            className="group shrink-0 font-bebas text-3xl tracking-normal leading-[23px] h-[23px] translate-y-0.5 whitespace-nowrap text-gray-900 dark:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-900 dark:focus-visible:outline-white"
          >
            <BrandWordmark />
          </Link>
          {isSupporter && (
            <Link
              href="/listen"
              className="shrink-0 ml-2 text-[10px] font-semibold tracking-wide rounded-full px-2 py-0.5 border"
              style={{
                color: tierDef?.color ?? "#d4a553",
                backgroundColor: `${tierDef?.color ?? "#d4a553"}26`,
                borderColor: `${tierDef?.color ?? "#d4a553"}66`,
              }}
            >
              {tierDef?.name ?? "Supporter"}
            </Link>
          )}
        </div>
        {items.map((item) => {
          const active = isActive(item.href);
          return (
            <NavColumn
              key={item.href}
              href={item.href}
              label={item.label}
              active={active}
              color={NAV_COLOR[item.href]}
              icon={NAV_ICON[item.href]}
              onTap={trackNavTap}
            />
          );
        })}
        {isHirePage &&
          HIRE_LINKS.map((link) => (
            <NavColumn key={link.href} href={link.href} label={link.label} external onTap={trackNavTap} />
          ))}
      </nav>

      <div
        className={`md:hidden transition-[max-height] duration-200 ${
          docked
            ? `absolute bottom-full ${inline ? "-inset-x-4 sm:-inset-x-10" : "inset-x-0"} ${menuOpen ? "max-h-[70dvh] overflow-y-auto border-t border-gray-200/50 dark:border-line" : "max-h-0 overflow-hidden"}`
            : `overflow-hidden ${menuOpen ? "max-h-screen" : "max-h-0"}`
        }`}
      >
        <div className={inline ? "bg-[var(--surface)]" : docked ? "bg-white dark:bg-surface" : "backdrop-blur-md bg-white/95 dark:bg-surface/95"}>
          <nav className="flex flex-col">
            {items.map((item) => {
              const active = isActive(item.href);
              const Icon = NAV_ICON[item.href] ?? BroadcastIcon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => {
                    trackNavTap(item.href, item.label, "drawer");
                    setMenuOpen(false);
                  }}
                  aria-current={active ? "page" : undefined}
                  style={{ "--row": NAV_COLOR[item.href] ?? "#737373" } as React.CSSProperties}
                  className={`group flex h-14 items-center gap-2 pr-4 sm:pr-6 ${drawerGutter} text-[17px] font-medium leading-none transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--row)] ${
                    active
                      ? "bg-gray-100 dark:bg-raised text-[var(--row)]"
                      : "text-gray-600 dark:text-gray-400 hover:text-[var(--row)] hover:bg-gray-100 dark:hover:bg-raised/60 active:bg-gray-100 dark:active:bg-raised/60"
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
                  onClick={() => {
                    trackNavTap(link.href, link.label, "drawer");
                    setMenuOpen(false);
                  }}
                  style={{ "--row": "#737373" } as React.CSSProperties}
                  className={`group hidden [@media(max-width:336px)]:flex h-14 items-center gap-2 pr-4 sm:pr-6 ${drawerGutter} text-[17px] font-medium leading-none transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--row)] text-gray-600 dark:text-gray-400 hover:text-[var(--row)] hover:bg-gray-100 dark:hover:bg-raised/60 active:bg-gray-100 dark:active:bg-raised/60`}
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
    </header>
  );
}

export function InlineNavbar() {
  useClaimInlineNav();
  return <Navbar placement="inline" />;
}
