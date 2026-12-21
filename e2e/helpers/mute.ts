import type { BrowserContext } from "@playwright/test";

export const MUTE_ARGS = ["--mute-audio"];

const muteScript = () => {
  const silent = new WeakMap<BaseAudioContext, GainNode>();
  const connect = AudioNode.prototype.connect as (...a: unknown[]) => unknown;
  AudioNode.prototype.connect = function (
    this: AudioNode,
    target: unknown,
    ...rest: unknown[]
  ) {
    if (target instanceof AudioDestinationNode) {
      const ctx = target.context;
      let zero = silent.get(ctx);
      if (!zero) {
        zero = ctx.createGain();
        zero.gain.value = 0;
        connect.call(zero, target);
        silent.set(ctx, zero);
      }
      connect.call(this, zero, ...rest);
      return target;
    }
    return connect.call(this, target, ...rest);
  } as typeof AudioNode.prototype.connect;

  for (const [prop, value] of [
    ["volume", 0],
    ["muted", true],
  ] as const) {
    Object.defineProperty(HTMLMediaElement.prototype, prop, {
      configurable: true,
      get: () => value,
      set: () => {},
    });
  }
};

export const muteBrowserAudio = (context: BrowserContext) =>
  context.addInitScript(muteScript);
