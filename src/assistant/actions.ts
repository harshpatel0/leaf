/**
 * Things you can ask Leaf Assistant to DO with a card, turned into the command line's own words ("set a timer for
 * 5 minutes" → `timer 5 minutes`), so the card does it exactly as if you'd typed the command into Root's search.
 * Plain text matching against fixed patterns - nothing is guessed or generated.
 *
 * `auto` actions only touch this phone (a timer, a note, a task, the music) and run as soon as they're asked for.
 * Everything else (a lookup, a flight, a stock, a weather place - anything that goes online once the card opens)
 * is offered as a button, so nothing leaves the phone unless you tap it.
 */
export type Plan =
  | { kind: 'command'; command: string; auto: boolean }
  /** Add `text` to a to-do list; `listHint` is what the question called the list ("shopping list", "to do"). */
  | { kind: 'task'; text: string; listHint: string };

/** The request without politeness ("can you please…", "hey leaf,") or a closing full stop. */
export function tidy(question: string): string {
  return question
    .trim()
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/^(?:hey |hi |ok |okay )?leaf[,:]?\s+/i, '')
    .replace(/^(?:(?:can|could|would|will) you\s+)?(?:please\s+)?/i, '')
    .replace(/\s+(?:please|for me|thanks|thank you)$/i, '')
    .replace(/[.!?]+$/, '')
    .trim();
}

const SPOKEN_OPERATORS: [RegExp, string][] = [
  [/\bplus\b|\band\b/g, '+'],
  [/\bminus\b|\btake away\b|\bless\b/g, '-'],
  [/\bmultiplied by\b|\btimes\b|\blots of\b/g, '*'],
  [/\bdivided by\b|\bover\b/g, '/'],
];

