import { absent, later, nothing, now } from './none';

export default absent({
  setSmsCodes: nothing, getSmsCodes: now([]), hasNotificationAccess: later(false), getActiveNotifications: later([]), getPackagesWithNotifications: later([]),
  getLiveNotifications: later([]), openNotification: later(false), invokeNotificationAction: later(false), getMessageNotifications: later([]),
  replyToNotification: later(false), dismissNotification: later(false), getMediaSessions: later([]), getMediaNotifications: later([]),
  mediaCustomAction: later(false), mediaCommand: later(false),
});
