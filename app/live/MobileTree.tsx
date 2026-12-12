"use client";

import type { CSSProperties, RefObject } from "react";
import { AdlibChat } from "../components/AdlibChat";
import { AdlibChatOverlay } from "../components/AdlibChatOverlay";
import { AdlibReactionButtons } from "../components/AdlibReactions";
import type { UseAdlibSocketResult } from "../hooks/useAdlibSocket";
import { LiveClips, type EnergyClipHandlers } from "./LiveClips";
import { SupportPill } from "../components/SupportPill";
import { LiveSupportAsk, type LiveSupportAskCore } from "./LiveSupportAsk";
import { OfflinePills, Stage, type StageProps } from "./Stage";
import {
  CLIP_WRAPPER_MIN_PX,
  MOBILE_BAND_H_CSS,
  MOBILE_BAND_PAD_PX,
  MOBILE_PILL_H_CSS,
  MOBILE_STAGE_H_CSS,
  MOBILE_STAGE_NAT_CSS,
} from "./useLiveLayout";
import { LIVE_DESKTOP_HIDDEN } from "./live-breakpoint";

export function MobileTree({
  mobileColRef,
  mobileStageSlotRef,
  isLive,
  isOgMode,
  isDesktop,
  mobileOfflineScroll,
  mobileLandscape,
  mobilePanelChat,
  stageAspect,
  supportAsk,
  energyClip,
  adlib,
  stageProps,
}: {
  mobileColRef: RefObject<HTMLDivElement>;
  mobileStageSlotRef: RefObject<HTMLDivElement>;
  isLive: boolean;
  isOgMode: boolean;
  isDesktop: boolean | null;
  mobileOfflineScroll: boolean;
  mobileLandscape: boolean;
  mobilePanelChat: boolean;
  stageAspect: number;
  supportAsk: LiveSupportAskCore;
  energyClip: EnergyClipHandlers;
  adlib: UseAdlibSocketResult;
  stageProps: Omit<StageProps, "isDesktopStage">;
}) {
  const { onOpenSupport } = supportAsk;
  const overlayChat = !mobilePanelChat && (mobileLandscape || stageAspect < 1);
  const mobileAdlibChat = (
    <AdlibChat
      socket={adlib}
      reactionsBar={
        <AdlibReactionButtons
          onReact={adlib.react}
          variant="panel"
          action={<SupportPill onClick={onOpenSupport} />}
        />
      }
    />
  );
  const showChatOverlay = isDesktop === false && !isOgMode && isLive && overlayChat;
  const chatPane =
    isDesktop === false && !isOgMode && isLive && !overlayChat && (
      <div className="min-h-0 flex-1">{mobileAdlibChat}</div>
    );
  const offlineStage = !isLive && !isOgMode;
  const showPillBand = offlineStage && !stageProps.isSupporter;
  const offlineVars = offlineStage
    ? ({
        "--stage-nat": MOBILE_STAGE_NAT_CSS,
        "--pill-h": MOBILE_PILL_H_CSS,
        "--band-h": showPillBand ? MOBILE_BAND_H_CSS : "0px",
        "--stage-h": MOBILE_STAGE_H_CSS,
      } as CSSProperties)
    : undefined;
  const offlineMobileContent = !isLive && !isOgMode && (
    <div data-live-schedule>
      <LiveSupportAsk {...supportAsk} variant="sheet">
        <div className="overflow-hidden py-3" style={{ height: CLIP_WRAPPER_MIN_PX }}>
          <LiveClips
            active={isDesktop === false}
            {...energyClip}
            fitHeight
            inset={12}
            className="h-full w-full"
          />
        </div>
      </LiveSupportAsk>
    </div>
  );

  return (
    <div
      ref={mobileColRef}
      className={`${LIVE_DESKTOP_HIDDEN} [--vh100:100vh] supports-[height:100svh]:[--vh100:100svh] [--band-h-full:calc(2_*_var(--pill-h)_+_44px)] min-[530px]:[--band-h-full:calc(var(--pill-h)_+_32px)] ${
        mobileOfflineScroll ? "relative w-full" : "absolute inset-0"
      } flex flex-col z-[2] ${isLive ? "bg-black" : "bg-neutral-50 dark:bg-page"}`}
      style={offlineVars}
    >
      <div
        ref={mobileStageSlotRef}
        data-live-stage
        className={`relative w-full shrink-0 overflow-hidden ${
          !isLive ? "bg-[linear-gradient(#fafafa,#fafafa)] dark:bg-[linear-gradient(#0F1E33,#0F1E33)]" : "bg-black"
        }`}
        style={
          !isLive
            ? { height: "var(--stage-h)" }
            : {
                height:
                  overlayChat && !mobileLandscape
                    ? `calc(100dvh - var(--live-hh))`
                    : `min(${100 / stageAspect}vw, calc(100dvh - var(--live-hh)))`,
              }
        }
      >
        <Stage {...stageProps} isDesktopStage={false} />
        {showChatOverlay && <AdlibChatOverlay socket={adlib} onOpenSupport={onOpenSupport} />}
      </div>
      {showPillBand && (
        <div className="shrink-0 [container-type:inline-size]">
          <div className="px-4" style={{ paddingBlock: MOBILE_BAND_PAD_PX }}>
            <OfflinePills
              isSupporter={false}
              onOpenSupport={onOpenSupport}
              onNotify={() => stageProps.setNotifyPurpose("notify")}
              posthog={stageProps.posthog}
            />
          </div>
        </div>
      )}
      {offlineMobileContent ? (
        mobileOfflineScroll ? (
          offlineMobileContent
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{offlineMobileContent}</div>
        )
      ) : (
        chatPane
      )}
    </div>
  );
}