/** "5 times 6" → "5*6"; null when it isn't plain arithmetic. */
export function spokenMaths(text: string): string | null {
  let s = ` ${text.toLowerCase()} `;
  for (const [pattern, symbol] of SPOKEN_OPERATORS) s = s.replace(pattern, ` ${symbol} `);
  s = s.replace(/\s+/g, '').replace(/x(?=\d)|(?<=\d)x/g, '*');
  if (!/^[\d.+\-*/()%]+$/.test(s) || !/\d[+\-*/%]\(?\d/.test(s)) return null;
  return s;
}

const NOTE_WORDS = /^(?:notes?|my notes?|the notes?|a note)$/i;
const MEDIA_VERB: Record<string, string> = {
  pause: 'pause', stop: 'pause', resume: 'play', unpause: 'play', play: 'play', skip: 'next', next: 'next', previous: 'previous', prev: 'previous', back: 'previous',
};

export function planAction(question: string): Plan | null {
  const t = tidy(question);
  if (!t) return null;
  let m: RegExpExecArray | null;

  // Timers - "set a timer for 5 minutes", "start a 10 minute timer", "timer 5m".
  if ((m = /^(?:set|start|create|make|put on|begin)\s+(?:me\s+)?(?:a|an|the)?\s*(?:timer|alarm)\s+(?:for|of)\s+(.+)$/i.exec(t))) return { kind: 'command', command: `timer ${m[1]}`, auto: true };
  if ((m = /^(?:set|start|create|make|put on|begin)\s+(?:me\s+)?(?:a|an|the)?\s*(\d.*?)\s*(?:timer|alarm)$/i.exec(t))) return { kind: 'command', command: `timer ${m[1]}`, auto: true };
  if ((m = /^timer\s+(?:for\s+)?(\d.*)$/i.exec(t))) return { kind: 'command', command: `timer ${m[1]}`, auto: true };
  if (/^(?:start|begin|run)\s+(?:the|a|my)?\s*stop\s?watch$/i.test(t)) return { kind: 'command', command: 'stopwatch', auto: true };

  // Notes - "take a note that…", "note down…", "add a note: …".
  if ((m = /^(?:take|make|write|jot|save)\s+(?:a\s+)?note(?:\s+(?:that|to|saying|of))?[:,]?\s+(.+)$/i.exec(t))) return { kind: 'command', command: `note ${m[1]}`, auto: true };
  if ((m = /^(?:note|write|jot)\s+down(?:\s+that)?[:,]?\s+(.+)$/i.exec(t))) return { kind: 'command', command: `note ${m[1]}`, auto: true };
  if ((m = /^(?:add|create|new)\s+(?:a\s+)?note[:,]?\s+(.+)$/i.exec(t))) return { kind: 'command', command: `note ${m[1]}`, auto: true };

  // Tasks - "add milk to my shopping list", "add a task: call mum".
  if ((m = /^(?:add|new|create)\s+(?:a\s+)?(?:task|todo|to do)[:,]?\s+(.+)$/i.exec(t))) return { kind: 'task', text: m[1], listHint: '' };
  if ((m = /^(?:add|put)\s+(.+?)\s+(?:to|on|onto|into|in)\s+(?:my|the|our)?\s*(.+)$/i.exec(t))) {
    const target = m[2].trim();
    if (NOTE_WORDS.test(target)) return { kind: 'command', command: `note ${m[1]}`, auto: true };
    return { kind: 'task', text: m[1], listHint: target };
  }

  // The music - "pause the music", "skip this song", "play".
  if ((m = /^(pause|stop|resume|unpause|play|skip|next|previous|prev|back)(?:\s+(?:the|this|my|that|some|a))?(?:\s+(?:music|song|songs|track|tune|playing|playback|audio|podcast|video))?$/i.exec(t))) {
    const verb = m[1].toLowerCase();
    const hasNoun = /\s(?:music|song|songs|track|tune|playing|playback|audio|podcast|video)$/i.test(t);
    // Bare "stop", "back" and "next" mean other things; the safe ones can stand alone.
    if (hasNoun || ['pause', 'resume', 'unpause', 'skip', 'play'].includes(verb)) return { kind: 'command', command: MEDIA_VERB[verb], auto: true };
  }
  if ((m = /^(?:go|jump)\s+back(?:\s+(?:a|one|1))?\s+(?:song|track)$/i.exec(t))) return { kind: 'command', command: 'previous', auto: true };

  // Answers that are the card's own sum - shown, with a button to open the card.
  if ((m = /^(?:what(?:'s| is)|whats|calculate|calc|work out|how much is|compute)\s+(.+)$/i.exec(t))) {
    const sum = spokenMaths(m[1]);
    if (sum) return { kind: 'command', command: `calc ${sum}`, auto: false };
  }
  const bare = spokenMaths(t);
  if (bare) return { kind: 'command', command: `calc ${bare}`, auto: false };
  if ((m = /^how (?:many|much)\s+([a-z°]+)\s+(?:is|are|in)\s+(-?\d+(?:\.\d+)?)\s*([a-z°]+(?:\s[a-z]+)?)$/i.exec(t))) return { kind: 'command', command: `${m[2]} ${m[3]} to ${m[1]}`, auto: false };
  if ((m = /^(?:convert\s+)?(-?\d+(?:\.\d+)?\s*[a-z°$€£¥/]+(?:\s[a-z]+)?\s+(?:to|in|into)\s+[a-z°$€£¥/]+)$/i.exec(t))) return { kind: 'command', command: `convert ${m[1]}`, auto: false };

  // Lookups that go online once the card opens - a button, never automatic.
  if ((m = /^(?:track|follow|where(?:'s| is)|find)\s+(?:my\s+)?(?:flight\s+)?([a-z]{2}\s?\d{1,4}[a-z]?)$/i.exec(t))) return { kind: 'command', command: `flight ${m[1]}`, auto: false };
  if ((m = /^check\s*-?\s*in\s+(?:to\s+|for\s+)?(?:flight\s+)?(.+)$/i.exec(t))) return { kind: 'command', command: `check in ${m[1]}`, auto: false };
  if ((m = /^(?:look\s*up|find|search(?:\s+for)?|tell me about|what(?:'s| is))\s+(?:the\s+)?(?:movie|film|show|series|tv show|anime)\s+(.+)$/i.exec(t))) return { kind: 'command', command: `movie ${m[1]}`, auto: false };
  if ((m = /^(?:follow|add|track|watch)\s+(?:the\s+)?(?:stock|ticker|shares?)\s+(?:of\s+)?([a-z0-9.^=-]{1,12})$/i.exec(t))) return { kind: 'command', command: `stock ${m[1]}`, auto: false };
  return null;
}

/** "time in kenya", "what's the time in São Paulo" → the place; null when no place is asked about. */
export function timePlace(question: string): string | null {
  const m = /\b(?:time|clock|hour)\b.*?\b(?:in|at|for)\s+(?:the\s+)?(.+?)\s*[?.!]*$/i.exec(tidy(question).replace(/\bis it\b/i, ''));
  const place = m?.[1]
    ?.replace(/^(?:now|right now|currently|there)\s+(?:in\s+)?/i, '')
    .replace(/\s+(?:right now|now|today|currently|at the moment)$/i, '')
    .trim();
  return place && place.length >= 2 ? place : null;
}

/** "weather in perth" → "perth". */
export function weatherPlace(question: string): string | null {
  const m = /\b(?:in|for|at|near)\s+(?:the\s+)?([^?.!]+?)\s*(?:today|tomorrow|tonight|now|right now|this (?:week|weekend|morning|afternoon|evening))?\s*[?.!]*$/i.exec(tidy(question));
  const place = m?.[1]?.trim();
  if (!place || /^(?:my|the|this|that|it|here|outside|town|city|area)\b/i.test(place) || place.length < 2) return null;
  return place;
}
