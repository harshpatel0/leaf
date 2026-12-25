import { StyleSheet, View } from 'react-native';

import { Button } from './Button';
import { Problem } from './Words';

/** Something the phone wouldn't do, in its own words, and another go at it. */
export function Trouble({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.all}>
      <Problem>{`${message}.`}</Problem>
      <Button label="Try again" onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({ all: { gap: 12, alignItems: 'flex-start' } });
