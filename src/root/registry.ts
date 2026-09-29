import type { WidgetType } from '@/data/rootStore';
import type { WidgetDefinition } from '@/root/types';
import { androidWidget } from '@/root/widgets/AndroidWidget';
import { calculatorWidget } from '@/root/widgets/CalculatorWidget';
import { calendarWidget } from '@/root/widgets/CalendarWidget';
import { commuteWidget } from '@/root/widgets/CommuteWidget';
import { converterWidget } from '@/root/widgets/ConverterWidget';
import { flightWidget } from '@/root/widgets/FlightWidget';
import { mediaWidget } from '@/root/widgets/MediaWidget';
import { newsWidget } from '@/root/widgets/NewsWidget';
import { sportsWidget } from '@/root/widgets/SportsWidget';
import { stocksWidget } from '@/root/widgets/StocksWidget';
import { notesWidget } from '@/root/widgets/NotesWidget';
import { googleWidget, youtubeWidget } from '@/root/widgets/QuickSearchWidget';
import { stopwatchWidget } from '@/root/widgets/StopwatchWidget';
import { timerWidget } from '@/root/widgets/TimerWidget';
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
  'worldtime',
  'google',
  'youtube',
];
