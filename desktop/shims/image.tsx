import { Image as ExpoImage, type ImageProps } from 'expo-image';

import { pictureAt } from '../ui/link/pictures';

export * from 'expo-image';

/** expo-image, with pictures from the internet and from the phone had through the Rust side: the window itself can reach neither. */
export function Image({ source, ...props }: ImageProps) {
  return <ExpoImage {...props} source={typeof source === 'object' && source !== null && 'uri' in source ? { uri: pictureAt(source.uri) } : source} />;
}
