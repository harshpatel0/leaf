import { usePrefs } from '../../link/prefs';
import { Choices } from '../../parts/Choices';

import { WAYS } from './take';

/** In LeafDesk's settings. */
export function TakingChoice() {
  const { taking } = usePrefs();
  return (
    <Choices
      title="Files and photos from your phone"
      about="What the button, a double-click or Enter does. Both are always in the menu when you right-click."
      choices={[
        { id: 'copy', ...WAYS.copy },
        { id: 'download', ...WAYS.download },
      ]}
      chosen={taking}
      onChoose={(way) => usePrefs.setState({ taking: way })}
    />
  );
}
