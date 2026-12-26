import { PRESET_BACKGROUNDS } from '@/consts/backgrounds';

/**
 * Whose work Leaf uses. The first few are on the last page of the tour; all of it is in Settings → About Leaf → Credits.
 * Add to it when something new is bundled, drawn in a demo or asked for data.
 */
export interface Licence {
  name: string;
  url: string;
}

export interface Credit {
  title: string;
  by: string;
  url: string;
  licence?: Licence;
}

const CC_BY_NC_ND: Licence = { name: 'CC BY-NC-ND 4.0', url: 'https://creativecommons.org/licenses/by-nc-nd/4.0/' };
const CC_BY: Licence = { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' };
const CC_BY_SA: Licence = { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' };
const ODBL: Licence = { name: 'ODbL', url: 'https://opendatacommons.org/licenses/odbl/1-0/' };
const UNSPLASH: Licence = { name: 'Unsplash', url: 'https://unsplash.com/license' };
const OFL: Licence = { name: 'Open Font License', url: 'https://openfontlicense.org/' };
const MIT: Licence = { name: 'MIT', url: 'https://opensource.org/license/mit' };
const ISC: Licence = { name: 'ISC', url: 'https://opensource.org/license/isc-license-txt' };
const APACHE: Licence = { name: 'Apache 2.0', url: 'https://www.apache.org/licenses/LICENSE-2.0' };

/** What you see in the tour. */
export const TOUR_CREDITS: Credit[] = [
  { title: 'Delta Icons', by: 'App icons in the demos, by Leif Niemczik and contributors', url: 'https://github.com/Delta-Icons/android', licence: CC_BY_NC_ND },
  { title: 'The lake', by: 'Wallpaper in the demos, by Matteo Minelli', url: 'https://unsplash.com/photos/hlnucYOsL-c', licence: UNSPLASH },
  { title: 'Jost', by: 'Leaf’s font, by the Jost Project Authors', url: 'https://github.com/indestructible-type', licence: OFL },
  { title: 'Lucide', by: 'Leaf’s own icons, by Lucide contributors', url: 'https://lucide.dev', licence: ISC },
];

/** Whose photos are on the phone in the LeafDesk clip (and beside the made-up chats). One photo each is linked. */
export const DEMO_PHOTOGRAPHERS: { name: string; url: string }[] = [
  { name: 'Paul Jarvis', url: 'https://unsplash.com/photos/6J--NXulQCs' },
  { name: 'Go Wild', url: 'https://unsplash.com/photos/V0yAek6BgGk' },
  { name: 'Isaak Dury', url: 'https://unsplash.com/photos/YhZbnxqtooM' },
  { name: 'Linh Nguyen', url: 'https://unsplash.com/photos/oFAVqfTSby8' },
  { name: 'müllermarc', url: 'https://unsplash.com/photos/k7bQqdUf954' },
  { name: 'Jerry Adney', url: 'https://unsplash.com/photos/_WiFMBRT7Aw' },
  { name: 'Justin Leibow', url: 'https://unsplash.com/photos/ZJsseAxEcqM' },
  { name: 'Anton Sulsky', url: 'https://unsplash.com/photos/fj0tFloTPGQ' },
  { name: 'Daniel Robert', url: 'https://unsplash.com/photos/MRxD-J9-4ps' },
  { name: 'Andrea Boldizsar', url: 'https://unsplash.com/photos/BwgKUh9tN84' },
  { name: 'Nicholas Swanson', url: 'https://unsplash.com/photos/SyBYM8R6VU4' },
  { name: 'Kenneth Thewissen', url: 'https://unsplash.com/photos/D76DklsG-5U' },
  { name: 'Christopher Sardegna', url: 'https://unsplash.com/photos/4f7r1LuPYj8' },
  { name: 'Angelina Odemchuk', url: 'https://unsplash.com/photos/lp0IFw6YqZg' },
  { name: 'Margaret Barley', url: 'https://unsplash.com/photos/Qo51KwK1dKg' },
  { name: 'Arvee Marie', url: 'https://unsplash.com/photos/YnfGtpt2gf4' },
  { name: 'Steven Spassov', url: 'https://unsplash.com/photos/tVIqMgGlAG0' },
  { name: 'Danka & Peter', url: 'https://unsplash.com/photos/tvicgTdh7Fg' },
  { name: 'Luke Chesser', url: 'https://unsplash.com/photos/KR2mdHJ5qMg' },
  { name: 'Ben Moore', url: 'https://unsplash.com/photos/pJILiyPdrXI' },
  { name: 'Florian Klauer', url: 'https://unsplash.com/photos/GG0jOrmwqtw' },
  { name: 'Ryan Mcguire', url: 'https://unsplash.com/photos/N-1XGL54pQg' },
  { name: 'Rula Sibai', url: 'https://unsplash.com/photos/-vq7mi4oF0s' },
  { name: 'Dietmar Becker', url: 'https://unsplash.com/photos/8Zt0xOOK4nI' },
];

/** Whose photos are offered as backgrounds. */
export const BACKGROUND_PHOTOGRAPHERS: string[] = [...new Set(PRESET_BACKGROUNDS.filter((b) => b.source === 'unsplash').map((b) => b.photographer))];

export const CREDITS: { title: string; items: Credit[] }[] = [
  {
    title: 'Fonts',
    items: [
      { title: 'Space Grotesk', by: 'The Space Grotesk Project Authors', url: 'https://github.com/floriankarsten/space-grotesk', licence: OFL },
      { title: 'Glacial Indifference', by: 'Alfredo Marco Pradil', url: 'https://openfontlicense.org/', licence: OFL },
      { title: 'Plus Jakarta Sans', by: 'The Plus Jakarta Sans Project Authors', url: 'https://github.com/tokotype/PlusJakartaSans', licence: OFL },
      { title: 'Lexend', by: 'The Lexend Project Authors', url: 'https://github.com/googlefonts/lexend', licence: OFL },
      { title: 'Source Serif 4', by: 'The Source Serif 4 Project Authors', url: 'https://github.com/adobe-fonts/source-serif', licence: OFL },
      { title: 'Fira Code', by: 'The Fira Code Project Authors', url: 'https://github.com/tonsky/FiraCode', licence: OFL },
      { title: 'Cascadia Code', by: 'Microsoft', url: 'https://github.com/microsoft/cascadia-code', licence: OFL },
      { title: 'Roboto', by: 'The Roboto Project Authors', url: 'https://github.com/googlefonts/roboto-3-classic', licence: OFL },
      { title: 'Roboto Mono', by: 'The Roboto Mono Project Authors', url: 'https://github.com/googlefonts/robotomono', licence: OFL },
      { title: 'Comic Neue', by: 'The Comic Neue Project Authors', url: 'https://github.com/crozynski/comicneue', licence: OFL },
    ],
  },
  {
    title: 'On the cards',
    items: [
      { title: 'Open-Meteo', by: 'Weather and air quality', url: 'https://open-meteo.com/', licence: CC_BY },
      { title: 'OpenStreetMap', by: 'Maps, places, routes and speed cameras, by OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright', licence: ODBL },
      { title: 'Photon and OSRM', by: 'Finding places, by komoot, and routes, by Project OSRM', url: 'https://photon.komoot.io/' },
      { title: 'TomTom', by: 'Traffic', url: 'https://www.tomtom.com/' },
      { title: 'Esri', by: 'Terrain on the flight map', url: 'https://www.esri.com/' },
      { title: 'adsb.lol and adsb.fi', by: 'Where planes are', url: 'https://www.adsb.lol/' },
      { title: 'TMDB', by: 'Films and shows. Leaf uses the TMDB API but isn’t endorsed or certified by TMDB', url: 'https://www.themoviedb.org/' },
      { title: 'Wikipedia', by: 'Articles, by Wikipedia contributors', url: 'https://www.wikipedia.org/', licence: CC_BY_SA },
      { title: 'Wiktionary', by: 'Dictionaries, by Wiktionary contributors, through kaikki.org', url: 'https://kaikki.org/', licence: CC_BY_SA },
      { title: 'LRCLIB, lyrics.ovh and Genius', by: 'Lyrics and songs', url: 'https://lrclib.net/' },
      { title: 'Frankfurter', by: 'Exchange rates', url: 'https://frankfurter.dev/' },
      { title: 'Yahoo Finance', by: 'Share prices', url: 'https://finance.yahoo.com/' },
      { title: 'ESPN', by: 'Scores and fixtures', url: 'https://www.espn.com/' },
      { title: 'YouTube and Google Maps', by: 'Videos, traffic and places, with your own key', url: 'https://developers.google.com/' },
      { title: 'DuckDuckGo and Tavily', by: 'Answers and web search', url: 'https://duckduckgo.com/' },
      { title: 'No as a Service', by: 'Reasons to say no, by hotheadhacker', url: 'https://github.com/hotheadhacker/no-as-a-service', licence: MIT },
    ],
  },
  {
    title: 'Under the hood',
    items: [
      { title: 'Phosphor', by: 'More icons, by Phosphor Icons', url: 'https://phosphoricons.com/', licence: MIT },
      { title: 'React Native', by: 'Meta and contributors', url: 'https://reactnative.dev/', licence: MIT },
      { title: 'Expo', by: '650 Industries and contributors', url: 'https://expo.dev/', licence: MIT },
      { title: 'Reanimated, Gesture Handler and Screens', by: 'Software Mansion', url: 'https://swmansion.com/', licence: MIT },
      { title: 'scrcpy', by: 'Your phone’s screen in LeafDesk, by Genymobile and Romain Vimont', url: 'https://github.com/Genymobile/scrcpy', licence: APACHE },
      { title: 'adb', by: 'How LeafDesk and Leaf Installer reach a phone, by the Android Open Source Project', url: 'https://developer.android.com/tools/adb', licence: APACHE },
      { title: 'Tauri', by: 'LeafDesk’s and Leaf Installer’s windows, by the Tauri contributors', url: 'https://tauri.app/', licence: MIT },
      { title: 'WinDrop', by: 'Showed how WiFi Direct behaves on Windows, by Skyblock127', url: 'https://github.com/Skyblock127/WinDrop', licence: MIT },
      { title: 'all-MiniLM-L6-v2', by: 'Taught Leaf Assistant’s model, by Sentence Transformers', url: 'https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2', licence: APACHE },
    ],
  },
];
