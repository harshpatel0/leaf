import type { RootCard, WidgetType } from '@/data/rootStore';
import type { WidgetDefinition } from '@/root/types';
import { androidWidget } from '@/root/widgets/AndroidWidget';
import { calculatorWidget } from '@/root/widgets/CalculatorWidget';
import { calendarWidget } from '@/root/widgets/CalendarWidget';
import { commuteWidget } from '@/root/widgets/CommuteWidget';
import { converterWidget } from '@/root/widgets/ConverterWidget';
import { flightWidget } from '@/root/widgets/FlightWidget';
import { mediaWidget } from '@/root/widgets/MediaWidget';
import { newsWidget } from '@/root/widgets/NewsWidget';
import { noWidget } from '@/root/widgets/NoWidget';
import { sportsWidget } from '@/root/widgets/SportsWidget';
import { stocksWidget } from '@/root/widgets/StocksWidget';
import { notesWidget } from '@/root/widgets/NotesWidget';
import { popcornWidget } from '@/root/widgets/PopcornWidget';
import { googleWidget, youtubeWidget } from '@/root/widgets/QuickSearchWidget';
import { stopwatchWidget } from '@/root/widgets/StopwatchWidget';
import { timerWidget } from '@/root/widgets/TimerWidget';
import { trafficWidget } from '@/root/widgets/TrafficWidget';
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
  timer: timerWidget,
  stopwatch: stopwatchWidget,
  converter: converterWidget,
  calculator: calculatorWidget,
  worldtime: worldTimeWidget,
  calendar: calendarWidget,
  news: newsWidget,
  commute: commuteWidget,
  traffic: trafficWidget,
  popcorn: popcornWidget,
  no: noWidget,
  stocks: stocksWidget,
  sports: sportsWidget,
  android: androidWidget,
};

/** Chip row and Add widget order. */
export const WIDGET_ORDER: WidgetType[] = [
  'weather',
  'calendar',
  'media',
  'news',
  'popcorn',
  'no',
  'stocks',
  'sports',
  'notes',
  'todo',
  'timer',
  'stopwatch',
  'calculator',
  'converter',
  'flight',
  'commute',
  'traffic',
  'worldtime',
  'google',
  'youtube',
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
