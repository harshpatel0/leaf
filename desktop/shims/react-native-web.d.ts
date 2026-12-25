/** Only what isn't in React Native itself. Its own types are React Native's here. */
declare module 'react-native-web' {
  import type { ReactElement } from 'react';

  export * from 'react-native';
  export function unstable_createElement(type: string, props: Record<string, unknown>): ReactElement;
}
