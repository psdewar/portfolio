import type { SocialKind } from "../../lib/social-destinations";

export const INSTAGRAM_STEPS: Record<SocialKind, { auto: string; manual: string }> = {
  public: {
    auto: "Starts by itself. Everyone can see it.",
    manual: "Use your persistent key. Within 30 minutes of streaming, on Instagram, choose Public, type the title, then press Go live.",
  },
  practice: {
    auto: "Starts by itself. Only you can see it.",
    manual: "Use the same persistent key. Within 30 minutes of streaming, on Instagram, choose Practice, then press Go live.",
  },
};

export const FACEBOOK_STEPS: Record<SocialKind, { auto: string; manual: string }> = {
  public: {
    auto: "Made automatically as Public.",
    manual: "Check the audience is Public before Go Live.",
  },
  practice: {
    auto: "Made automatically as Only me.",
    manual: "Set the audience to Only me in Live Producer.",
  },
};

export const TWITCH_STEPS: Record<SocialKind, string> = {
  public: "Goes live on Twitch as soon as you stream.",
  practice: "Twitch checks the video without airing it.",
};
