import type { WidgetType } from '@/data/rootStore';
import { isWidgetEnabled } from '@/root/registry';

/** One thing to try. `needs` is the card it works with: a suggestion for a card that is switched off is never offered. */
interface Suggestion {
  say: string;
  needs?: WidgetType;
}

/** Groups, so a handful of suggestions covers different things instead of five ways to ask about the weather. */
const POOL: Record<string, Suggestion[]> = {
  travel: [
    { say: 'When’s my next train?', needs: 'transtrack' },
    { say: 'Is my bus running late?', needs: 'transtrack' },
    { say: 'Next train from Claremont', needs: 'transtrack' },
    { say: 'Is there traffic?', needs: 'traffic' },
    { say: 'How long to drive to Fremantle?', needs: 'traffic' },
    { say: 'When should I leave for the airport?', needs: 'traffic' },
    { say: 'Where is QF72?', needs: 'flight' },
    { say: 'Has my flight landed?', needs: 'flight' },
  ],
  today: [
    { say: 'What’s on today?', needs: 'calendar' },
    { say: 'Am I free tomorrow at 3?', needs: 'calendar' },
    { say: 'When’s my next meeting?', needs: 'calendar' },
    { say: 'What’s the weather doing?', needs: 'weather' },
    { say: 'Will it rain tomorrow?', needs: 'weather' },
    { say: 'Do I need a jacket tonight?', needs: 'weather' },
    { say: 'What day is it?' },
    { say: 'How many days until Christmas?', needs: 'countdown' },
    { say: 'What’s my screen time today?', needs: 'screentime' },
    { say: 'Which app do I use the most?', needs: 'screentime' },
  ],
  lists: [
    { say: 'What’s on my shopping list?', needs: 'todo' },
    { say: 'Add milk to my shopping list', needs: 'todo' },
    { say: 'I need to buy bread', needs: 'todo' },
    { say: 'Tick off milk', needs: 'todo' },
    { say: 'Put eggs back on the list', needs: 'todo' },
    { say: 'Clear the ticked tasks', needs: 'todo' },
    { say: 'Make a new list called Holiday', needs: 'todo' },
    { say: 'What reminders do I have?', needs: 'todo' },
    { say: 'Remind me to call mum at 5pm', needs: 'todo' },
    { say: 'Remind me tomorrow morning to book the dentist', needs: 'todo' },
    { say: 'Take a note that the bins go out on Tuesday', needs: 'notes' },
    { say: 'Read my last note', needs: 'notes' },
  ],
  clock: [
    { say: 'Set a timer for 5 minutes', needs: 'timer' },
    { say: 'Pause the timer', needs: 'timer' },
    { say: 'How long is left on my timer?', needs: 'timer' },
    { say: 'Start the stopwatch', needs: 'stopwatch' },
    { say: 'Take a lap', needs: 'stopwatch' },
    { say: 'What time is it in Kenya?', needs: 'worldtime' },
    { say: 'Is it too late to call London?', needs: 'worldtime' },
  ],
  world: [
    { say: 'What’s in the news?', needs: 'news' },
    { say: 'News from BBC', needs: 'news' },
    { say: 'How’s the market?', needs: 'stocks' },
    { say: 'How is Tesla doing?', needs: 'stocks' },
    { say: 'Did the Dockers win?', needs: 'sports' },
    { say: 'Any NBA games tonight?', needs: 'sports' },
    { say: 'What should I watch?', needs: 'popcorn' },
    { say: 'What episode of Severance am I on?', needs: 'popcorn' },
    { say: 'I watched the next episode of Andor', needs: 'popcorn' },
    { say: 'Add Dune to my watchlist', needs: 'popcorn' },
    { say: 'What song is this?', needs: 'media' },
    { say: 'Pause the music', needs: 'media' },
    { say: 'Where am I?', needs: 'gps' },
  ],
  numbers: [
    { say: 'What’s 15 percent of 80?', needs: 'calculator' },
    { say: 'What’s 12 times 9?', needs: 'calculator' },
    { say: '20 percent off 150', needs: 'calculator' },
    { say: 'Convert 5 km to miles', needs: 'converter' },
    { say: '100 USD in AUD', needs: 'converter' },
    { say: 'How many cups in a litre?', needs: 'converter' },
  ],
  learn: [
    { say: 'How do you say thank you in Swahili?', needs: 'dictionary' },
    { say: 'Word of the day', needs: 'dictionary' },
    { say: 'Who was Ada Lovelace?' },
    { say: 'What is a black hole?' },
    { say: 'Search the web for sourdough', needs: 'websearch' },
    { say: 'Videos about guitar lessons', needs: 'youtube' },
    { say: 'Look up the movie Inception', needs: 'popcorn' },
    { say: 'Give me an excuse for the party', needs: 'no' },
    { say: 'How do I say no politely?', needs: 'no' },
  ],
  leaf: [
    { say: 'Switch to the dark theme' },
    { say: 'Collapse all my cards' },
    { say: 'Turn on compact cards' },
    { say: 'Pin the weather card' },
    { say: 'Open my notes' },
    { say: 'Go to the app drawer' },
    { say: 'Turn off the TransTrack card' },
    { say: 'Add a stocks card' },
    { say: 'What can you do?' },
  ],
};

const usable = (s: Suggestion) => !s.needs || isWidgetEnabled(s.needs);

/**
 * `count` things to try, one from each group in turn (so they differ), only for cards that are on, in a different order for each
 * `roll` (a number from 0 to 1, picked outside render).
 */
export function pickSuggestions(count: number, roll: number): string[] {
  // A small seeded shuffle, so the same roll gives the same picks.
  let seed = Math.floor(roll * 2 ** 31) || 1;
  const next = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const shuffled = <T,>(items: T[]) => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  const groups = shuffled(
    Object.values(POOL)
      .map((g) => g.filter(usable))
      .filter((g) => g.length > 0)
      .map((g) => shuffled(g)),
  );
  const out: string[] = [];
  for (let round = 0; out.length < count && round < 12; round++) {
    for (const g of groups) {
      if (g[round] && out.length < count) out.push(g[round].say);
    }
  }
  return out;
}

/** What "what can you do?" lists: a few from each group, for the cards that are on. */
export function helpLines(): string[] {
  const lines: string[] = [];
  for (const group of Object.values(POOL)) {
    for (const s of group.filter(usable).slice(0, 4)) lines.push(`“${s.say}”`);
  }
  return lines;
}
