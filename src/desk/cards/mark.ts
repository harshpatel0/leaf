import type { DeskCard } from '@/desk/format';

/** 53 bits of a text: enough to tell two versions of a card apart. Not for anything secret. */
function hash(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/**
 * Short for how a card is now, so a computer can tell whether it has it already. Folding it is left out, as each side does its own,
 * and so is its summary when nothing shows that: some change by the minute.
 */
export function markOf({ collapsed: _collapsed, mark: _mark, summary, ...card }: DeskCard): string {
  return hash(JSON.stringify([card, card.by === 'words' ? summary : '']));
}
