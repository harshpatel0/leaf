import type { ImageSource } from "expo-image";
import type { VideoSource } from "expo-video";

export type SettingMedia =
  | {
      kind: "photo";
      /** Shown when the setting is on (or the only picture, if `off` is left out). */
      on: ImageSource;
      /** Shown when the setting is off. Omit to use `on` for both. */
      off?: ImageSource;
      /** width / height. Default 16 / 9. */
      aspect?: number;
    }
  | {
      kind: "video";
      /** Plays once, muted; tap it to play again. */
      source: VideoSource;
      /** width / height. Default 16 / 9. */
      aspect?: number;
    };

/**
 * Photos and videos shown under settings rows to explain what the setting does,
 * keyed by the row's `mediaId`. Empty on purpose: a row without an entry looks as
 * it always did. To attach one, add an entry here and give the Row the same
 * `mediaId`, e.g.
 *
 *   closeAnimation: { kind: "photo", on: require("@/assets/settings/close-on.webp"), off: require("@/assets/settings/close-off.webp") },
 */
export const SETTING_MEDIA: Record<string, SettingMedia> = {};
