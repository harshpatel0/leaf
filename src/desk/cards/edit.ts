import { useRootStore, type RootCard } from '@/data/rootStore';
import { kindOf } from '@/desk/cards/kinds';
import { sameData, type DeskAct, type DeskEdit } from '@/desk/format';

export type Refusal = { clash: boolean; message: string };

const no = (message: string): Refusal => ({ clash: false, message });

/** The card a computer means, if it can do anything with it. */
function find(id: string): { card: RootCard } | { refusal: Refusal } {
  const card = useRootStore.getState().cards.find((c) => c.id === id);
  if (!card || !kindOf(card.type)) return { refusal: no('That card is no longer on your phone') };
  if (card.deactivated) return { refusal: no('That card is switched off on your phone') };
  return { card };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Makes a change asked for by LeafDesk, or says why not. The phone decides: nothing here is ever merged or overwritten silently. */
export function applyEdit(edit: DeskEdit): Refusal | null {
  const found = find(edit.card);
  if ('refusal' in found) return found.refusal;
  const { card } = found;
  if (!isRecord(edit.set) || !isRecord(edit.was) || !Array.isArray(edit.unset)) return no('Update Leaf or LeafDesk');

  const fields = [...Object.keys(edit.set), ...edit.unset.map(String)];
  const editable = kindOf(card.type)?.kit?.editable;
  if (editable && fields.some((field) => !editable.includes(field))) return no('Change that on your phone');
  // Something else in the card may well have changed (a new forecast, say). Only these fields matter.
  if (card.updatedAt !== edit.base && fields.some((field) => !sameData(card.data[field], edit.was[field]))) {
    return { clash: true, message: 'This card changed on your phone too' };
  }
  const patch: Record<string, unknown> = { ...edit.set };
  for (const field of edit.unset) patch[String(field)] = undefined;
  useRootStore.getState().updateCardData(card.id, kindOf(card.type)?.editing?.(card, patch) ?? patch);
  return null;
}

/** Does something on a card that isn't a change to its data. */
export async function applyAct({ card: id, action, value }: DeskAct): Promise<Refusal | null> {
  const found = find(id);
  if ('refusal' in found) return found.refusal;
  const act = kindOf(found.card.type)?.act;
  if (!act) return no('Do that on your phone');
  try {
    await act(found.card, action, value);
    return null;
  } catch (e) {
    return no(e instanceof Error && e.message ? e.message : 'That didn’t work');
  }
}
