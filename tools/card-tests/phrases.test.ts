/** Which sentences Leaf Assistant takes for a card's phrase (src/external/phrases.ts). */
import { expect, test } from 'bun:test';

import { matchPhrase, usablePhrase, type Likeness } from '../../src/external/phrases';

const ROUNDS: Likeness[] = ['exact', 'variation', 'close'];
function match(phrase: string, said: string) {
  for (const likeness of ROUNDS) {
    const found = matchPhrase(phrase, said, likeness);
    if (found) return [likeness, found.inputs];
  }
  return null;
}

const LIGHTS = 'turn on the {room} lights';

test('the phrase itself', () => {
  expect(match(LIGHTS, 'Turn on the living room lights!')).toEqual(['exact', { room: 'living room' }]);
  expect(match('Set {a} to {b}', 'set heater to 21.5')).toEqual(['exact', { a: 'heater', b: '21.5' }]);
});

test.each(['Please turn on the kitchen lights', 'could you switch my kitchen light on, please', 'switch the kitchen lights on', 'enable the kitchen lights', 'turn kitchen lights on', 'hey leaf can you turn on kitchen lights for me thanks'])('another way to say it: %s', (said) => {
  expect(match(LIGHTS, said)).toEqual(['variation', { room: 'kitchen' }]);
});

test.each(['turn on the kitchen lihgts', 'turn on the kitchen lights quickly'])('nearly it: %s', (said) => {
  expect(match(LIGHTS, said)).toEqual(['close', { room: 'kitchen' }]);
});

test.each(['turn on the lights', 'on the kitchen lights', 'turn off the kitchen lights', 'switch the kitchen lights off', "don't turn on the kitchen lights", 'do not turn on the kitchen lights', 'turn the kitchen lights', 'turn on the kitchen lights in 10 minutes', 'turn on the kitchen lights 10', 'disable the kitchen lights', 'weather tomorrow', ''])('something else: %p', (said) => {
  expect(match(LIGHTS, said)).toBeNull();
});

test('the opposite is never close enough', () => {
  expect(match('unlock the front door', 'lock the front door')).toBeNull();
  expect(match('unlock the door', 'unlock teh door')).toBeNull();
});

test('questions, and words in another order', () => {
  const full = 'how full is the server';
  for (const [said, likeness] of [
    ['how full the server is', 'variation'],
    ['how full is my server', 'variation'],
    ['server how full', 'close'],
    ['how full is the serber', 'close'],
    ['how full', 'close'],
  ]) expect([said, match(full, said)?.[0]]).toEqual([said, likeness]);
  expect(match(full, "how full's the server")).not.toBeNull();
  expect(match(full, 'is the server up')).toBeNull();
  expect(match('bring back the greeting', 'bring the greeting back')?.[0]).toBe('close');
});

test('blanks', () => {
  expect(match('play {song} on repeat', 'could you play the wall on repeat')).toEqual(['variation', { song: 'the wall' }]);
  expect(match('say hello to {name}', 'can you say hello to Sam')).toEqual(['variation', { name: 'sam' }]);
  expect(match('say the {x}', 'say something')).toBeNull();
  expect(matchPhrase('turn on the {Room} lights', 'turn on kitchen lights', 'variation')!.said).toBe('turn on the kitchen lights');
});

test('phrases that would match nearly anything can’t be used', () => {
  expect(['go', '{a} {b}', 'do {a}', '{a} {b} on now', 'turn on {a}'].map(usablePhrase)).toEqual([false, false, false, false, true]);
});

test('is never slow, whatever the phrase', () => {
  const start = performance.now();
  for (let i = 0; i < 300; i++) for (const likeness of ROUNDS) matchPhrase('a b {x} the a {y} the c d', `a b ${'a the '.repeat(32)}`, likeness);
  expect(performance.now() - start).toBeLessThan(3000);
});
