import { TrainFront } from 'lucide-react-native';
import { type RootCard } from '@/data/rootStore';
import type { WidgetDefinition } from '@/root/types';
import { journeyTitle, stopTitle, upcomingFor, useCommuteStore, visibleStops, type CommuteData } from '@/root/widgets/commute/store';
import { CommuteBody } from '@/root/widgets/commute/ui/Board';
import { CommuteSettings } from '@/root/widgets/commute/ui/Settings';
import { CommutePinned } from '@/root/widgets/commute/ui/Pinned';

function summary(card: RootCard): string {
  const data = card.data as CommuteData;
  const stop = visibleStops(data)[0];
  if (!stop) return 'Add a station or stop';
  const named = data.name?.trim() ? `${data.name.trim()} · ` : '';
  const now = Date.now();
  const next = upcomingFor(stop, useCommuteStore.getState(), now, 1)[0];
  if (!next) return `${named}${stopTitle(stop)}`;
  const minutes = Math.max(0, Math.ceil((next.time - now) / 60_000));
  return `${named}${stopTitle(stop)} → ${next.destination} · ${next.kind === 'bus' ? '~' : ''}${minutes} min`;
}

export const commuteWidget: WidgetDefinition = {
  polls: true,
  type: 'commute',
  name: 'TransTrack',
  Icon: TrainFront,
  // Each card is a journey, named in its settings.
  title: (card: RootCard) => journeyTitle(card.data as CommuteData),
  Body: CommuteBody,
  Settings: CommuteSettings,
  Pinned: CommutePinned,
  summary,
};
