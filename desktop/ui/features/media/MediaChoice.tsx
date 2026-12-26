import { StyleSheet, View } from 'react-native';

import { Row } from '@/ui/Row';

import { usePrefs } from '../../link/prefs';
import { Title } from '../../parts/Words';

import { switchMedia } from '.';

/** In LeafDesk's settings. */
export function MediaChoice() {
  const media = usePrefs((state) => state.media);
  return (
    <View style={styles.all}>
      <Title>Media</Title>
      <Row
        variant="toggle"
        label="Share what’s playing here"
        description="Music and videos on this computer show in the Media card, here and on your phone, and you can control them from either"
        value={media}
        onValueChange={switchMedia}
      />
    </View>
  );
}

const styles = StyleSheet.create({ all: { gap: 10 } });
