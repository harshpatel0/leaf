import { Alert, Platform, ToastAndroid } from 'react-native';

/** A short message that fades by itself (a system toast on Android). */
export function toast(message: string, long = false): void {
  if (Platform.OS === 'android') ToastAndroid.show(message, long ? ToastAndroid.LONG : ToastAndroid.SHORT);
  else Alert.alert(message);
}
