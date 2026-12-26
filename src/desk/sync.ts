import { hearDoing, hearMoving, setConnected } from '@/desk/activity';
import type { Asker, DeskFeature, Send } from '@/desk/feature';
import { FEATURES } from '@/desk/features';
import type { DeskPermission, FromDesk } from '@/desk/format';
import { watchAsking } from '@/desk/asking';
import { useDeskStore } from '@/desk/store';
import { checkDeskCable, checkDeskNearby, deskStatus, onDeskDoing, onDeskMessage, onDeskMoving, onDeskStatus, sendToDesk, type DeskMessage, type DeskStatus } from '@/native/desk';

/** Each connected computer, and for each feature it may use, what sends it anything it lacks. */
const computers = new Map<string, Map<DeskFeature, () => void>>();
/** Features at work, and how to stop them. */
const watching = new Map<DeskFeature, () => void>();
let queued = false;

const mayOf = (id: string): DeskPermission[] => useDeskStore.getState().computers.find((c) => c.id === id)?.may ?? [];

const allowed = (id: string, { permission }: DeskFeature): boolean => !permission || mayOf(id).includes(permission);

const sendTo = (id: string): Send => (message) => sendToDesk(id, JSON.stringify(message));

const flush = () => computers.forEach((joined) => joined.forEach((tell) => tell()));

/** Several changes in one go are one message. A microtask, not a timer: Android pauses those while Leaf is behind another app. */
function flushSoon() {
  if (queued || computers.size === 0) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    flush();
  });
}

/** Starts and stops features to fit who is connected and what they may do. */
function arrange() {
  for (const feature of FEATURES) {
    let used = false;
    for (const [id, joined] of computers) {
      if (!allowed(id, feature)) {
        joined.delete(feature);
        continue;
      }
      used = true;
      if (feature.join && !joined.has(feature)) joined.set(feature, feature.join(sendTo(id), () => mayOf(id)));
    }
    if (used && feature.watch && !watching.has(feature)) watching.set(feature, feature.watch(flushSoon));
    if (!used) {
      watching.get(feature)?.();
      watching.delete(feature);
    }
  }
  flush();
}

function setStatus(status: DeskStatus) {
  useDeskStore.setState(status);
  const connected = new Set(status.computers.filter((c) => c.connected).map((c) => c.id));
  for (const id of computers.keys()) if (!connected.has(id)) computers.delete(id);
  for (const id of connected) if (!computers.has(id)) computers.set(id, new Map());
  setConnected([...connected]);
  arrange();
}

function hear({ computer, json }: DeskMessage) {
  let message: FromDesk | null;
  try {
    message = JSON.parse(json) as FromDesk | null;
  } catch {
    return;
  }
  if (!message || !computers.has(computer)) return;
  if (message.t === 'refresh') {
    // It has just started, or lost its place: everything again.
    computers.set(computer, new Map());
    return arrange();
  }
  const asker: Asker = { id: computer, send: sendTo(computer), flush, may: mayOf(computer) };
  for (const feature of FEATURES) {
    const handlers = allowed(computer, feature) ? feature.hear : feature.refuse;
    // Each handler takes its own kind of message, which is the one looked up here.
    (handlers?.[message.t] as ((said: FromDesk, asker: Asker) => void) | undefined)?.(message, asker);
  }
}

let started = false;

/** Keeps connected computers up to date. Costs nothing while there are none; the server itself is off until asked for. */
export function startDeskSync(): void {
  if (started) return;
  started = true;
  onDeskStatus(setStatus);
  onDeskMessage(hear);
  onDeskDoing(hearDoing);
  onDeskMoving(hearMoving);
  watchAsking();
  setStatus(deskStatus());
  const { nearby, cable } = useDeskStore.getState();
  if (nearby) checkDeskNearby();
  if (cable) checkDeskCable();
}
