import { Image } from 'expo-image';
import { Globe, Package } from 'lucide-react-native';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';

import { hostOf } from '@/external/address';
import { AppIcon } from '@/external/AppIcon';
import { useRemoteImage } from '@/external/images';
import type { CardServer } from '@/external/store';

/**
 * Where a card comes from: "News (192.168.1.20:18080)", or an app's name. A server chooses its own name, so its address is
 * always there too: apart from the name, last, and the name is what's cut short when there isn't room for both.
 */
export function SourceName({ server, prefix = '', style }: { server: CardServer; prefix?: string; style: StyleProp<TextStyle> }) {
  const host = hostOf(server.url);
  const name = server.app ? server.app.label : server.name;
  // An app and a pack have no address to show.
  const local = !!server.app || !!server.pack;
  return (
    <View style={styles.line} accessible accessibilityLabel={local ? `${prefix}${name}${server.pack ? ', card pack' : ''}` : `${prefix}${name ? `${name}, ` : ''}${host}`}>
      {name ? (
        <Text style={[style, styles.name]} numberOfLines={1}>
          {`${prefix}${name}`}
        </Text>
      ) : null}
      {/* The end of a long address is what says whose it is ("bank.com.example.net"). */}
      {server.pack ? <Text style={[style, styles.address]} numberOfLines={1}>(card pack)</Text> : null}
      {local ? null : (
        <Text style={[style, styles.address]} numberOfLines={1} ellipsizeMode="head">
          {name ? `(${host})` : `${prefix}${host}`}
        </Text>
      )}
    </View>
  );
}

/** Its picture: an app's as Android gives it, a server's own, or a globe. `live`: whether a server may be asked for it now. */
export function SourceIcon({ server, live, size, color }: { server: CardServer; live: boolean; size: number; color: string }) {
  const uri = useRemoteImage(server.url, server.image ?? '', live && !server.app && !!server.image);
  if (server.app) return <AppIcon packageName={server.app.packageName} size={size} color={color} />;
  if (server.pack && !uri) return <Package size={size} color={color} />;
  return uri && server.image ? <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 4 }} contentFit="cover" /> : <Globe size={size - 2} color={color} />;
}

const styles = StyleSheet.create({
  line: { flexShrink: 1, flexDirection: 'row', gap: 4 },
  // The name gives up all of its room before the address loses any.
  name: { flexShrink: 1_000 },
  address: { flexShrink: 1 },
});
