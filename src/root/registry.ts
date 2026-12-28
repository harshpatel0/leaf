import { useMemo } from 'react';

import { useRootStore, type RootCard, type WidgetType } from '@/data/rootStore';
import type { WidgetDefinition } from '@/root/types';
import { androidWidget } from '@/root/widgets/AndroidWidget';
import { calculatorWidget } from '@/root/widgets/CalculatorWidget';
import { calendarWidget } from '@/root/widgets/CalendarWidget';
import { converterWidget } from '@/root/widgets/ConverterWidget';
import { dictionaryWidget } from '@/root/widgets/DictionaryWidget';
import { flightWidget } from '@/root/widgets/FlightWidget';
import { gpsWidget } from '@/root/widgets/GpsWidget';
import { messageRemindersWidget } from '@/root/widgets/MessageRemindersWidget';
import { mediaWidget } from '@/root/widgets/MediaWidget';
import { newsWidget } from '@/root/widgets/NewsWidget';
import { noWidget } from '@/root/widgets/NoWidget';
import { appCardWidget, packCardWidget, remoteWidget } from '@/root/widgets/RemoteWidget';
import { screenTimeWidget } from '@/root/widgets/ScreenTimeWidget';
import { sportsWidget } from '@/root/widgets/SportsWidget';
import { stocksWidget } from '@/root/widgets/StocksWidget';
import { notesWidget } from '@/root/widgets/NotesWidget';
import { pocketWidget } from '@/root/widgets/PocketWidget';
import { popcornWidget } from '@/root/widgets/PopcornWidget';
import { googleWidget, youtubeWidget } from '@/root/widgets/QuickSearchWidget';
import { countdownWidget } from '@/root/widgets/CountdownWidget';
import { duckDuckGoWidget } from '@/root/widgets/DuckDuckGoWidget';
import { webSearchWidget } from '@/root/widgets/WebSearchWidget';
import { wikipediaWidget } from '@/root/widgets/WikipediaWidget';
import { stopwatchWidget } from '@/root/widgets/StopwatchWidget';
import { timerWidget } from '@/root/widgets/TimerWidget';
import { trafficWidget } from '@/root/widgets/TrafficWidget';
import { transTrackWidget } from '@/root/widgets/TransTrackWidget';
import { todoWidget } from '@/root/widgets/TodoWidget';
import { weatherWidget } from '@/root/widgets/WeatherWidget';
import { worldTimeWidget } from '@/root/widgets/WorldTimeWidget';

/** Every Canopy widget. Add a widget = write its definition + list it here. */
export const WIDGETS: Record<WidgetType, WidgetDefinition> = {
  weather: weatherWidget,
  notes: notesWidget,
  todo: todoWidget,
  google: googleWidget,
  youtube: youtubeWidget,
  media: mediaWidget,
  flight: flightWidget,
  gps: gpsWidget,
  timer: timerWidget,
  stopwatch: stopwatchWidget,
  converter: converterWidget,
  calculator: calculatorWidget,
  worldtime: worldTimeWidget,
  calendar: calendarWidget,
  news: newsWidget,
  transtrack: transTrackWidget,
  traffic: trafficWidget,
  popcorn: popcornWidget,
  no: noWidget,
  stocks: stocksWidget,
  sports: sportsWidget,
  screentime: screenTimeWidget,
  countdown: countdownWidget,
  duckduckgo: duckDuckGoWidget,
  wikipedia: wikipediaWidget,
  dictionary: dictionaryWidget,
  websearch: webSearchWidget,
  remote: remoteWidget,
  app: appCardWidget,
  pack: packCardWidget,
  android: androidWidget,
  messagereminders: messageRemindersWidget,
  pocket: pocketWidget,
};

/** Chip row and Add widget order. */
export const WIDGET_ORDER: WidgetType[] = [
  'weather',
  'gps',
  'calendar',
  'media',
  'news',
  'popcorn',
  'no',
  'stocks',
  'sports',
  'notes',
  'pocket',
  'todo',
  'countdown',
  'screentime',
  'timer',
  'stopwatch',
  'calculator',
  'converter',
  'flight',
  'transtrack',
  'traffic',
  'worldtime',
  'google',
  'youtube',
  'duckduckgo',
  'wikipedia',
  'dictionary',
  'websearch',
];

/** What you've called a card, if anything (Settings → Name). */
export function cardName(card: RootCard): string {
  const name = (card.data as { name?: unknown }).name;
  return typeof name === 'string' ? name.trim() : '';
}

/** A card's title: the name you gave it, else its widget's own ("Weather", "Claremont → Perth"). */
export function cardTitle(card: RootCard): string {
  return cardName(card) || WIDGETS[card.type].title(card);
}

/** The title it would have without a name - the Name field's placeholder. */
export function defaultCardTitle(card: RootCard): string {
  return WIDGETS[card.type].title({ ...card, data: { ...card.data, name: undefined } });
}

/** Whether a widget type is switched on (Leaf → Cards). Outside React. */
export function isWidgetEnabled(type: WidgetType): boolean {
  return !useRootStore.getState().disabledWidgets.includes(type);
}

/** The widget types switched on, in chip order - what the chip row, Add widget and search offer. */
export function useEnabledWidgets(): WidgetType[] {
  const disabled = useRootStore((state) => state.disabledWidgets);
  return useMemo(() => WIDGET_ORDER.filter((type) => !disabled.includes(type)), [disabled]);
}
