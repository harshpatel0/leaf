import { goHome, say, usePlace } from '../phone/launch';

type To = string | { pathname: string; params?: Record<string, string> };

/** Of Leaf's own screens only "Take a breath" is on the website's phone. */
const go = (to: To) => {
  const { pathname, params = {} } = typeof to === 'string' ? { pathname: to } : to;
  if (pathname === '/blocked') usePlace.setState({ path: pathname, params });
  else if (pathname === '/') goHome();
  else say('That’s in Leaf’s settings, on a real phone');
};

export const router = { push: go, navigate: go, replace: go, dismissTo: go, back: goHome, canGoBack: () => false };
export const useRouter = () => router;
export const usePathname = () => usePlace((state) => state.path);
export const useLocalSearchParams = () => usePlace((state) => state.params);
export const useNavigation = () => ({ addListener: () => () => {}, isFocused: () => true });
export const Redirect = () => null;
