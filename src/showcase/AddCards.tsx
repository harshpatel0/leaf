import { CalendarClock, CalendarDays, CloudSun, Hourglass, ListChecks, NotebookPen, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Camera, WHOLE, type Shot } from '@/showcase/Camera';
import { DEMO_LOOK, Glass, PHONE, useLook } from '@/showcase/look';
import { MiniPhone } from '@/showcase/MiniPhone';
import { Appear, Bar, BAR_Y, Finger, POP, StatusBar, T, useSteps } from '@/showcase/parts';
import { RootCard, Tasks, UsageBars } from '@/showcase/scenes';

/** The cards a small phone can add: real ones, which need no key or account to be useful. */
export type AddableCard = 'weather' | 'todo' | 'calendar' | 'notes' | 'screentime' | 'countdown';
export const ADDABLE: AddableCard[] = ['weather', 'todo', 'calendar', 'notes', 'screentime', 'countdown'];

const CARDS: Record<AddableCard, { chip: string; Icon: LucideIcon; height: number }> = {
  weather: { chip: 'Weather', Icon: CloudSun, height: 92 },
  todo: { chip: 'To do', Icon: ListChecks, height: 152 },
  calendar: { chip: 'Calendar', Icon: CalendarDays, height: 92 },
  notes: { chip: 'Notes', Icon: NotebookPen, height: 92 },
  screentime: { chip: 'Screen time', Icon: Hourglass, height: 140 },
  countdown: { chip: 'Countdown', Icon: CalendarClock, height: 92 },
};

const CHIPS_Y = BAR_Y - 46;
/** Where the newest card's foot rests: just above the chips, as on Root. */
const FLOOR = CHIPS_Y - 14;
const GAP = 12;

function CardOf({ type, y }: { type: AddableCard; y: number }) {
  const { height } = CARDS[type];
  switch (type) {
    case 'weather':
      return <RootCard y={y} height={height} title="Today" value="24°" detail="Perth, sunny" />;
    case 'todo':
      return (
        <RootCard y={y} height={height} title="To do" Icon={ListChecks}>
          <Tasks done={0} />
        </RootCard>
      );
    case 'calendar':
      return <RootCard y={y} height={height} title="Calendar" Icon={CalendarDays} detail="Dentist at 3 pm" />;
    case 'notes':
      return <RootCard y={y} height={height} title="Notes" Icon={NotebookPen} detail="Gift ideas for Mum" />;
    case 'screentime':
      return (
        <RootCard y={y} height={height} title="Screen time" value="2h 31m">
          <UsageBars />
        </RootCard>
      );
    case 'countdown':
      return <RootCard y={y} height={height} title="Holiday" value="12 days" detail="Friday week" />;
  }
}

/** Root with these cards on it, oldest first. One that's just been added springs up from its chip, and the rest make room. */
export function CardsScene({ cards, children }: { cards: readonly AddableCard[]; children?: React.ReactNode }) {
  const { colors } = useLook();
  const spots = new Map<AddableCard, number>();
  let foot = FLOOR;
  for (const type of [...cards].reverse()) {
    foot -= CARDS[type].height;
    spots.set(type, foot);
    foot -= GAP;
  }
  return (
    <>
      <Appear on={cards.length === 0} style={styles.empty}>
        <T size={15} onPage>
          Nothing here yet
        </T>
      </Appear>
      {ADDABLE.map((type) => (
        <Appear key={type} on={spots.has(type)} dy={70} spring={POP} style={StyleSheet.absoluteFill}>
          <CardOf type={type} y={spots.get(type) ?? FLOOR - CARDS[type].height} />
        </Appear>
      ))}
      <StatusBar />
      <View style={styles.chips}>
        {ADDABLE.map((type, i) => {
          const { chip, Icon } = CARDS[type];
          return (
            <Glass key={type} radius={17} x={10 + i * 100} y={CHIPS_Y} style={styles.chip}>
              <View style={[styles.chipIcon, { backgroundColor: colors.text }]}>
                <Icon size={13} color={colors.backgroundSolid} />
              </View>
              <T size={12.5}>{chip}</T>
            </Glass>
          );
        })}
      </View>
      <Bar hint="Tap to type a command" />
      {children}
    </>
  );
}

const STEPS = [1100, 900, 240, 1500, 240, 1500, 240, 2600] as const;
/** About the middle of the first three chips, whichever font they're in. */
const CHIP_X = [55, 145, 235];
/** Close enough to read the chips, with room above them for the cards to land in. It stays put while they do. */
const CLOSE: Shot = { x: 0.5, y: 0.8, zoom: 1.3 };

/** Adding cards from the row above Root's search bar, one tap each. Fills the view it's given. */
export function AddCardsDemo({ playing, viewWidth, viewHeight }: { playing: boolean; viewWidth: number; viewHeight: number }) {
  const step = useSteps(STEPS, playing);
  const added = step < 3 ? 0 : step < 5 ? 1 : step < 7 ? 2 : 3;
  const pressing = step === 2 || step === 4 || step === 6;
  const room = viewWidth - 28;
  const height = Math.min(viewHeight - 16, ((room - 24) * PHONE.height) / PHONE.width);
  const width = (height * PHONE.width) / PHONE.height;
  const shot = step === 0 || step === 7 ? WHOLE : { ...CLOSE, zoom: Math.min(CLOSE.zoom, (room / width) * 1.02) };
  return (
    <View style={{ width: viewWidth, alignItems: 'center' }} accessible accessibilityLabel="Tapping Weather, To do and Calendar above the search bar, and each card landing on Root">
      <Camera shot={shot} width={width} height={height} viewWidth={room} viewHeight={viewHeight} edge="round">
        <MiniPhone width={width} look={DEMO_LOOK}>
          <CardsScene cards={ADDABLE.slice(0, added)}>
            <Finger x={CHIP_X[Math.min(added, 2)]} y={CHIPS_Y + 17} down={pressing} shown={step > 0 && step < 7} />
          </CardsScene>
        </MiniPhone>
      </Camera>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { position: 'absolute', left: 0, right: 0, top: 380, alignItems: 'center' },
  chips: { position: 'absolute', left: 10, top: CHIPS_Y, flexDirection: 'row', gap: 7 },
  chip: { height: 34, flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 5, paddingRight: 13 },
  chipIcon: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
