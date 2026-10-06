import { useEvent } from "expo";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { Pressable, StyleSheet, View } from "react-native";

import { SETTING_MEDIA, type SettingMedia } from "@/consts/settingMedia";
import { useColors } from "@/hooks/useColors";

/**
 * The picture or video under a settings row (see SETTING_MEDIA). `on` picks the
 * photo for a toggle's state; rows without a state (nav rows) pass nothing and
 * get the "on" picture. Renders nothing when the id has no entry.
 */
export function SettingMediaView({ id, on }: { id: string; on?: boolean }) {
  const media = SETTING_MEDIA[id];
  if (!media) return null;
  return media.kind === "photo" ? <Photo media={media} on={on ?? true} /> : <Clip media={media} />;
}

function Frame({ aspect, children }: { aspect?: number; children: React.ReactNode }) {
  const colors = useColors();
  return (
    <View style={[styles.frame, { aspectRatio: aspect ?? 16 / 9, backgroundColor: colors.borderStrong }]}>
      {children}
    </View>
  );
}

function Photo({ media, on }: { media: Extract<SettingMedia, { kind: "photo" }>; on: boolean }) {
  return (
    <Frame aspect={media.aspect}>
      <Image
        source={on ? media.on : (media.off ?? media.on)}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        transition={150}
      />
    </Frame>
  );
}

function Clip({ media }: { media: Extract<SettingMedia, { kind: "video" }> }) {
  const player = useVideoPlayer(media.source, (p) => {
    p.loop = false;
    p.muted = true;
    p.play();
  });
  const { isPlaying } = useEvent(player, "playingChange", { isPlaying: player.playing });
  return (
    <Frame aspect={media.aspect}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => !isPlaying && player.replay()}>
        <VideoView player={player} nativeControls={false} contentFit="cover" style={StyleSheet.absoluteFill} />
      </Pressable>
    </Frame>
  );
}

const styles = StyleSheet.create({
  frame: {
    marginHorizontal: 20,
    marginBottom: 14,
    borderRadius: 14,
    overflow: "hidden",
  },
});
