import { useEvent } from "expo";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { Pressable, StyleSheet, View } from "react-native";

import { SETTING_MEDIA, type SettingMedia } from "@/consts/settingMedia";
import { useColors } from "@/hooks/useColors";
import { createStyles } from "@/ui/styles";

/**
 * The picture or video under a settings row (see SETTING_MEDIA). `on` picks the
 * photo for a toggle's state; rows without a state (nav rows) pass nothing and
 * get the "on" picture. Renders nothing when the id has no entry.
 */
export function SettingMediaView({ id, on, bare }: { id: string; on?: boolean; bare?: boolean }) {
  const media = SETTING_MEDIA[id];
  if (!media) return null;
  return media.kind === "photo" ? <Photo media={media} on={on ?? true} bare={bare} /> : <Clip media={media} bare={bare} />;
}

function Frame({ aspect, bare, children }: { aspect?: number; bare?: boolean; children: React.ReactNode }) {
  const colors = useColors();
  return (
    <View style={[styles.frame, bare && styles.bare, { aspectRatio: aspect ?? (bare ? 9 / 16 : 16 / 9), backgroundColor: colors.borderStrong }]}>
      {children}
    </View>
  );
}

function Photo({ media, on, bare }: { media: Extract<SettingMedia, { kind: "photo" }>; on: boolean; bare?: boolean }) {
  return (
    <Frame aspect={media.aspect} bare={bare}>
      <Image
        source={on ? media.on : (media.off ?? media.on)}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        transition={150}
      />
    </Frame>
  );
}

function Clip({ media, bare }: { media: Extract<SettingMedia, { kind: "video" }>; bare?: boolean }) {
  const player = useVideoPlayer(media.source, (p) => {
    p.loop = false;
    p.muted = true;
    p.play();
  });
  const { isPlaying } = useEvent(player, "playingChange", { isPlaying: player.playing });
  return (
    <Frame aspect={media.aspect} bare={bare}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => !isPlaying && player.replay()}>
        <VideoView player={player} nativeControls={false} contentFit="cover" style={StyleSheet.absoluteFill} />
      </Pressable>
    </Frame>
  );
}

const styles = createStyles({
  // Tour clips are portrait phone recordings: narrower than the page, centred.
  bare: { marginHorizontal: 0, width: '62%', alignSelf: 'center' },
  frame: {
    marginHorizontal: 20,
    marginBottom: 14,
    borderRadius: 14,
    overflow: "hidden",
  },
});
