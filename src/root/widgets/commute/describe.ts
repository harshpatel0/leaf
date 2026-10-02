import { stationIndex, trainDirection, trainWhere } from '@/root/widgets/commute/railGeometry';
import type { TrainStop, Upcoming } from '@/root/widgets/commute/store';
import type { StopTimetable } from '@/native/transit';
import { stationLabel } from '@/root/widgets/commute/trains';
import { formatClock } from '@/utils/formatTime';

/**
 * Where a train is now, in words: "Now at Grant Street · 1 stop away", or
 * "Leaves Yanchep at 21:40" before it's started. From its live time at your
 * station and the timetable's running times.
 */
export function whereText(stop: TrainStop, row: Upcoming, now: number): string | null {
  const here = stationIndex(stop.line, stop.station);
  const dir = row.train ? trainDirection(stop.line, here, row.train.destination) : null;
  if (!dir) return null;
  const where = trainWhere(stop.line, here, dir, (row.time - now) / 1000);
  if (!where) return null;
  const away = where.stopsAway === 1 ? '1 stop away' : `${where.stopsAway} stops away`;
  // How long until it gets to your station (it leaves again straight away).
  const minutes = Math.max(1, Math.ceil((row.time - now) / 60_000));
  const reaches = `at ${stationLabel(stop.station)} in ${minutes} min`;
  switch (where.kind) {
    case 'at':
      return where.stopsAway === 0 ? `At ${stationLabel(stop.station)} now` : `Now at ${stationLabel(where.station)} · ${away} · ${reaches}`;
    case 'between':
      return `Now between ${stationLabel(where.from)} and ${stationLabel(where.to)} · ${away} · ${reaches}`;
    case 'start':
      return `Leaves ${stationLabel(where.station)} at ${formatClock(now + where.leavesInS * 1000)} · ${reaches}`;
  }
}

/**
 * How a bus is running, for the card: tracked buses against the timetable ("On time", "3 min late"), a timetable bus
 * shifted by lateness seen on the route ("~2 min late"), else plain "Timetable". `bad` marks anything off the timetable.
 */
export function busStatus(row: Upcoming): { text: string; bad: boolean } | null {
  const minutes = row.scheduled == null ? 0 : Math.round((row.time - row.scheduled) / 60_000);
  const guess = row.live ? '' : '~';
  // On the timetable and on time there's nothing to say: the row's source icon already tells it.
  if (minutes === 0) return row.live ? { text: 'On time', bad: false } : null;
  return { text: `${guess}${Math.abs(minutes)} min ${minutes > 0 ? 'late' : 'early'}`, bad: true };
}

/**
 * Where a bus is now, in words, from the stops it passes on the way in and the timetable's running times:
 * "Between Kent St and Smith Rd · 3 stops away". Null when the stop has no way-in path for the route.
 */
export function busWhereText(table: StopTimetable, row: Upcoming, now: number): string | null {
  const route = table.approach?.find((r) => r.route === row.route && r.headsign === row.destination) ?? table.approach?.find((r) => r.route === row.route);
  if (!route) return null;
  const leavesIn = (row.time - now) / 1000;
  const minutes = Math.max(1, Math.ceil(leavesIn / 60));
  const points = route.points;
  if (points.length <= 1) return leavesIn <= 0 ? 'Leaving this stop now' : `Starts at this stop · leaves in ${minutes} min`;
  const away = leavesIn - (route.dwell ?? 0);
  if (away <= 0) return 'At this stop now';
  if (away > points[0][2]) return `More than ${Math.round(points[0][2] / 60)} min away`;
  for (let i = 0; i < points.length - 1; i++) {
    if (away <= points[i][2] && away >= points[i + 1][2]) {
      const stopsAway = points.length - 1 - i;
      const name = (n: string) => n.replace(/\s*\n\s*/g, ' ');
      return `Between ${name(points[i][3])} and ${name(points[i + 1][3])} · ${stopsAway === 1 ? 'next stop is yours' : `${stopsAway} stops away`}`;
    }
  }
  return null;
}
