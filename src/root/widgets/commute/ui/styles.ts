import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  gap: {
    gap: 10,
  },
  boardButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  ride: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  strip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 8,
  },
  stripLine: {
    flex: 1,
    minWidth: 12,
    marginTop: 2,
  },
  stripNode: {
    alignItems: 'center',
    maxWidth: 72,
    gap: 3,
  },
  stripDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  stripLabel: {
    fontSize: 10,
  },
  rideText: {
    flex: 1,
    gap: 1,
  },
  rideTitle: {
    fontSize: 15,
  },
  rideSub: {
    fontSize: 12,
    opacity: 0.85,
  },
  empty: {
    fontSize: 14,
  },
  more: {
    fontSize: 12,
  },
  alerts: {
    gap: 6,
  },
  alertRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  alertText: {
    flex: 1,
  },
  alertTitle: {
    fontSize: 13,
  },
  alertSub: {
    fontSize: 11,
  },
  stop: {
    gap: 6,
  },
  tabs: {
    gap: 6,
    paddingRight: 4,
  },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    maxWidth: 200,
  },
  tabText: {
    fontSize: 13,
  },
  fresh: {
    fontSize: 10,
    marginBottom: -2,
  },
  stopHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stopTitle: {
    flexShrink: 1,
  },
  stopName: {
    fontSize: 15,
    flexShrink: 1,
  },
  stopStand: {
    fontSize: 11,
  },
  stopSub: {
    fontSize: 12,
    flexShrink: 1,
  },
  loading: {
    alignSelf: 'flex-start',
    marginVertical: 6,
  },
  note: {
    fontSize: 13,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 36,
  },
  cancelled: {
    opacity: 0.55,
  },
  // Fixed: "4 min", "22:45" and "~12 min" all line their text up.
  rowTime: {
    width: 118,
  },
  columnCaption: {
    fontSize: 10,
    letterSpacing: 0.8,
    marginBottom: -2,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  caption: {
    fontSize: 11,
    marginTop: 4,
  },
  rowText: {
    flex: 1,
    gap: 1,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  routePill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  routeText: {
    fontSize: 12,
  },
  destination: {
    fontSize: 14,
    flexShrink: 1,
  },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 'auto',
  },
  source: {
    opacity: 0.9,
  },
  status: {
    fontSize: 11,
  },
  struck: {
    textDecorationLine: 'line-through',
  },
  detail: {
    fontSize: 12,
  },
  grip: {
    width: 28,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  buttonLabel: {
    fontSize: 13,
  },
  picker: {
    gap: 4,
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
    paddingVertical: 4,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    paddingHorizontal: 14,
    marginTop: 4,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  resultCode: {
    fontSize: 13,
    minWidth: 46,
  },
  resultName: {
    flex: 1,
    fontSize: 14,
  },
  section: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 54,
  },
  sectionTitles: {
    flexShrink: 1,
    gap: 2,
  },
  sectionTitle: {
    fontSize: 16,
  },
  sectionSummary: {
    fontSize: 12,
  },
  sectionBody: {
    paddingBottom: 6,
  },
  attribution: {
    fontSize: 11,
    lineHeight: 15,
    paddingTop: 10,
  },
  pinned: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 14,
    paddingRight: 10,
    paddingVertical: 10,
    marginHorizontal: 4,
  },
  // Settings → Slim pinned cards.
  pinnedSlim: {
    paddingVertical: 5,
    paddingLeft: 12,
    paddingRight: 8,
  },
  pinnedMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stopLive: {
    marginLeft: 'auto',
  },
  pinnedText: {
    flex: 1,
  },
  pinnedName: {
    fontSize: 14,
  },
});
