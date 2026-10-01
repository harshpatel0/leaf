/**
 * What changed in each version of Leaf - shown in the app (Settings → What's new, and once after an
 * update) and on the builds page. Newest first. Every release adds its entry here before the version
 * is bumped in app.json / package.json.
 *
 * Plain data with no imports, so the builds server can read it too.
 */
export type ChangeKind = 'new' | 'improved' | 'fixed' | 'removed';

export interface Change {
  kind: ChangeKind;
  text: string;
}

export interface Release {
  version: string;
  /** "YYYY-MM-DD". */
  date: string;
  changes: Change[];
}

export const CHANGELOG: Release[] = [
  {
    version: '1.4.0',
    date: '2026-10-01',
    changes: [
      { kind: 'new', text: 'Switch cards off: weather, stocks, sports, flight, commute, traffic and news have a power action. A card that’s off collapses to its title with a “Turn on” button, and nothing of it fetches, polls or notifies. It remembers if it was pinned and pins itself again when it comes back; expanding it turns it back on.' },
      { kind: 'new', text: 'Idle cards: “Switch idle cards off” in Settings turns off cards you haven’t opened or tapped for the time you set, and “Turn them back on at” wakes only the ones the timer switched off. A card you’re viewing open on Root, or full screen, doesn’t count as idle. Each card has a “Switch off when idle” opt-out.' },
      { kind: 'new', text: 'Reminders card: each reminder rings as a system notification at its time, even with Leaf closed. Pick a quick time chip or set a custom time.' },
      { kind: 'new', text: 'Jump menu: a handle on the left edge of Root slides out a list of your cards - tap one to scroll to it.' },
      { kind: 'new', text: 'Notes show Markdown styled as you type, with a toolbar along the bottom of the card and a small bar over selected text (its position is estimated, so it may sit slightly off). Export a note as .md to Documents/Leaf when Leaf has All files access, otherwise to a folder you pick, or share it.' },
      { kind: 'new', text: 'Lyrics on the Media card from LRCLIB: three lines when expanded, following the song when the lyrics are timed, and everything full screen. A Genius overview is available too - add a token in Settings → Connections → Genius.' },
      { kind: 'new', text: 'Stopwatch: tap a lap’s name to label it.' },
      { kind: 'improved', text: 'Progress bars ease between values on the pinned lines, the flight route and live notifications.' },
      { kind: 'improved', text: 'Live notifications show the app’s icon and name at the top-left, small and faint, and the action buttons are frosted.' },
      { kind: 'improved', text: 'Pinned tiles come up by themselves when you arrive on Tiles from another page; coming back from an app leaves them as they were.' },
      { kind: 'fixed', text: 'Another go at blank Drawer icons: icons reload after you come back from another app.' },
    ],
  },
  {
    version: '1.3.6',
    date: '2026-10-01',
    changes: [
      { kind: 'new', text: 'Realtime bus times in Commute (experimental, off by default): turn on “Realtime buses” in the card’s settings to use Transperth’s tracked times. It’s an unofficial feed that isn’t supported and can stop working, so the card falls back to the timetable whenever it fails, and polls gently (about every 20 seconds while you’re looking, backing off on errors). Turn it off to use the timetable alone.' },
      { kind: 'fixed', text: 'Buses that start at a station now show on Commute’s bus map, waiting at the stop - and ones that lay over at a hub such as a train or university station are placed at the station until they leave.' },
      { kind: 'improved', text: 'Commute’s maps redraw every few seconds and keep their still parts (grid, routes, stops) between redraws, so they’re lighter to draw.' },
      { kind: 'improved', text: 'The weather card shows Australian states as WA, NSW, VIC and so on.' },
      { kind: 'improved', text: 'Under the Realtime buses setting, a line says what the feed is doing: connecting, connected, or why it fell back to the timetable. The app now sends Transperth’s session cookie itself, another go at the feed failing on the phone.' },
      { kind: 'fixed', text: 'Another go at My Collection wallpapers not applying: a failed try no longer leaves an empty file behind, and if one still can’t be set, a message now says why.' },
    ],
  },
  {
    version: '1.3.5',
    date: '2026-10-01',
    changes: [
      { kind: 'new', text: 'Bus stops in Commute have the live notification button too: a countdown to the next bus from the timetable (approximate - buses aren’t tracked).' },
      { kind: 'new', text: 'Each stop has a map zoom in Commute’s settings, so its map can be closer in or wider out.' },
      { kind: 'new', text: 'Tap a pinned Commute card to move along to your next stop (long-press opens the card).' },
      { kind: 'fixed', text: 'When a line has no more trains for the night, Commute says so - or what Transperth says is wrong with the line, such as a closure - with when the next train is from the timetable, instead of “Transperth doesn’t know” the station. With nothing running, it stops asking Transperth until shortly before then.' },
      { kind: 'improved', text: 'A bus stop name like “Kent St Before Smith Rd” puts where on the road it is on its own line, on the card and on the bus map.' },
      { kind: 'fixed', text: 'Commute’s service alerts no longer show an old open-ended alert for weeks: one with no end date stays for a day after it starts.' },
    ],
  },
  {
    version: '1.3.4',
    date: '2026-10-01',
    changes: [
      {
        kind: 'new',
        text: 'Commute shows Transperth’s service alerts for the lines and bus routes on the card - only today’s and tomorrow’s, and only ones that touch your stops. An open-ended alert stays for a day after it starts. Tap one to read it.',
      },
      {
        kind: 'new',
        text: 'Commute has a map for bus stops too: the buses due, placed from the timetable along the stops they come in by (approximate - buses aren’t tracked), with the route’s stops named.',
      },
      {
        kind: 'new',
        text: 'With several stops, Commute’s maps are a carousel you swipe, or tap a stop to bring its map up. Settings → Layout can show a map under each stop instead.',
      },
      {
        kind: 'improved',
        text: 'The leave alert no longer needs Google Maps. A free OpenRouteService key (Settings → Connections) gives real walking, cycling and driving routes; without one it estimates from the distance. The Transit option is gone - an alert that used it now counts a walk to the stop.',
      },
      { kind: 'improved', text: 'Settings → Card data now counts Commute’s downloaded bus timetable, and clearing Commute’s data deletes it (the next download is a fresh one).' },
    ],
  },
  {
    version: '1.3.3',
    date: '2026-09-30',
    changes: [
      {
        kind: 'improved',
        text: 'Deleting a card no longer throws away what it held: notes, to-dos, what you’ve watched and the rest are kept, and come back when you add the card again. A deleted card doesn’t run, refresh or notify. Leaf → Cards shows what’s kept and lets you forget it.',
      },
      {
        kind: 'new',
        text: 'Settings → Card data lists every card holding saved data - on Root or kept from a deleted card - with its size, and a button to clear it, for one card or all of them.',
      },
      { kind: 'fixed', text: 'Deleting a running timer now cancels its alarm, so it can’t ring after the card is gone.' },
      {
        kind: 'fixed',
        text: 'The search bar can no longer go missing: it is never hidden any more. Search now opens its own copy of the bar on top and takes it away again, and coming back from another app always closes search.',
      },
    ],
  },
  {
    version: '1.3.2',
    date: '2026-09-30',
    changes: [
      { kind: 'new', text: 'Leaf settings is now an app in the drawer and in search: tap it to open Settings, or pin it like any other app.' },
      { kind: 'fixed', text: 'Leaf now only ever runs one window: after an update, pressing Open in the installer and then Home no longer leaves a second copy running, and Leaf stays out of Recents.' },
      { kind: 'fixed', text: 'Another go at the search bar going missing: when you open an app from search, the bar is now fully back in place before Leaf leaves the screen.' },
    ],
  },
  {
    version: '1.3.1',
    date: '2026-09-30',
    changes: [
      { kind: 'new', text: 'Weather can use your location: “Use my location” in the city picker, and the card then follows you as you move.' },
      { kind: 'improved', text: 'Fields, chips and tiles inside cards are translucent like the drawer’s tiles, instead of solid black.' },
      { kind: 'new', text: 'Full-screen cards have pin, settings and delete along the top, beside the X.' },
    ],
  },
  {
    version: '1.3.0',
    date: '2026-09-30',
    changes: [
      { kind: 'new', text: 'Countdown card: name an event, pick its date, and see how many days are left.' },
      { kind: 'new', text: 'Weather, when open, now shows sunrise and sunset, the chance of rain, UV index, air quality and the moon’s phase.' },
      { kind: 'new', text: 'Wikipedia opens on today’s featured article and what happened on this day, until you search for something.' },
      { kind: 'new', text: 'Web search card with results right in the card - pick Serper or Tavily and add a key under Connections.' },
      { kind: 'improved', text: 'Cards that are removed from Leaf are now cleaned out of your saved setup automatically, backups included.' },
      { kind: 'removed', text: 'The Brave card - its search needs a paid plan. Web search replaces it.' },
      { kind: 'fixed', text: 'Another go at the search bar going missing after opening an app from search.' },
      { kind: 'new', text: 'What’s new: this list, in Settings and after every update.' },
    ],
  },
  {
    version: '1.2.0',
    date: '2026-09-30',
    changes: [
      { kind: 'new', text: 'Screen time card: today’s total and the apps you used most.' },
      { kind: 'new', text: 'Rename any app and give it your own icon - from your gallery, or from any installed icon pack (browse a whole pack, or pick the one it has for that app).' },
      { kind: 'new', text: 'YouTube card shows search results in the card once you add a YouTube key under Connections.' },
      { kind: 'new', text: 'DuckDuckGo card for instant answers, and a Wikipedia card that opens articles full screen.' },
      { kind: 'new', text: 'Choose which cards Leaf offers: Leaf → Cards on Root, or Settings → Cards.' },
      { kind: 'new', text: 'A tour of everything Leaf does: Settings → Take the tour.' },
      { kind: 'fixed', text: 'With drawers set to the top, they now rise into the space the pinned cards leave when the shelf comes up.' },
      { kind: 'fixed', text: 'Back from Root or Drawer returns to Tiles, and on Tiles it stays put instead of leaving the launcher.' },
      { kind: 'fixed', text: 'The pinned shelf remembers it was open after you launch an app from it.' },
    ],
  },
  {
    version: '1.1.2',
    date: '2026-09-30',
    changes: [
      { kind: 'fixed', text: 'Drawers rise into the freed space when the pinned shelf comes up (with drawers at the top).' },
      { kind: 'fixed', text: 'The search bar is put back whenever you come home.' },
    ],
  },
  {
    version: '1.1.1',
    date: '2026-09-30',
    changes: [
      { kind: 'improved', text: 'The frosted cover behind the pinned shelf sits lower.' },
      { kind: 'fixed', text: 'Drawers now lift into the space left by folded pinned cards after visiting Settings.' },
      { kind: 'improved', text: 'Hold an app in search to open its sheet, just like holding its tile.' },
    ],
  },
];
