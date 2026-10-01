import * as Notifications from 'expo-notifications';

const CHANNEL_ID = 'canopy-timers';
let channelReady = false;

// Show timer alerts even while Canopy is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

async function ensureChannel(): Promise<void> {
  if (channelReady) return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Timers',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 400, 200, 400],
    // No `sound`: the channel then uses the phone's default notification sound
    // ('default' here is read as a custom sound file named "default", which doesn't exist).
  });
  channelReady = true;
}

/** Asks for notification permission the first time a timer starts. Resolves whether it's granted. */
async function ensurePermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

/** The same, for Leaf's own live notifications. Never throws. */
export async function ensureNotificationPermission(): Promise<boolean> {
  try {
    return await ensurePermission();
  } catch {
    return false;
  }
}

/**
 * Schedules the "time's up" alert with the system, so it fires even when
 * Canopy isn't open. Returns its id (to cancel on pause / reset), or null if
 * notifications aren't allowed.
 */
export async function scheduleTimerAlarm(endsAt: number, label: string): Promise<string | null> {
  try {
    if (!(await ensurePermission())) return null;
    await ensureChannel();
    return await Notifications.scheduleNotificationAsync({
      content: { title: label || 'Timer', body: 'Time’s up', sound: 'default' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: endsAt, channelId: CHANNEL_ID },
    });
  } catch {
    return null;
  }
}

const FLIGHTS_CHANNEL_ID = 'canopy-flights';
let flightsChannelReady = false;

/** Posts a notification right now - e.g. a checked-in flight taking off. */
export async function notifyNow(title: string, body: string): Promise<void> {
  try {
    if (!(await ensurePermission())) return;
    if (!flightsChannelReady) {
      await Notifications.setNotificationChannelAsync(FLIGHTS_CHANNEL_ID, {
        name: 'Flights',
        importance: Notifications.AndroidImportance.HIGH,
      });
      flightsChannelReady = true;
    }
    await Notifications.scheduleNotificationAsync({
      content: { title, body },
      trigger: { channelId: FLIGHTS_CHANNEL_ID },
    });
  } catch {
    // Notifications off - the card still shows it.
  }
}

const REMINDERS_CHANNEL_ID = 'canopy-reminders';
let remindersChannelReady = false;

/** Schedules a reminder with the system, so it rings when it's due even if Leaf isn't open. Returns its id, or null. */
export async function scheduleReminderAlarm(at: number, text: string): Promise<string | null> {
  try {
    if (at <= Date.now() || !(await ensurePermission())) return null;
    if (!remindersChannelReady) {
      await Notifications.setNotificationChannelAsync(REMINDERS_CHANNEL_ID, {
        name: 'Reminders',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 300, 150, 300],
      });
      remindersChannelReady = true;
    }
    return await Notifications.scheduleNotificationAsync({
      content: { title: 'Reminder', body: text, sound: 'default' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: REMINDERS_CHANNEL_ID },
    });
  } catch {
    return null;
  }
}

export async function cancelTimerAlarm(id: string | null | undefined): Promise<void> {
  if (!id) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {
    // Already fired or gone.
  }
}
