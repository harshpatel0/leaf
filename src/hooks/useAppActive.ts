import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** Whether Canopy is in front (not behind another app, not screen-off). */
export function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => sub.remove();
  }, []);
  return active;
}
