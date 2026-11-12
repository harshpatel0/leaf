import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShareSheet } from '@/share/ShareSheet';
import { PortalHost } from '@/ui/Portal';

/**
 * The root of the "Save to Leaf" window: ShareActivity (native) is transparent and shows only this, so the
 * sheet floats over whatever app you shared from. `text` is what was shared.
 */
export function ShareRoot({ text }: { text?: string }) {
  return (
    <GestureHandlerRootView style={styles.fill}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <View style={styles.fill}>
            <ShareSheet text={text ?? ''} />
            <PortalHost />
          </View>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1, backgroundColor: 'transparent' } });
