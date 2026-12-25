import { usePrefs } from '../../link/prefs';
import { Choices } from '../../parts/Choices';

/** In LeafDesk's settings. */
export function OrderChoice() {
  const { cardOrder } = usePrefs();
  return (
    <Choices
      title="Order of your cards"
      about="Only how they’re shown on this computer. Your phone stays as it is."
      choices={[
        { id: 'lastFirst', label: 'Newest first', about: 'The card at the bottom of Root, which you see first on your phone, is at the top here' },
        { id: 'firstFirst', label: 'Oldest first', about: 'From the top of Root to the bottom' },
      ]}
      chosen={cardOrder}
      onChoose={(order) => usePrefs.setState({ cardOrder: order })}
    />
  );
}
