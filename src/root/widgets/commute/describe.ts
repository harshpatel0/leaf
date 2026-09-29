import { stationIndex, trainDirection, trainWhere } from '@/root/widgets/commute/railGeometry';
import type { TrainStop, Upcoming } from '@/root/widgets/commute/store';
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
