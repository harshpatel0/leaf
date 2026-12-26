import { Download } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Button } from '../../parts/Button';
import { Toast } from '../../parts/Toast';

import { update, useUpdates } from '.';

/** In the corner, until you update or put it off. */
export function UpdateToast() {
  const { state, found, percent, why, later } = useUpdates();
  if (state === 'getting') return <Toast busy about={`${percent}%. LeafDesk opens again when it’s done`}>{`Getting LeafDesk ${found?.version ?? ''}`}</Toast>;
  if (!found || later) return null;
  return (
    <Toast
      Icon={Download}
      about={why ?? undefined}
      action={
        <View style={styles.buttons}>
          <Button small main label={found.able ? 'Update' : 'Website'} onPress={() => void update()} />
          <Button small label="Later" onPress={() => useUpdates.setState({ later: true })} />
        </View>
      }
    >
      {`LeafDesk ${found.version} is out`}
    </Toast>
  );
}

const styles = StyleSheet.create({ buttons: { flexDirection: 'row', gap: 6 } });
