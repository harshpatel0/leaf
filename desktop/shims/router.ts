import { tell } from '../ui/link/link';

/** Leaf's own pages, which cards link to (Settings, mostly), are on the phone. */
const onYourPhone = () => tell('That’s in Leaf’s settings, on your phone.');

export const router = { push: onYourPhone, navigate: onYourPhone, replace: onYourPhone, back: () => {}, canGoBack: () => false };
export const usePathname = () => '/';
export const useRouter = () => router;
export const useLocalSearchParams = () => ({});
export const useNavigation = () => ({ addListener: () => () => {}, isFocused: () => true });
export const Redirect = () => null;
