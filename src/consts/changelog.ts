/**
 * What changed in each version of Leaf - shown in the app (Settings → What's new, and once after an
 * update) and on the builds page. Newest first. Every release adds its entry here before the version
 * is bumped in app.json / package.json.
 *
 * Plain data with no imports, so the builds server can read it too.
 */
export type ChangeKind = 'new' | 'improved' | 'fixed' | 'removed';

export interface Change {
  kind: ChangeKind;
  text: string;
}

export interface Release {
  version: string;
  /** "YYYY-MM-DD". */
  date: string;
  changes: Change[];
}

export const CHANGELOG: Release[] = [
  {
    version: '2.0.0',
    date: '2026-12-26',
    changes: [
      { kind: 'new', text: 'A new welcome: see what Leaf does, try Leaf Assistant, add some cards, then make it yours with a small phone that shows each choice as you make it. Settings → About Leaf → Take the tour.' },
      { kind: 'new', text: 'Coming from an older version? Leaf and LeafDesk both offer to show you around.' },
      { kind: 'new', text: 'Settings show you what they do. A small phone at the top acts out each one, in your own colours, font and icons.' },
      { kind: 'new', text: 'LeafDesk in At a Glance: which computer is connected, files on their way, text you copied on it, and what it last did. Switch it off in Settings → At a Glance.' },
      { kind: 'new', text: 'LeafDesk: a tour of its own when you first open it, and again from LeafDesk settings.' },
      { kind: 'new', text: 'Both tours show your phone’s apps on your computer: several at once, each in its own window.' },
      { kind: 'new', text: 'Credits for the icons, photos, fonts and services Leaf uses, at the end of the tour and in Settings → About Leaf.' },
      { kind: 'improved', text: 'LeafDesk and Digital Wellbeing have their own places in Settings, and each computer you pair has its own page. LeafDesk’s settings play recordings of what they do.' },
      { kind: 'improved', text: 'Digital Wellbeing: a calmer screen when an app is paused, over your own background.' },
      { kind: 'new', text: 'LeafDesk: notifications on your computer show who they’re from, with their buttons and replies.' },
      { kind: 'new', text: 'LeafDesk: Leaf on your computer. Use your cards and pinned cards, see At a Glance, and answer notifications there. It’s off until you pair a computer in Settings → LeafDesk.' },
      { kind: 'new', text: 'LeafDesk: look through your phone’s photos, videos and files, copy them either way, and share what you copy. You choose what each computer may do.' },
      { kind: 'new', text: 'LeafDesk: see and use your phone’s screen, open its apps, or have a desktop beside it. This needs USB debugging.' },
      { kind: 'new', text: 'LeafDesk: pair once, over WiFi or a USB cable, and it uses the best way there is: cable, then WiFi, then Bluetooth for small things. What Leaf sends it is encrypted.' },
      { kind: 'new', text: 'LeafDesk: with no WiFi, WiFi Direct opens by itself for photos, copying files and your phone’s screen, and closes when you’re done. It needs a Windows computer that has it.' },
      { kind: 'improved', text: 'LeafDesk: look through your phone’s folders over Bluetooth.' },
      { kind: 'improved', text: 'LeafDesk: Bluetooth has its own switch in LeafDesk settings, which says how it’s going and what’s in the way.' },
      { kind: 'new', text: 'LeafDesk: open an app in a window of its own. It changes its layout as you resize the window, and your phone’s own screen stays on.' },
      { kind: 'new', text: 'LeafDesk: ask for Windows Hello each time you open a phone app in its own window. Nothing of it is shown until then. It’s off until you turn it on in LeafDesk settings.' },
      { kind: 'new', text: 'LeafDesk: your phone’s apps have an icon of their own by the clock. It opens a small Leaf with your pinned apps, drawers and a search, and each app you pick opens in its own window. You can switch it off in LeafDesk’s settings.' },
      { kind: 'new', text: 'LeafDesk: on Windows, your phone’s apps have a button in the taskbar too. Pin it, and it opens them even when LeafDesk isn’t running.' },
      { kind: 'new', text: 'LeafDesk: copy a picture or take a screenshot on your computer and it’s on your phone’s clipboard too, if you share it. Ctrl+V pastes it into apps you have open from your phone, where the app takes pictures. It needs WiFi or a cable.' },
      { kind: 'fixed', text: 'LeafDesk: typing in an app no longer resizes its window after you’ve maximised it, shortcuts don’t get stuck, and ones with the Windows key stay on your computer.' },
      { kind: 'new', text: 'LeafDesk: right-click a notification to open it on your phone, or open its app in a window of its own, on your phone’s screen or on your Android Desktop.' },
      { kind: 'new', text: 'The Media card shows what’s playing on your computer too, with its controls, while LeafDesk is connected. Open the card and tap a source along the top when there’s more than one. You can switch it off in LeafDesk settings.' },
      { kind: 'new', text: 'TransTrack card: your journeys are along the top, so you can tap to another one.' },
      { kind: 'fixed', text: 'Screen time and app limits only count what’s on your phone’s own screen while it’s unlocked. Apps left open in a LeafDesk window no longer add hours.' },
      { kind: 'improved', text: 'LeafDesk: your apps and their icons stay on your computer, encrypted, so they’re there at once over Bluetooth.' },
      { kind: 'fixed', text: 'LeafDesk: Bluetooth stays connected when some of what’s sent goes missing, and WiFi Direct finds your computer and connects in a new way, with both staying on their own WiFi.' },
      { kind: 'fixed', text: 'LeafDesk: a screenshot you take on your phone is offered straight away, every time.' },
      { kind: 'new', text: 'Leaf Installer: a small app for your computer that puts Leaf on a phone, by cable or WiFi.' },
      { kind: 'new', text: 'LeafDesk: delete photos, and find the ones you have more than once.' },
      { kind: 'new', text: 'LeafDesk: press something in At a Glance to open it right there. A screenshot you’ve just taken is offered for copying, which you can switch off in Settings → LeafDesk.' },
      { kind: 'new', text: 'LeafDesk: export notes as Markdown or PDF straight to your computer.' },
      { kind: 'new', text: 'Your own photo as a background: set it as your Home screen or Lock screen wallpaper too.' },
      { kind: 'new', text: 'Once a computer is paired, turn LeafDesk on or off from the Leaf menu.' },
      { kind: 'new', text: 'Search when adding a card.' },
      { kind: 'new', text: 'App cards: uninstall an app from where you trust it. Its cards go with it.' },
      { kind: 'improved', text: 'Converter: many more currencies to choose from, with the popular ones first.' },
      { kind: 'fixed', text: 'Leaf Assistant: a question asked while you’re offline answers itself once you’re back online, or tap Try again.' },
      { kind: 'fixed', text: 'Leaf Assistant tells you about a movie or show when you look one up, and says so when something didn’t work.' },
      { kind: 'improved', text: 'LeafDesk: drag the side of a full screen card to make it wider.' },
      { kind: 'fixed', text: 'LeafDesk: pinned folders and shortcuts all show, and folders open the way you’ve chosen in Settings → Home & Tiles.' },
      { kind: 'improved', text: 'LeafDesk: right-click wherever you’d hold on your phone, and Ctrl+C copies a photo.' },
      { kind: 'improved', text: 'LeafDesk: backgrounds from Unsplash and other sources are shown there in full quality.' },
      { kind: 'fixed', text: 'LeafDesk: photos you open are in full quality, and it says how much of one is still loading.' },
      { kind: 'fixed', text: 'LeafDesk: Bluetooth holds on better while your phone is locked, and while WiFi Direct opens. How it’s going has a card of its own on the first page.' },
      { kind: 'improved', text: 'LeafDesk: words you select are highlighted in your accent colour.' },
      { kind: 'improved', text: 'LeafDesk: messages about what it’s doing are smaller and stack in the bottom right corner, so none covers another.' },
      { kind: 'new', text: 'LeafDesk: the title bar shows how fast things are moving while WiFi Direct is on, if the window is wide enough.' },
      { kind: 'fixed', text: 'LeafDesk: your phone’s name and the buttons in the title bar have a background, so you can read them on any wallpaper.' },
      { kind: 'fixed', text: 'LeafDesk: switches follow your theme, with no more teal.' },
      { kind: 'fixed', text: 'LeafDesk: the search box over your apps is frosted, so you can read it on any wallpaper.' },
      { kind: 'fixed', text: 'Searching Settings: the search bar stays above the keyboard, so you can see what you type.' },
      { kind: 'fixed', text: 'A sheet no longer floats in the middle of the screen after the keyboard closes.' },
      { kind: 'fixed', text: 'LeafDesk: Ctrl+A in Leaf Assistant selects your question, not the whole window.' },
      { kind: 'fixed', text: 'LeafDesk: Windows Hello asks once, not twice.' },
      { kind: 'fixed', text: 'LeafDesk: asking Leaf Assistant for a card takes you to it.' },
      { kind: 'fixed', text: 'Searching your apps for something that isn’t one: Enter now asks Leaf.' },
      { kind: 'fixed', text: 'Replying to a message keeps the keyboard up, so you can send another straight away.' },
      { kind: 'fixed', text: 'The backgrounds that come with Leaf load again.' },
      { kind: 'fixed', text: 'Cards on Root no longer get squashed.' },
    ],
  },
  {
    version: '1.17.1',
    date: '2026-12-25',
    changes: [
      { kind: 'improved', text: 'Remote cards: the bottom of a card shows its server’s name and picture, with the address after it' },
      { kind: 'fixed', text: 'Remote and app cards: a picture that doesn’t load is tried again soon, instead of staying blank for up to an hour' },
    ],
  },
  {
    version: '1.17.0',
    date: '2026-12-25',
    changes: [
      { kind: 'new', text: 'Remote cards: put cards from a server on Root, such as one you run at home. It’s off until you switch it on in Settings → Backup & advanced. Only add servers you trust.' },
      { kind: 'new', text: 'App cards: other apps on your phone can offer cards for Root too. Each app stays off until you trust it.' },
      { kind: 'new', text: 'These cards can have pages to open, lists that go on as you scroll, settings of their own, lines in At a Glance and answers in Leaf Assistant.' },
      { kind: 'new', text: 'A server can ask for an access key. What’s sent is encrypted with it both ways, and the key itself never leaves your phone.' },
      { kind: 'new', text: 'Card data also lists what these cards keep, and can ask them to clear it.' },
      { kind: 'new', text: 'Making cards: a guide, and kits for Python, TypeScript and Kotlin, are in Leaf’s code on GitHub.' },
    ],
  },
  {
    version: '1.16.1',
    date: '2026-12-25',
    changes: [{ kind: 'fixed', text: 'Focus and Sun themes: grey text stands out more, so it’s easier to read on black and on white.' }],
  },
  {
    version: '1.16.0',
    date: '2026-12-24',
    changes: [
      { kind: 'improved', text: 'Smoother page swipes: Leaf no longer saves all of its settings several times during each one.' },
      { kind: 'improved', text: 'Search keeps up with fast typing: the results and answers follow a moment behind the letters instead of holding them up.' },
      { kind: 'new', text: 'Small touches: buttons give under your finger, the first and last pages stretch a little, the Leaf menu slides in row by row, ticks and radio dots spring in, and sheets tell you when letting go will close them.' },
      { kind: 'new', text: 'Tap anywhere on a setting’s row to switch it, not just the switch.' },
      { kind: 'new', text: 'In Root’s search, “remind me to call mum at 5pm” sets a reminder that rings, and sums can have brackets.' },
      { kind: 'fixed', text: 'App Limiter: a block can’t be slipped past by being quick, and time around midnight counts properly.' },
      { kind: 'fixed', text: 'What a deleted card kept is no longer overwritten when you add the card again. Backups now include app shortcuts.' },
      { kind: 'fixed', text: 'Messages: a reply can’t end up in another chat, and one that fails to send keeps its text.' },
      { kind: 'fixed', text: 'Leaf Assistant understands more ways of saying a time, and closing it always turns the microphone off.' },
      { kind: 'fixed', text: 'Dragging a shortcut out of an app’s sheet, tapping lyrics to seek, and Back in Settings and full-screen cards all work as they should.' },
      { kind: 'fixed', text: 'Weather, News, Stocks, Sports, Flight, Traffic and Wikipedia: late answers for something you’ve moved on from no longer replace what’s showing, and spinners don’t get stuck.' },
      { kind: 'fixed', text: 'GPS: speed cameras posted in mph show the right limit, and long routes no longer miss some.' },
    ],
  },
  {
    version: '1.15.0',
    date: '2026-12-24',
    changes: [
      { kind: 'new', text: 'TransTrack card: a refresh button beside each stop gets its live times now, wherever you are. Needs the newest TransTrack.' },
      { kind: 'new', text: 'Each stop shows its service alerts and the weather there, and says when the heat may slow its trains. Needs the newest TransTrack too.' },
      { kind: 'improved', text: 'The TransTrack app card is now just called TransTrack. Leaf Assistant’s train and bus answers come from the TransTrack app too.' },
      { kind: 'removed', text: 'The older TransTrack card, which asked Transperth itself. Its stops go with it, so add any you still need in the TransTrack app. The timetable it downloaded is cleared off your phone.' },
      { kind: 'removed', text: 'The OpenRouteService connection: only the older card used it. TransTrack works out your leave alerts.' },
    ],
  },
  {
    version: '1.14.0',
    date: '2026-12-23',
    changes: [
      { kind: 'new', text: 'TransTrack app card: your journeys and what’s leaving next, straight from the TransTrack app. Add it to Root; its settings open TransTrack.' },
      { kind: 'new', text: 'With that card on Root, the ride you’re on shows as its own card there and in At a Glance, moving along a line of stops. Leave alerts show in both too.' },
      { kind: 'removed', text: 'Metro is gone: it didn’t suit Leaf. Leaf is back to its one look, with the theme, accent and font you had before switching. Your pins and drawers stay.' },
      { kind: 'removed', text: 'Open Sans, which came with Metro. If you were using it, Leaf goes back to Jost.' },
    ],
  },
  {
    version: '1.13.1',
    date: '2026-12-22',
    changes: [
      { kind: 'improved', text: 'Metro and Ratio keep their own tile looks and sizes: changing a tile in one leaves it alone in the other. Metro’s tiles start on Classic, and Ratio’s stay as you had them.' },
    ],
  },
  {
    version: '1.13.0',
    date: '2026-12-22',
    changes: [
      { kind: 'new', text: 'Metro: Bento, a tile layout that mixes bigger and smaller tiles and closes up the gaps. It’s the usual layout now, four tiles across. Tiles you’ve sized by hand keep their size: hold one and pick Auto, or use Reset tile sizes in Settings → Look & feel → Metro.' },
      { kind: 'new', text: 'Metro: pinned apps can sit on the page or in a tray you swipe up, as in Ratio.' },
      { kind: 'new', text: 'Metro: drawers can stay open all the time, or open when you tap them.' },
      { kind: 'improved', text: 'Metro: with Mixed tile colours, each app’s tile takes its colour from the app’s icon.' },
      { kind: 'improved', text: 'Metro: At a Glance and pinned cards have their own group at the top, in one plain colour, clear of your apps.' },
      { kind: 'improved', text: 'Metro: live tiles turn one at a time, only on screen, and hold still while you scroll.' },
      { kind: 'fixed', text: 'Metro: messages on tiles are larger, and the app’s name no longer sits over them.' },
      { kind: 'removed', text: 'Metro: the page names along the top.' },
    ],
  },
  {
    version: '1.12.0',
    date: '2026-12-22',
    changes: [
      { kind: 'new', text: 'Metro, a second interface style: square live tiles, big light headings and pages that drift as you swipe. Settings → Look & feel → Interface style, or hold Leaf on Tiles. Ratio stays as it was, and each style keeps its own theme, accent and font.' },
      { kind: 'new', text: 'Metro’s live tiles turn over to show notifications, artwork and downloads. Four sizes: hold a tile to pick one.' },
      { kind: 'new', text: 'Metro’s wallpaper sits behind the tiles, or shows only through them (Cutouts).' },
      { kind: 'new', text: 'At a Glance in Metro is a wide tile at the top of Tiles. Tap to open it, swipe right to dismiss, pull the page down for the list.' },
      { kind: 'new', text: 'Open Sans is now one of the fonts.' },
      { kind: 'improved', text: 'Settings: shorter descriptions.' },
    ],
  },
  {
    version: '1.11.26',
    date: '2026-11-13',
    changes: [
      { kind: 'new', text: 'Replying in At a Glance: the reply box lifts out of the card and floats over a dimmed screen, and settles back when the keyboard goes. You can type while it moves.' },
      { kind: 'new', text: 'Comic Neue is now one of the fonts (an open look-alike of Comic Sans).' },
      { kind: 'improved', text: 'At a Glance: any card opens out when tapped.' },
      { kind: 'fixed', text: 'Notifications from apps you pick under At a Glance (Gmail, banking apps, Brave, Home...) now show: they were being mistaken for progress notifications, or filtered by category. Apps that put their text in a longer body now show it too, and a group summary no longer sits beside the notifications it summarises.' },
      { kind: 'fixed', text: 'After opening an app and coming back, sheets, the At a Glance pane, the pages and the drag layer are put right if a closing animation was cut short. Before, one could be left invisible but still catching touches, or half open, until a restart.' },
      { kind: 'fixed', text: 'The wallpaper could vanish after returning from another app on phones that report no wallpaper id: the picture on screen was being deleted and replaced each time.' },
      { kind: 'fixed', text: 'Frosted cards and sheets could lose their glass look after coming back from another app (the blurred copy failed to build once and was never tried again). They now retry when Leaf returns.' },
      { kind: 'improved', text: 'Less wasted work in the background: duplicate polling merged, regexes built once, fewer needless re-renders in the app list, search and Settings.' },
    ],
  },
  {
    version: '1.11.25',
    date: '2026-11-12',
    changes: [
      { kind: 'new', text: 'Share to Leaf: pick Leaf in any app’s share sheet and a small sheet opens right over that app. Save the text or link as a Note or a Task (into a card you already have, or a new one), or, when it looks like a movie or show, onto Popcorn’s watchlist if you choose. The movie check is one TMDB lookup, and needs your TMDB key.' },
      { kind: 'new', text: 'Read codes from texts (Settings → At a Glance, off by default): Android now hides one-time codes from notifications, so Leaf can read them from the text itself instead. It keeps only the code, for ten minutes, and never the message. Needs the SMS permission (Settings → Apps & access shows it).' },
      { kind: 'improved', text: 'Cards that make no sense twice (Popcorn, Media, Timer, Stopwatch, Calculator): adding one when you already have it takes you to the one you have.' },
      { kind: 'removed', text: 'Tiles: swipe down and hold to peek every drawer is gone. Swiping down from the top still pulls down At a Glance.' },
      { kind: 'improved', text: 'At a Glance screen: swipe up from the bottom edge (there is a small handle) to send it away, even when the list is long.' },
      { kind: 'improved', text: 'At a Glance screen: the smaller cards are now as wide as the message cards.' },
    ],
  },
  {
    version: '1.11.24',
    date: '2026-11-12',
    changes: [
      { kind: 'new', text: 'Two new surface styles in Settings → Look & feel: Aurora (tiles and cards tinted from your accent, drifting from one hue into the next) and Pastel (soft, flat tints of your accent). Both follow your accent and theme, and neither uses blur.' },
      { kind: 'new', text: 'UI scale (Settings → Look & feel): make everything in Leaf smaller or larger, 70% to 150%, with 100% as normal. It is applied by restarting Leaf.' },
      { kind: 'improved', text: 'At a Glance is one name now: the Conversations section in Settings is folded into it, and Cheeky empty lines lives there.' },
      { kind: 'improved', text: 'At a Glance stays still when card data changes behind it, and the pinned strip only updates for its own cards.' },
    ],
  },
  {
    version: '1.11.23',
    date: '2026-11-12',
    changes: [
      { kind: 'fixed', text: 'At a Glance cards now ease open and shut: the frame grows smoothly in width and height with its contents, instead of stepping.' },
      { kind: 'improved', text: 'Settings: removed subtext that only repeated the label. The Conversations section is now called At a Glance screen, and the flyout menu is the Cards menu.' },
    ],
  },
  {
    version: '1.11.22',
    date: '2026-11-12',
    changes: [
      { kind: 'improved', text: 'Now playing in At a Glance: one line of lyrics (only when the Media card would show it), just previous, play and next, the app icon to jump to the app, and the album art background if the Media card has it.' },
      { kind: 'new', text: 'A cog on the Now playing card: album art background, extra buttons, fetch and save lyrics, and blocking an app from lyric lookups.' },
      { kind: 'improved', text: 'At a Glance cards grow open gently instead of swapping, and on the At a Glance screen they are opened out by default.' },
    ],
  },
  {
    version: '1.11.21',
    date: '2026-11-12',
    changes: [
      { kind: 'new', text: 'Now playing in At a Glance (Settings → At a Glance, off by default): tap for the player, hold to go to the Media card in Root.' },
      { kind: 'new', text: 'Traffic in At a Glance: an alert when the route on your Traffic card has heavy traffic or a closed road.' },
    ],
  },
  {
    version: '1.11.20',
    date: '2026-11-12',
    changes: [
      { kind: 'improved', text: 'At a Glance on Tiles: swipe right on a card to dismiss it (swiping left or off the card still changes page), and swipe down to go back to the previous card.' },
    ],
  },
  {
    version: '1.11.19',
    date: '2026-11-12',
    changes: [
      { kind: 'new', text: 'Tap an At a Glance card to open it out for more: the full text, and a button to copy or open. It widens to 94% with the frost veil; the cards behind stay as they were.' },
      { kind: 'improved', text: 'Live notifications stay slim on the At a Glance bar (progress along the bottom) and open to the full card when tapped.' },
      { kind: 'new', text: 'Hold an At a Glance card to go to its listing.' },
    ],
  },
  {
    version: '1.11.18',
    date: '2026-11-12',
    changes: [
      { kind: 'new', text: 'Live notifications can show in At a Glance instead of Root (Settings → At a Glance → Live notifications): a full card with its buttons, and the progress bar, segmented ones too, along the bottom edge.' },
      { kind: 'fixed', text: 'Swiping away an At a Glance card that is not a chat no longer crashes the launcher.' },
      { kind: 'fixed', text: 'The doubled "Mark as read" button from WhatsApp shows once.' },
    ],
  },
  {
    version: '1.11.17',
    date: '2026-11-11',
    changes: [
      { kind: 'fixed', text: 'At a Glance with a single item shows just that card, with no copies behind it, and swiping up no longer moves it.' },
    ],
  },
  {
    version: '1.11.16',
    date: '2026-11-11',
    changes: [
      { kind: 'new', text: 'At a Glance now sits on the pull-down shelf too, as smaller cards in time order with your chats. Swipe one right to clear it, or left to turn that source off.' },
      { kind: 'new', text: 'Swipe an At a Glance card down to dismiss it: pull gently toward the search bar (it shrinks as it goes) or flick it. A swipe up then back down no longer dismisses.' },
      { kind: 'improved', text: 'Verification codes show on boxed digits, like the Commute times.' },
      { kind: 'fixed', text: 'Media, progress and Android system notifications (such as USB connected) no longer show in At a Glance.' },
    ],
  },
  {
    version: '1.11.15',
    date: '2026-11-10',
    changes: [
      { kind: 'new', text: 'Cricket on the Sports card: Tests, one-dayers, T20s and domestic matches from around the world, with runs and wickets, pick a team to follow. Live games show in At a Glance too.' },
    ],
  },
  {
    version: '1.11.14',
    date: '2026-11-10',
    changes: [
      { kind: 'fixed', text: 'At a Glance: swiping is smooth and endless. Every card keeps its picture and app icon, so nothing pops in when it reaches the front.' },
      { kind: 'new', text: 'At a Glance shows missed calls (Settings → At a Glance to switch it off).' },
      { kind: 'new', text: 'The tour now covers At a Glance and Conversations.' },
    ],
  },
  {
    version: '1.11.13',
    date: '2026-11-10',
    changes: [
      { kind: 'fixed', text: 'At a Glance no longer covers your drawers when they sit at the bottom.' },
      { kind: 'improved', text: 'At a Glance: swipe up as many times as you like. The card you swipe shrinks and slips behind the stack while the next one rises, and chats keep their picture or app icon on every card.' },
      { kind: 'new', text: 'Moving pictures in the tour: the three pages and the Leaf menu are now shown in motion.' },
      { kind: 'new', text: 'Demo mode (Settings → About Leaf): fake chats, a delivery, a timer, a code and a parcel, for recording clips.' },
    ],
  },
  {
    version: '1.11.12',
    date: '2026-11-10',
    changes: [
      { kind: 'improved', text: 'At a Glance: the swipe is slower and springy, and the card behind keeps its icon showing. Codes and parcels show the icon of the app they came from.' },
    ],
  },
  {
    version: '1.11.11',
    date: '2026-11-10',
    changes: [
      { kind: 'new', text: 'At a Glance replaces the Conversation card on Tiles. It also shows verification codes (tap to copy), parcel updates, your leave alert, the calendar event on now, tasks due, countdowns, weather warnings (rain, thunderstorms, UV, wind) and live games.' },
      { kind: 'new', text: 'Choose what shows up in At a Glance: every source has its own switch (Settings → At a Glance).' },
      { kind: 'new', text: 'Other apps: pick any app and its notifications are forwarded to At a Glance, even if it does not work with Leaf.' },
      { kind: 'improved', text: 'Swipe up on At a Glance and the next card rises into place, with a smaller card behind to show there is more. The card sits a little higher.' },
    ],
  },
  {
    version: '1.11.10',
    date: '2026-11-10',
    changes: [
      { kind: 'fixed', text: 'Pinned app shortcuts no longer lose their icon: Leaf refreshes it from the app, and keeps a saved copy to fall back on.' },
    ],
  },
  {
    version: '1.11.9',
    date: '2026-11-09',
    changes: [
      { kind: 'new', text: 'Heart an Unsplash photo to save it: tap the heart on a photo in the results or when it’s open, then tap the heart by the search bar to see everything you’ve saved.' },
    ],
  },
  {
    version: '1.11.8',
    date: '2026-11-09',
    changes: [
      { kind: 'new', text: 'Generated backgrounds: Settings → Background → Generated draws a wallpaper from a seed you type (or shuffle). Pick Aurora, Waves, Facets or Topographic (contour lines of an invented landscape), dark or light. The same seed always makes the same picture.' },
    ],
  },
  {
    version: '1.11.7',
    date: '2026-11-09',
    changes: [
      { kind: 'improved', text: 'The slim conversations card on Tiles is smaller, about 80% wide, centred, and sits just above the search bar.' },
      { kind: 'removed', text: 'Leaf Assistant’s “pull down from anywhere”. Only the pull from the camera is left, and Tiles’ swipe down to close drawers and hold to peek always work.' },
    ],
  },
  {
    version: '1.11.6',
    date: '2026-11-09',
    changes: [
      { kind: 'fixed', text: 'Instagram chats show the other person’s name instead of your own username, and group names lose your handle in brackets.' },
    ],
  },
  {
    version: '1.11.5',
    date: '2026-11-09',
    changes: [
      { kind: 'improved', text: 'Conversations now follows your finger as you pull down on Tiles, like the Leaf Assistant pull-down. Let go early and it slides back up.' },
      { kind: 'fixed', text: 'Instagram chats show the other person’s name, not your own account.' },
    ],
  },
  {
    version: '1.11.4',
    date: '2026-11-09',
    changes: [
      { kind: 'fixed', text: 'Replying in the Conversations pane: the card you are replying on scrolls up above the keyboard.' },
    ],
  },
  {
    version: '1.11.3',
    date: '2026-11-09',
    changes: [
      { kind: 'fixed', text: 'Replying on the Conversations card: the page now lifts so the card clears the keyboard.' },
    ],
  },
  {
    version: '1.11.2',
    date: '2026-11-09',
    changes: [
      { kind: 'new', text: 'Conversations card on Tiles (Settings → Conversations): a slim card for your newest message. Tap to reply, the arrow opens Conversations, the app icon opens the app, and swipe up for the next chat.' },
      { kind: 'improved', text: 'The swipe-down pane is now titled Conversations, and its settings have their own tab.' },
      { kind: 'improved', text: 'The pane’s lit edge is white or black to match your theme.' },
      { kind: 'improved', text: 'Conversations reads reply and action buttons that apps keep in their wearable extension.' },
    ],
  },
  {
    version: '1.11.1',
    date: '2026-11-09',
    changes: [
      { kind: 'improved', text: 'Messages: the pane is now a frosted veil with a lit edge, like the Assistant pull-down. Your drawers are pushed down into the search bar as it comes, and you can swipe it back up.' },
      { kind: 'new', text: 'Messages: a few jokes when there is nothing to read. Settings → Cheeky empty Messages lines adds the ones that poke at you a little.' },
    ],
  },
  {
    version: '1.11.0',
    date: '2026-11-09',
    changes: [
      { kind: 'new', text: 'Messages: swipe down on Tiles and your message notifications slide down as cards. Reply right there, use the app’s own buttons (Like and so on), swipe right to clear, or left to save it on a Reply later card on Root. Nothing is stored except what you save for later.' },
      { kind: 'improved', text: 'Groups on Root open and close with the same spring as a card, and holding a group’s header lets you rename or delete it.' },
      { kind: 'improved', text: 'Tour: tap a card in the Root widgets slide to try it.' },
      { kind: 'improved', text: 'Close / open all drawers moved to the Leaf menu on Tiles.' },
      { kind: 'fixed', text: 'App usage no longer counts time from the evening before: today’s total starts at midnight.' },
      { kind: 'fixed', text: 'Settings: a little more room between the back button and the title.' },
    ],
  },
  {
    version: '1.10.11',
    date: '2026-11-06',
    changes: [
      { kind: 'improved', text: 'Stocks: record a purchase by the amount you invested and when. The shares are worked out from the price at that time.' },
    ],
  },
  {
    version: '1.10.10',
    date: '2026-11-06',
    changes: [
      { kind: 'improved', text: 'Stocks: add a purchase from a bottom sheet (pick the stock, how many, the price, and the date and time in your phone’s clock format). Add more purchases later, or mark a stock sold.' },
      { kind: 'new', text: 'Stocks: your total value and profit or loss show on the card, collapsed or open, with a summary under each stock you hold.' },
    ],
  },
  {
    version: '1.10.9',
    date: '2026-11-06',
    changes: [
      { kind: 'new', text: 'Stocks: record what you bought (how many, price paid, date and time) and see its value and profit or loss. Mark it sold to stop.' },
      { kind: 'new', text: 'Stocks: a sun, sunset or moon beside each symbol shows whether the market is open, in pre-market or after hours, or closed.' },
      { kind: 'new', text: 'A pinned Stocks card shows your total value and profit or loss in bold.' },
      { kind: 'new', text: 'News: move your sources up and down in the card’s settings.' },
    ],
  },
  {
    version: '1.10.8',
    date: '2026-11-06',
    changes: [
      { kind: 'fixed', text: 'The Media card’s cover background now shows at full width too, not only half width.' },
    ],
  },
  {
    version: '1.10.7',
    date: '2026-11-06',
    changes: [
      { kind: 'new', text: 'The Media card’s cover background also works full screen, and blurs when the card is expanded.' },
    ],
  },
  {
    version: '1.10.6',
    date: '2026-11-06',
    changes: [
      { kind: 'new', text: 'A half-width Media card can show the album cover as its background (Cover as background, in its settings).' },
      { kind: 'improved', text: 'Group names on Root are bigger, semibold and no longer in capitals; a group’s cards fade in and out as it opens and closes.' },
      { kind: 'improved', text: 'Half cards side by side: only an open card takes the row’s shared height; a collapsed one keeps its own.' },
      { kind: 'fixed', text: 'Half-width Android widgets could get stuck collapsed and refuse to open.' },
    ],
  },
  {
    version: '1.10.5',
    date: '2026-11-06',
    changes: [
      { kind: 'new', text: 'Half-width cards: Weather, Calendar, Media, Stocks, Timer, Stopwatch, Countdown, World time, Screen time, To do, Notes, Google and YouTube each have a layout made for half a row. Pick Half in the card’s settings; two half cards share a row.' },
    ],
  },
  {
    version: '1.10.4',
    date: '2026-11-06',
    changes: [
      { kind: 'new', text: 'Android widgets can be half width: two sit side by side in one row. Tap the empty half to pull the widget above in, or swap their sides in settings.' },
      { kind: 'new', text: 'Each Android widget can have its own frame (card, inset or none, so it floats on the background) and padding removed from its left, right or bottom.' },
    ],
  },
  {
    version: '1.10.3',
    date: '2026-11-06',
    changes: [
      { kind: 'new', text: 'Pinned folders can open full screen, like One UI: the folder takes over the whole pinned area.' },
      { kind: 'new', text: 'Rearrange the tiles in a folder by holding one and dragging it to a new spot.' },
      { kind: 'improved', text: 'A new “How folders open” setting picks between filling the pinned area, bubbles and inline.' },
      { kind: 'new', text: 'Accent theme: your accent colour, darkened for a dark theme or lightened for a light one. It replaces Midnight.' },
      { kind: 'improved', text: 'The Material You theme now shows your background picture, like Dark and Light do.' },
      { kind: 'improved', text: 'Android widgets that use Material You colours are recoloured to match your Leaf theme (Android 14 and up). Switch it off in Settings.' },
    ],
  },
  {
    version: '1.10.2',
    date: '2026-11-06',
    changes: [
      { kind: 'new', text: 'Material You theme: a dark theme tinted from the main colour of your Leaf background (or your system wallpaper colour if there isn’t one).' },
      { kind: 'new', text: 'Midnight theme: a calm, solid deep-navy dark theme.' },
      { kind: 'new', text: 'A “System” accent colour that matches your phone’s own accent (Android 12 and up).' },
    ],
  },
  {
    version: '1.10.1.5',
    date: '2026-10-08',
    changes: [
      { kind: 'new', text: 'When app search finds nothing, you can now ask Leaf or search the Play Store for the app to download it.' },
      { kind: 'improved', text: 'Times on cards and live updates follow your phone’s 12 or 24-hour setting.' },
      { kind: 'improved', text: 'Assistant sports answers use full team names, and the “Press go” note goes away once the answer is showing.' },
      { kind: 'fixed', text: 'A long place name on the Weather card no longer crowds the temperature.' },
    ],
  },
  {
    version: '1.10.1.4',
    date: '2026-10-07',
    changes: [
      { kind: 'new', text: 'The Sports card now covers the AFL: pick it in the card’s settings, or type “scores afl” in the Leaf command line.' },
    ],
  },
  {
    version: '1.10.1.3',
    date: '2026-10-07',
    changes: [
      { kind: 'fixed', text: 'Asking the Assistant for a word in a Dictionary language (“how do you say thank you in Swahili”) now goes to the Dictionary card instead of being taken for “thanks”.' },
    ],
  },
  {
    version: '1.10.1.2',
    date: '2026-10-07',
    changes: [
      { kind: 'improved', text: 'Settings pages now slide in when you open one and slide back when you go back, and each page opens at the top.' },
      { kind: 'removed', text: 'Dropped three unused code libraries and some leftover code, so Leaf is a little lighter.' },
    ],
  },
  {
    version: '1.10.1.1',
    date: '2026-10-07',
    changes: [
      { kind: 'improved', text: 'Leaf Assistant understands far more ways of saying things: its language model was retrained on thousands more phrasings, distilled from a larger sentence model, and now uses the full 15 MB.' },
      { kind: 'new', text: 'Ask the Assistant for a word in a Dictionary language (“how do you say thank you in Swahili”, “word of the day”).' },
      { kind: 'new', text: 'Ask the Assistant to do sums in words (“15 percent of 80”, “20 percent off 150”, “split 90 between 4”).' },
      { kind: 'new', text: 'Ask the Assistant for an excuse or a polite no (it opens the No card), and what day or date it is.' },
      { kind: 'improved', text: 'The Assistant’s suggestions are a fresh handful each time it opens, drawn from a much bigger list and only for the cards you have on. “What can you do?” lists far more.' },
    ],
  },
  {
    version: '1.10.1',
    date: '2026-10-06',
    changes: [
      { kind: 'improved', text: 'Settings is split into pages (Home & Tiles, Look & feel, Root, Cards & data, Apps & access, Leaf Assistant, Backup & advanced, About Leaf) instead of one long list. Searching still looks through all of them.' },
      { kind: 'new', text: 'Settings → Cards & data → Manage cards: every card on Root and its settings together on one page.' },
      { kind: 'improved', text: 'Settings now sits on your own background, fully blurred, instead of a flat colour.' },
    ],
  },
  {
    version: '1.10.0.2',
    date: '2026-10-06',
    changes: [
      { kind: 'improved', text: 'The Media card’s lyrics setting moved from Settings to the card itself (its cog): fetch without asking for every app, or only for apps on a list you can edit. “Always fetch when Spotify is playing” under the Get lyrics button adds an app to that list.' },
      { kind: 'improved', text: 'Digital Wellbeing shows each app’s time today and its share of your phone use, plus today’s total.' },
      { kind: 'improved', text: 'Digital Wellbeing: choose how much free time an app gets each day before Gentle starts pausing you or Strict stops it.' },
      { kind: 'fixed', text: 'Gentle mode is only a pause before an app opens: it no longer closes the app while you’re using it, and the pause is paid once (leaving the app for over 15 seconds brings it back).' },
    ],
  },
  {
    version: '1.10.0.1',
    date: '2026-10-06',
    changes: [
      { kind: 'improved', text: 'TransTrack’s stop alert is now one button at the bottom of the open card (“I’m on the train / bus · tell me at …”). It takes the train or bus leaving first, instead of a button on every departure.' },
      { kind: 'fixed', text: 'The Media card’s “Get lyrics” prompt now says exactly what is missing (lyrics, the song summary, or both) and who the song is sent to, instead of looking like saved lyrics were being fetched again.' },
      { kind: 'fixed', text: 'A song with no lyrics or no Genius article is remembered for a week, so the card stops asking about it every time it opens.' },
    ],
  },
  {
    version: '1.10.0',
    date: '2026-10-06',
    changes: [
      { kind: 'new', text: 'Digital Wellbeing (Settings → Digital Wellbeing): limit an app Gently or Strictly. Gentle never limits you; it just makes you pause behind a short countdown before the app opens. Strict stops the app once you have used its daily limit, then opens it for 2 to 10 minutes (you choose) at most once every 30 minutes. Needs Usage access and the Leaf Digital Wellbeing accessibility switch.' },
      { kind: 'new', text: 'TransTrack stop alert can now get you off on any line and station, or at a bus stop, not only on the line you boarded. Changing lines shows “Change at …” first (the second leg is a guess), and buses get an “I’m on this bus” button.' },
      { kind: 'improved', text: 'The Media card no longer looks up lyrics or Genius summaries by itself: it asks first, since that sends the song and artist to LRCLIB and Genius. Songs already kept on the phone show straight away. Turn on Settings → Root → “Fetch lyrics and summaries automatically” to go back to the old way.' },
    ],
  },
  {
    version: '1.9.0.7',
    date: '2026-10-06',
    changes: [
      { kind: 'new', text: 'TransTrack stop alert: pick where to get off for each group, tap “I’m on this train” on a departure, and Leaf counts down to your stop as a live notification. It works from the timetable, with one live check shortly before the station two stops short.' },
      { kind: 'new', text: 'Optional two quiet beeps shortly before your stop, on headphones only (TransTrack settings → Stop alert). Off unless you turn it on; there is no alarm.' },
      { kind: 'improved', text: 'Leaf Assistant’s calendar answer shows today’s events, or the next event when today is clear, and “what do I need to do?” can use it too.' },
      { kind: 'improved', text: 'Archived cards no longer poll the web by themselves; only Leaf Assistant can use what they kept.' },
      { kind: 'fixed', text: 'TransTrack’s collapsed and expanded cards could show different minutes for the same train, and the open card redrew every second. Both now agree and run lighter.' },
      { kind: 'fixed', text: 'Bullets, numbers and checkboxes lined up with their lines in Notes exported to PDF.' },
      { kind: 'fixed', text: 'The Screen Time total now lines up with the card title.' },
    ],
  },
  {
    version: '1.9.0.6',
    date: '2026-10-06',
    changes: [
      { kind: 'fixed', text: 'Open drawers could come back from another app with no tiles showing. Their tiles no longer depend on a fade, and are rebuilt fresh on every return. Another go at it.' },
      { kind: 'fixed', text: 'The pinned cards at the top now keep their room under the status bar after coming back from an app.' },
    ],
  },
  {
    version: '1.9.0.5',
    date: '2026-10-06',
    changes: [
      { kind: 'fixed', text: 'Coming home from an app, open drawers could show no tiles, leaving a blank gap. Their tiles are now made fully visible on return. A first go at it.' },
      { kind: 'fixed', text: 'Coming home from an app, the pinned cards at the top could slide up under the status bar clock. The top edge now always leaves room for the status bar. A first go at it.' },
    ],
  },
  {
    version: '1.9.0.4',
    date: '2026-10-06',
    changes: [
      { kind: 'new', text: 'Hold one of an app’s shortcuts in its menu and drag it out: drop it on the shelf, into a folder or into a drawer to keep it as a tile.' },
      { kind: 'improved', text: 'Folders now open inline: tap one and its tiles slide in beside it, pushing the rest of the shelf along, with a soft vibration timed to the animation. They’re real tiles, so you can hold or drag them out.' },
      { kind: 'new', text: 'Settings → Folders open as bubbles brings back the floating bubbles above the folder, if you prefer them.' },
    ],
  },
  {
    version: '1.9.0.3',
    date: '2026-10-06',
    changes: [
      { kind: 'improved', text: 'The pinned shelf now follows your finger one for one as you pull it up, with its frost and lit top edge riding along. Let go past a short pull, or flick, to finish; a flick carries on at the speed you flicked.' },
      { kind: 'improved', text: 'Settings → Connections tests a key once. When the service accepts it, it stays “Connected” and isn’t asked again.' },
      { kind: 'fixed', text: 'Coming back from another app, the pinned shelf could be left part-way up and answer a pull-down as if it were open. It now tucks fully away. Another go at it.' },
    ],
  },
  {
    version: '1.9.0.2',
    date: '2026-10-06',
    changes: [
      { kind: 'fixed', text: 'Coming back from another app, Leaf now snaps to the page it says it is on, so Root, Tiles and the Drawer can’t disagree about where you are. Another go at it.' },
      { kind: 'fixed', text: 'Tiles: a full row of wide and normal tiles (such as two wide tiles with a normal one) no longer drops its last tile onto the next row.' },
      { kind: 'improved', text: 'The pinned shelf opens with its frost and a lit top edge that rise with your finger.' },
    ],
  },
  {
    version: '1.9.0.1',
    date: '2026-10-06',
    changes: [
      { kind: 'improved', text: 'Dictionary keeps more of each language: word forms (Swahili plurals like vitabu → kitabu, verb forms), each word’s noun class and plural, and a one-line origin (“Borrowed from Arabic كِتَاب (kitāb)”). Searching a form shows what its base word means. Dictionaries downloaded in 1.9.0 are removed and need downloading again to get these.' },
      { kind: 'new', text: 'The pinned Dictionary card shows the word of the day with its meaning; tap it for another word.' },
      { kind: 'improved', text: 'TransTrack’s “Only stops near me” setting now says what it does. A stop you’re not near says so in a small status line (“Not live updating - you’re 12 km from here, so Leaf chose not to ask Transperth”), and tapping it refreshes that stop by hand.' },
    ],
  },
  {
    version: '1.9.0',
    date: '2026-10-05',
    changes: [
      { kind: 'new', text: 'Dictionary card: download a language (Swahili, Zulu, Spanish, Arabic, Japanese and more - or any other Wiktionary has) and look words up completely offline. Type an English word and see every sense of it apart (hot the temperature, hot the spice), each with the word in that language; languages in other scripts also show how they’re said in Latin letters. A word of the day with tap-to-reveal. Explicit words are found when searched for, but only come up as the word of the day if you turn that on. Each language shows download progress, can be updated, and can be deleted on its own.' },
      { kind: 'new', text: 'The command line and Leaf Assistant know the Dictionary: “dict hot”, “hot in swahili”, “how do you say thank you in zulu”, “word of the day”.' },
      { kind: 'improved', text: 'TransTrack only asks Transperth about stops and stations within walking distance of you (1 km by default, changeable in its Transperth settings); the rest show the timetable. It needs location, and does nothing different without it.' },
      { kind: 'improved', text: 'The pinned TransTrack card follows you to the nearest stop. Tap it to move along - that holds until a different stop is nearest.' },
      { kind: 'improved', text: 'TransTrack maps: lighter to draw (only the map in view animates, the neighbours load a moment later), and the map shown always matches the stop named. Another go at the wrong-map problem.' },
      { kind: 'improved', text: 'Notes: hold a page’s tab to export it as Markdown, share it, or share it as a PDF - in your font or Roboto. The PDF no longer carries Leaf branding.' },
      { kind: 'improved', text: 'The assistant asks the No card’s server for a fresh no far less: always for a new Leaf, then less and less as nos are saved, down to a 5% chance.' },
    ],
  },
  {
    version: '1.8.0.1',
    date: '2026-10-04',
    changes: [
      { kind: 'improved', text: 'The assistant pull-down is now a frosted veil the width of the screen with a glowing edge, sweeping down quickly as the assistant opens. It also stands aside while the pinned shelf is up.' },
      { kind: 'new', text: 'Add a card by name, in Leaf Assistant or Root’s search: “add TransTrack”, “add trains”, “add commute”, “add GPS”, “add maps”, “add traffic”, “add weather”… (switches the card on if it was off).' },
      { kind: 'new', text: 'TransTrack has its own weekly schedule (its settings → Schedule): pick the days you need to go somewhere and the time it wakes and sleeps on each, so it only polls on those days. It replaces the idle sleep and wake-up time for that card.' },
    ],
  },
  {
    version: '1.8.0',
    date: '2026-10-04',
    changes: [
      { kind: 'new', text: 'Leaf Assistant can search what’s written on your cards: “search my cards for milk”, “find passport in my notes”. Root’s search bar has the same, as “cards milk”.' },
      { kind: 'improved', text: 'Leaf Assistant now understands everything Root’s command line does (“convert 5 km to mi”, “stock AAPL”, “wiki …”, “news bbc”, bare maths), and tries it whenever it can’t place a question. It also answers “how many cm in 5 inches”.' },
      { kind: 'fixed', text: 'Tiles: swipe down and hold now times the hold from when your finger stops moving, and no longer closes the drawers again if the touch is taken away while they open. Another go at it.' },
      { kind: 'new', text: 'Pull down to open Leaf Assistant: pull a frosted veil the width of the screen down from the camera, its glowing edge leading, and let go to sweep it down the whole screen as the assistant opens. Choose to grab it just under the camera, or pull down from anywhere on a page at its top (this replaces Tiles’ swipe down to close drawers and hold to peek). Settings → Leaf Assistant → Pull down to ask.' },
      { kind: 'new', text: 'More units: Data, Time, Pressure, Energy, Power and Angle in the Converter, plus micrometres, light years, milligrams, carats, US tons, centilitres, decilitres, cubic metres, pints (US and UK), quarts, UK gallons, schooners, middies, ft/s, Mach and more areas.' },
    ],
  },
  {
    version: '1.7.3.3',
    date: '2026-10-04',
    changes: [
      { kind: 'new', text: 'To do: tap a task to edit its text in place. A timed task’s reminder is set again with the new words.' },
    ],
  },
  {
    version: '1.7.3.2',
    date: '2026-10-04',
    changes: [
      { kind: 'fixed', text: 'Commute: the minute labels on the maps now come from the same clock as the card’s text, so the two no longer disagree for a few seconds.' },
      { kind: 'new', text: 'Cascadia Code is now a font choice.' },
      { kind: 'improved', text: 'Fraunces is replaced by Source Serif 4, a cleaner serif that reads better at small sizes. If you had Fraunces selected, you’re moved over.' },
    ],
  },
  {
    version: '1.7.3.1',
    date: '2026-10-04',
    changes: [
      { kind: 'improved', text: 'Commute: the train map no longer redraws its grid, lines and stations every frame while trains glide, only the trains themselves, so it runs smoother.' },
    ],
  },
  {
    version: '1.7.3',
    date: '2026-10-04',
    changes: [
      { kind: 'fixed', text: 'The search bar switches between commands (Root) and app search (Tiles, Drawer) as soon as a swipe passes halfway, not after the slide lands.' },
      { kind: 'new', text: 'Commute: “Start on nearest stop” (Map settings, Carousel layout) opens the map on whichever of your stops is closest to you, each time you come back to the card. You can still swipe to the others.' },
      { kind: 'improved', text: 'Bus stops named like “Cannington Stn Stand 6” show the station, with “Stand 6” under it in small text.' },
      { kind: 'improved', text: 'Cards that use your location (GPS, Traffic, Weather, Commute, the assistant) now share one location source, so Leaf asks the phone for your position once instead of once per card.' },
    ],
  },
  {
    version: '1.7.2',
    date: '2026-10-04',
    changes: [
      { kind: 'new', text: 'Fraunces is now a font choice.' },
      { kind: 'new', text: 'First-run setup offers “Restore it” if you already have a Leaf backup.' },
      { kind: 'improved', text: '“Play …” in the assistant now hands the song to whichever music app Android picks (or asks you to choose) instead of only Spotify.' },
      { kind: 'removed', text: 'The assistant’s Spotify-only “open Spotify” command.' },
    ],
  },
  {
    version: '1.7.1',
    date: '2026-10-03',
    changes: [
      { kind: 'fixed', text: 'Holding a tab now always opens the tab’s menu: the card’s own hold (which opens its actions) stands down whenever a tab was touched, and the tab’s hold fires first. Another go at it - tell us if the card’s actions still pop up over a tab’s menu.' },
      { kind: 'new', text: 'Tapping the Commute group you’re already on pulls out its menu.' },
      { kind: 'improved', text: 'A tab’s menu always offers “Spin off”; it’s greyed out while the card has only one list or page.' },
    ],
  },
  {
    version: '1.7.0',
    date: '2026-10-03',
    changes: [
      { kind: 'new', text: 'Reminders are now part of To do: tap the bell beside “Add a task” to give a task a time (a quick chip or your own), and it rings as a notification then, even with Leaf closed. Your old Reminders card moves across as a “Reminders” page on To do (or becomes the To do card if you didn’t have one), and Leaf Assistant’s “remind me…” goes there too. The Reminders card is gone.' },
      { kind: 'new', text: 'Hold a tab on a card with pages or groups - To do lists, Notes pages, Commute groups - for its menu: rename it, delete it, or spin it off to a card of its own (or onto another card of the same kind).' },
      { kind: 'new', text: 'Deleting a card is now Archiving it: its data is kept, and if you add the card again with more than one archived set, you pick which to restore (tap its name or the restore icon) or delete the ones you don’t want. Nothing archived is overwritten any more. Delete archived data for good in Settings → Cards & data → Card data; Leaf Assistant says when it’s using an archived card’s data.' },
      { kind: 'new', text: 'Leaf Assistant can answer with more than one card: ask something that Calendar, To do and Weather could each answer and they all show, each with its own jump button.' },
      { kind: 'new', text: 'Leaf Assistant does more: change Settings → Root switches (“make cards compact”, “hide the pinned strip”), fold or open every card, pin and unpin cards, go to Root, Tiles or the Drawer, make a new To do list, and search YouTube with your YouTube card’s key (“videos about sourdough”).' },
      { kind: 'new', text: 'Voice for Leaf Assistant: tap the mic and ask out loud. It listens on the phone only (Android 13+ with an offline speech pack - nothing is sent anywhere), and reads the answer back. Typed questions stay silent; Settings → Leaf Assistant turns the speaking off.' },
      { kind: 'new', text: 'Leaf Assistant plays songs in Spotify: “play thriller by michael jackson”, “play despacito on spotify”, “play my discover weekly playlist”. Spotify finds the best match and starts it - Leaf needs no Spotify login or key.' },
      { kind: 'improved', text: 'The embedding model is retrained on far more phrasings and knows many more things - what’s in the news, stocks, scores, your calendar, movies, countdowns, screen time, flights, where you are, conversions, reminders, timers, notes, themes, settings and searches - and it can say when a question fits several cards. Still about 8 MB, still entirely on your phone.' },
      { kind: 'improved', text: 'Web search in Leaf Assistant now reads inside the best Tavily result and answers with the page’s own matching sentences (Tavily’s Extract costs about a fifth of a credit), instead of only the search snippet.' },
      { kind: 'improved', text: 'The GPS map no longer zooms way out as you speed up: it now stays much closer (about 14.7 at 100 km/h instead of 13.4).' },
    ],
  },
  {
    version: '1.6.1',
    date: '2026-10-03',
    changes: [
      { kind: 'fixed', text: 'Deleting an app did nothing: Android ignores the uninstall request unless Leaf declares it may ask. It does now. Another go at it - tell us if the “Uninstall this app?” box still doesn’t appear.' },
      { kind: 'fixed', text: 'System apps no longer offer Delete (they can’t be uninstalled, and Leaf can’t disable them). Their long-press sheet and the Uninstall drop zone leave it out.' },
      { kind: 'new', text: 'New Web Search card: a real search engine (Tavily) right on Root - results are the pages’ own snippets, tap one to open it. It needs a free key (app.tavily.com, no card, 1,000 searches a month) added under Settings → Root → Connections; the card shows how many you’ve used this month on this phone.' },
      { kind: 'new', text: 'Leaf Assistant looks things up properly: “who is…”, “what is…”, “tell me about…” read the Wikipedia summary first, with Read more (the next paragraphs), Keep it as a Wikipedia card, and Read on Wikipedia. “Search the web for…” uses the Web Search card’s key when you have one.' },
      { kind: 'new', text: 'When Leaf Assistant can’t place a question it now offers to look up exactly what you asked about - “What is the internet” → Look up “internet” - on a tap (it only goes online when you tap).' },
      { kind: 'improved', text: 'When the assistant turns a question down with the No card, it uses saved nos first and asks for a fresh one only every third time, or when it has none other to show.' },
      { kind: 'improved', text: 'The pinned tiles tray is easy to pull up again: the shorter swipe from 1.5.0 is back (the longer, more deliberate one added in 1.5.1 is gone). Swipes that start on the search bar or Leaf button still don’t pull it out.' },
      { kind: 'improved', text: 'Place searches pick the right place when a name fits several - in the Traffic card, GPS navigation, Root’s “traffic to…” and Leaf Assistant: the closest one to you comes first (every McDonald’s, Coles or IGA, and ECU’s campuses), and “Curtin”, “Curtin Uni” or “Curtin University” mean the Bentley campus unless you name another. Closest needs Leaf to already have your location; without it, the best match is used.' },
      { kind: 'improved', text: 'Stocks card: each row now says how much it’s down or up in money as well as per cent, and that it’s for today. Open the card and tap a stock for a bigger chart with 1D, 5D, 1M, 6M, 1Y and 5Y time frames (the change is measured over the one you pick), plus open, previous close, the day’s and 52-week ranges, volume and exchange.' },
      { kind: 'improved', text: 'Wikipedia card: a question like “what is the internet” now finds the article it’s about, and an open article lists related articles to jump to.' },
    ],
  },
  {
    version: '1.6.0.2',
    date: '2026-10-02',
    changes: [
      { kind: 'fixed', text: 'The pinned tiles no longer pop up by themselves when you arrive on Tiles. New setting, Settings → Tuck pinned tiles away → “Remember pull out drawer state”: off (the default), the pull-out tucks itself away when you change page or come back from an app; on, it stays as you left it. Dragging an app over from the Drawer always brings it up, so you can drop it there.' },
      { kind: 'fixed', text: 'Root: a blank gap under the cards after using the assistant or search (about the height of the keyboard). Root now makes room for the keyboard only when you type in one of its own cards; a keyboard from the assistant, the search bar, another page or Settings no longer leaves room behind. My best read of the cause - tell us if the gap still shows up.' },
      { kind: 'new', text: 'Leaf Assistant can work your Popcorn card: “next episode of Severance” (or “I watched an episode of…”), “go back an episode”, “I’m on season 2 episode 5 of…”, “mark Dune as watched” (or “tick off Dune”), “add Dune to my watchlist”, “start watching Andor”, “remove Dune from my watchlist”. Anything that only touches the card happens at once; adding a title you haven’t saved looks it up on TMDB, so it waits for a tap.' },
      { kind: 'new', text: 'Leaf Assistant takes a joke: ask it to marry or date you, be your girlfriend or boyfriend, or if it’s single, and it answers in kind - with a button to get Tinder (or open it, if you have it).' },
    ],
  },
  {
    version: '1.6.0.1',
    date: '2026-10-02',
    changes: [
      { kind: 'new', text: 'First-run setup: turning on Leaf Assistant now opens a three-page tour (what to ask, what it can do, and how to supercharge it with the embedding model and searching DuckDuckGo and Wikipedia). If you already use Leaf Assistant, a one-time prompt after updating offers the same two switches.' },
      { kind: 'improved', text: 'The Commute card is now called TransTrack. Your cards, stops and settings are unchanged, and Leaf Assistant still answers to “commute”.' },
      { kind: 'improved', text: 'With the embedding model on, Leaf Assistant’s note describes it as what it then is - a small, hyper-specific natural language processor, still not a chatbot or an LLM - instead of “not an AI”.' },
      { kind: 'improved', text: 'The search option is now “Allow Leaf Assistant to search for stuff using DuckDuckGo and Wikipedia”: a question it can’t place goes to DuckDuckGo first and Wikipedia when DuckDuckGo has nothing, and the answer is marked “From an external source”, since it isn’t Leaf Assistant itself answering.' },
    ],
  },
  {
    version: '1.6.0',
    date: '2026-10-02',
    changes: [
      { kind: 'new', text: 'Leaf Assistant: an optional embedding model (Settings → Leaf Assistant, about 8 MB, unpacked from Leaf when you switch it on, deleted when you switch it off). It runs on the phone, never goes online, and understands many more ways of saying things - like “cross bread off the shopping list” or “i have bought the fruit” - to tick, untick, remove, add or clear tasks.' },
      { kind: 'improved', text: 'Leaf Assistant’s “Also use deleted cards’ data” is now “Use data from cards that aren’t on Root”, which is what it does: it reads what those cards left saved on your phone.' },
      { kind: 'fixed', text: 'Leaf Assistant understands “tick fruit off the shopping list” (the task first, then off), not just “tick off fruit”.' },
      { kind: 'new', text: 'Leaf Assistant → “Allow Leaf Assistant to search for stuff using DuckDuckGo”: a question it can’t place is looked up on DuckDuckGo (and Wikipedia) instead of refused - the answer is marked at the bottom as coming from an external source.' },
    ],
  },
  {
    version: '1.5.6',
    date: '2026-10-02',
    changes: [
      { kind: 'improved', text: 'Media card: under the lyrics you now see the first paragraph of Genius’s article on the song, and “Read more on Genius” opens the whole article in a bottom sheet.' },
      { kind: 'improved', text: 'To do: the list’s name is always on the card in bold with a pencil - tap it to rename the list. Expanded, you can add tasks, switch lists and see every task.' },
      { kind: 'improved', text: 'Notes: collapsed, the card shows the whole page as rendered Markdown; expanded, you edit it.' },
      { kind: 'improved', text: 'Opening a drawer fades its apps in from the top, a row at a time (the first four rows), with a faint click for each.' },
      { kind: 'fixed', text: 'Commute bus map: a tracked bus is always drawn on its route, snapped to the nearest point along it, instead of off to the side where a stray GPS fix put it.' },
      { kind: 'improved', text: 'Commute rows show a clearer live or timetable icon, and no longer spell out “Timetable”.' },
      { kind: 'fixed', text: 'Media playing on a Nest Hub or other Google Home device (like “Kitchen display”) is now picked up as a live notification even when Google Home posts its control without a media session or a title. Another go - tell us if it still doesn’t show.' },
      { kind: 'improved', text: 'Sun mode: lime text is a little darker so it reads on white.' },
      { kind: 'fixed', text: 'GPS card: another go at “Finding you” and “No fix yet” - it now always checks the location permission, and asks for a network position when the GPS stays silent (indoors, say).' },
    ],
  },
  {
    version: '1.5.5',
    date: '2026-10-02',
    changes: [
      { kind: 'new', text: 'Commute: add a bus stop by its route - type the bus number (“950”), choose a direction and pick the stop; the card then shows just that route.' },
      { kind: 'new', text: 'Leaf Assistant answers “where is the 950?”, and looks things up on DuckDuckGo and Wikipedia when you ask. The Web Search card is gone.' },
      { kind: 'fixed', text: 'Commute bus map: a route that starts at your stop (like the 920 at Canning Bridge) no longer piles every bus on the stop. The map follows the trip that brings each bus in, stop by stop, so a bus 15 minutes away is drawn on its way, not already there.' },
      { kind: 'improved', text: 'Commute maps redraw far less often, so they run smoother and use less battery.' },
      { kind: 'new', text: 'Commute settings: move a stop into the group above or below with its up and down arrows, or hold its grip and drag it into another group.' },
      { kind: 'improved', text: 'Commute departures are less crowded: the status (On time, 3 min late, 2 min early) sits on the destination line, and the line under it is just the time. Buses get the same status as trains - tracked buses against the timetable, others marked Timetable - and tapping a bus shows where it is (between which stops, how many stops away).' },
      { kind: 'fixed', text: 'Commute: the group tabs stay on screen when the group you switch to is empty, so you can get back to the others.' },
    ],
  },
  {
    version: '1.5.4',
    date: '2026-10-02',
    changes: [
      { kind: 'improved', text: 'Lyric lines wrap onto the next row instead of being cut off with … in the small lyrics window.' },
      { kind: 'new', text: 'Leaf Assistant uses the command line: a question that can be put in its words is run as the command - “weather in Kenya” (weather Kenya), “what is 100 usd in eur”, “news from bbc”, “tell me about the movie Inception”, “search the web for…”, “stock price of AAPL”. Anything that goes online is a button you tap.' },
      { kind: 'new', text: 'Leaf Assistant answers “where is QF72?” / “is BA 15 late?” (the route, time left, altitude and speed) and “where am I?” (the place, how accurate it is, your speed) without adding a Flight or GPS card, with a Keep it as a card button afterwards.' },
      { kind: 'new', text: 'The Media card shows more of the music app’s own buttons - Like, Shuffle, Repeat and the rest the app offers - in a row at the bottom, under the seek bar. “Listening on <device>” sits under the seek bar too.' },
      { kind: 'improved', text: 'The connection log marks requests that Leaf Assistant started (“asked by Leaf Assistant”), and you can filter the log to just those.' },
    ],
  },
  {
    version: '1.5.3',
    date: '2026-10-02',
    changes: [
      { kind: 'fixed', text: 'Music playing on a Google Home speaker or Chromecast on your network keeps showing on the Live card, as before. (Spotify playing on another device now shows on the Media card instead of Live; this makes sure the speakers aren’t caught by that change.)' },
    ],
  },
  {
    version: '1.5.2',
    date: '2026-10-02',
    changes: [
      { kind: 'fixed', text: 'Spotify (or any music app) playing on another device no longer shows up as a Live card as well as on the Media card. And hiding an app from Live no longer takes it off the Media card - it said “nothing playing” after you did.' },
      { kind: 'new', text: 'The Media card borrows the music app’s own Like / Unlike button (a heart beside the artist) and says when it’s playing on another device (“On another device”, with the device’s name when the app gives it).' },
      { kind: 'improved', text: 'With no card for it, Leaf Assistant no longer guesses: “when’s my next train?” says it doesn’t know which trains you use and asks for a station (“next train from Claremont” works with no card), and the same for traffic (“traffic to Fremantle”), weather (“weather in Perth”), stocks (“how is Apple doing”) and scores (“NBA scores”). A new option, “Also use deleted cards’ data” (off by default), lets it also answer from what deleted cards kept - a saved drive, stations, to-do lists, notes. Settings → Card data erases that.' },
      { kind: 'new', text: 'Leaf Assistant looks things up without a card: ask “is there traffic?”, “weather in Nairobi”, “when’s my next train?”, “how are my stocks?” or “what’s in the news?” for something you haven’t got a card for and it fetches the answer the way that card would - nothing is added to Root. Afterwards a “Keep it as a card” button adds it for real, set up the same way. It goes online, so it waits until you press go. Switch it off with “Look things up without a card” in Leaf Assistant’s settings.' },
      { kind: 'improved', text: 'When Leaf Assistant can’t resolve a question and “Resolve unknown responses using NaaS” is on, the NaaS quote now appears by itself instead of waiting for Enter.' },
      { kind: 'new', text: 'More things Leaf Assistant can do: tick off, untick or remove a task (“tick off milk”), clear done tasks, set a reminder with a time (“remind me to call mum at 5pm”, “in 20 minutes”, “tomorrow at 9”), pause, resume or cancel the timer, stop, lap or reset the stopwatch, turn a card on or off or add one (“turn off the commute card”), switch theme (“switch to light”), say the date, count days (“how many days until Christmas” - your Countdown events, or Christmas, New Year, Halloween and a few more), and work out percentages (“15% of 80”). Asking to add a task with no To do card now makes the card.' },
      { kind: 'new', text: 'To do lists can be renamed from the card’s settings (the cog): a “Rename list” option for the list showing, which also works when there is only one list - it then shows its name as the card’s title. Leaf Assistant knows lists by these names.' },
    ],
  },
  {
    version: '1.5.1',
    date: '2026-10-02',
    changes: [
      { kind: 'new', text: 'Leaf Assistant answers as you type (a short pause after you stop), and can find any of your cards - ask about movies, traffic, scores, reminders, news or where you are, and it reads the right card. “What time is it in Kenya?” works for any big city or country (it uses World time’s list, nothing is looked up online).' },
      { kind: 'new', text: 'Leaf Assistant can do things with your cards: “set a timer for 5 minutes”, “add milk to my shopping list”, “take a note that…”, “pause the music”, “start the stopwatch”. Things that only touch your phone happen when you press go; anything that goes online (a flight, a movie, a stock, another city’s weather) waits behind a button you tap.' },
      { kind: 'improved', text: 'If the card a question needs is switched off - or its kind is turned off in Leaf → Cards, or you haven’t added it - Leaf Assistant says so and gives you a button to turn it on or add it, instead of answering from old data. Commute used to say “nothing is due” while switched off.' },
      { kind: 'new', text: 'Leaf Assistant is in the Leaf menu (hold the bar) and in Tiles’ and the drawer’s search bar, as well as Root’s. A new setting, “Use it for Root’s search”, makes Root’s search bar open Leaf Assistant instead.' },
      { kind: 'improved', text: 'The GPS card asks for precise location when Android only allowed approximate: an “Allow precise location” button appears, and if Android won’t ask again it opens its settings. Leaf Assistant offers the same when you ask where you are.' },
      { kind: 'fixed', text: 'Swiping up from the Leaf button or the search bar on Tiles no longer also pulls out the pinned tiles tray. It’s also harder to bring up by accident: a longer, more deliberate swipe is needed (putting it away is as easy as before).' },
      { kind: 'improved', text: 'The Commute card does much less work while it’s open: the day’s timetable is no longer searched again on every update, which should stop it slowing the phone down.' },
    ],
  },
  {
    version: '1.5.0',
    date: '2026-10-02',
    changes: [
      { kind: 'new', text: 'Leaf Assistant (off by default - choose it in the first-run setup, the update prompt, or Settings): ask your cards a question - “when’s my next train?”, “what’s on my shopping list?”, “how’s the weather?”, “open my notes” - and it answers in a line (“Cottesloe in 4 min”) or jumps to the card. It isn’t an AI or an LLM: a small on-phone engine matches your words to a fixed list of things it can do, it never goes online by itself, only reads your cards, and anything else gets a plain “I can only answer from your cards”. Ask from the sparkle in Root’s search bar, or type a question into it.' },
      { kind: 'new', text: '“Resolve unknown responses using NaaS” (Leaf Assistant settings, off by default): when a question can’t be resolved, the answer comes from the No card instead. It needs the No card switched on, and is the one thing the assistant does that goes online.' },
      { kind: 'new', text: 'After updating, a one-time prompt tours the settings worth a look: Leaf Assistant, switching cards off, and the cards that have changed most since 1.3.' },
      { kind: 'improved', text: 'Trains and buses on the Commute maps now glide from one position to the next instead of jumping every few seconds, and a train’s arrow swings round smoothly as it turns. If a live reading puts one somewhere quite different from the timetable, it slips across quickly rather than crawling.' },
      { kind: 'new', text: 'GPS navigation: expand the GPS card and tap Go, search for a place, and pick from the ways there (with live traffic, arrival time and delay). It follows you turn by turn - the next turn and how far off, the street, the speed limit, your speed, and the time you’ll arrive - with spoken directions, rerouting if you leave the route, a quicker way if traffic builds, and an arrival. Uses the TomTom key you already have for Traffic.' },
      { kind: 'new', text: 'While navigating, the next turn rides at the top of every Leaf page (tap it to return to the card), the GPS card can’t be pinned and won’t go to sleep. Optional warnings for fixed speed cameras OpenStreetMap has marked on your route (GPS card settings; off by default).' },
      { kind: 'improved', text: 'The GPS map now turns to your heading, so the way you’re going is always up, and zooming out no longer leaves empty edges - a coarse map sits underneath while sharper tiles load.' },
      { kind: 'fixed', text: 'After leaving Leaf and coming back, the pinned tiles shelf could be out of step with itself: gone from the screen but still thinking it was up, so swiping up did nothing until you swiped down and up again. It now comes back as it was, and a swipe always follows what’s actually on screen.' },
    ],
  },
  {
    version: '1.4.9',
    date: '2026-10-02',
    changes: [
      { kind: 'new', text: 'Connection log (Settings → Advanced): when on, a log of every request Leaf makes - its name and what it’s for, the endpoint (keys hidden), Real or Fake API, whether it was manual or polled, the gap since the last one like it, how long it took and what came back. Filter by service, purpose, card or what the phone was doing; a summary shows requests an hour per service, who asks the most, and how many came while nobody was looking.' },
      { kind: 'new', text: 'Each logged request notes where the app was: which page, whether the card was pinned on Tiles, whether Leaf was in the background, and whether the phone was locked or the screen off. The log is capped (100 to 1000 requests, 400 by default), shows its size, can switch itself off after a time, and can be shared as text.' },
    ],
  },
  {
    version: '1.4.8',
    date: '2026-10-02',
    changes: [
      { kind: 'improved', text: 'The cards menu on the left edge sits lower, near your thumb, and the cards stack up from the bottom - each one the full width of the screen. The screen frosts over behind it, darkened or lightened to suit your theme.' },
    ],
  },
  {
    version: '1.4.7',
    date: '2026-10-02',
    changes: [
      { kind: 'improved', text: 'The cards menu is back on the left edge: tap the faint bar and the cards slide out of the edge one by one, fanning out from the middle. With “Pinned cards in the flyout menu” on (Settings), each pinned strip has its card’s title above it; off, you get just each widget’s name.' },
      { kind: 'fixed', text: 'The faint haptic clicks as the menu opens (up to three, on phones with rich haptics) are now spaced out so each is felt, instead of firing together.' },
    ],
  },
  {
    version: '1.4.6',
    date: '2026-10-02',
    changes: [
      { kind: 'new', text: 'GPS card: your location on a map that is the card, following you - zoomed right in when you’re still, pulling out as you speed up - with your speed in a pill along the bottom (km/h or mph). It only listens to the GPS while it’s on screen.' },
      { kind: 'new', text: 'Nearby flights on the GPS card (off by default, in its settings): planes within about 30 nautical miles show as icons with where they’re going, where they’re from and their flight code. It asks the free adsb.lol and adsb.fi trackers, which sends them where you are.' },
      { kind: 'new', text: 'Choose which cards sleep when idle (Settings → Switch idle cards off → Cards that sleep): Transperth, nearby traffic and GPS by default; weather and the rest stay awake unless you pick them. “Turn them back on at” now uses a real time picker.' },
      { kind: 'improved', text: 'The cards menu now lives at the bottom of Root: a faint bar above the chips that opens when tapped, the cards flying out of it one by one (with a few very faint clicks on phones with rich haptics). Each row is the card’s pinned strip with its live info - turn that off in Settings (“Pinned look in the cards menu”) for plain names.' },
      { kind: 'improved', text: 'Cards expand and collapse with a spring and the veil melts away as the content settles in, instead of a quick fade.' },
      { kind: 'new', text: 'Notes: export uses Android’s folder picker (no storage-wide permission), headings go six levels deep, lines you aren’t editing show as rendered Markdown, and “Share as PDF” makes a PDF in Leaf’s design. A heading as the first line no longer puts its # in the page tab or file name.' },
      { kind: 'improved', text: 'Kept lyrics and Genius summaries now show their size in Settings → Card data (under Media), and can be cleared there.' },
    ],
  },
  {
    version: '1.4.5',
    date: '2026-10-01',
    changes: [
      { kind: 'new', text: 'Commute’s maps show trains and buses going out as well as in: ones that have just left your station or stop run on from it (dashed, “3m ago”), a couple of stops, placed from the timetable. Bus stops need the timetable re-extracted once (it happens by itself).' },
      { kind: 'improved', text: 'Realtime buses use the bus’s real GPS position: the map snaps each tracked bus onto its route, then moves it along by the timetable’s timings until the next fix corrects it, so a bus that’s been held up shows as held up.' },
      { kind: 'improved', text: 'Trains are checked at a few moments on their way in (about 20, 12, 8, 5, 3 and 1.5 minutes before they’re due) instead of followed - what matters is when one arrives and how late. Buses are still followed more closely as they near.' },
      { kind: 'new', text: '“Rest between trains” in the Transperth settings (on by default): when the timetable says nothing is due for 15 minutes or more, Leaf checks only every 3 to 5 minutes.' },
    ],
  },
  {
    version: '1.4.4',
    date: '2026-10-01',
    changes: [
      { kind: 'new', text: 'Transperth settings in Commute: choose how often live trains are checked (Gentle 90 s, Normal 60 s, Fast 45 s), whether checks speed up as a train nears, or switch live trains off to use the timetable alone. They apply to every Commute card, with a cap on requests a minute.' },
      { kind: 'fixed', text: 'Transperth’s live-train feed was still refusing requests. Leaf now checks less often, and when Transperth says it’s busy it waits (5 minutes, doubling up to 30) and remembers that wait if you close and reopen the app. Trains show the timetable meanwhile.' },
      { kind: 'improved', text: 'Commute’s settings are tidier: four sections (Stops, Map, Transperth, Leave alert) with one open at a time, stops as compact rows with a pencil for their details, and groups edited from their own pencil.' },
    ],
  },
  {
    version: '1.4.3',
    date: '2026-10-01',
    changes: [
      { kind: 'new', text: 'Commute mixes Transperth’s live times with the downloaded timetable. Live trains use the timetable’s exact second instead of the board’s rounded minute; a train that isn’t tracked yet is shifted by how late the last tracked one is (fading, marked ~); timetable trains continue the list past what the live board shows; and one missing from a healthy board shows “not on Transperth’s board - may be cancelled”. A live train the timetable has never heard of says so.' },
      { kind: 'new', text: 'When Transperth can’t be reached (offline) or is limiting requests, trains fall back to the timetable, shifted by the lateness last seen, and the card says so. Cards with train stations now download the timetable too (about 28 MB once, then a weekly check).' },
      { kind: 'new', text: 'Leaf learns how late each line usually runs at each station and time of day, and uses that when nothing recent is known.' },
      { kind: 'new', text: 'Realtime buses get the same treatment: a bus that isn’t tracked takes the lateness of its route’s last tracked bus, or how late it usually runs.' },
      { kind: 'new', text: 'A “Check for updates” button for the timetable in Commute’s settings, with when it was last checked.' },
    ],
  },
  {
    version: '1.4.2',
    date: '2026-10-01',
    changes: [
      { kind: 'improved', text: 'On the Media card the lyrics sit in a window that glides to the line being sung as the song moves on (the highlight fades between lines), and you can scroll through the rest - it stays out of your way while you swipe, then bounces back to the current line after a second (full screen has a taller window). The Genius overview is now a row that opens a bottom sheet.' },
      { kind: 'improved', text: 'Settings → Connections now tests keys for Genius, YouTube, TomTom and TMDB when you save them (and once when the sheet opens): “Connected” means the service accepted it, “Not working” means it was turned down.' },
    ],
  },
  {
    version: '1.4.1',
    date: '2026-10-01',
    changes: [
      { kind: 'fixed', text: 'Transperth was refusing train times (“Too many requests”) after the faster checks added in 1.4.0. Commute is now much gentler: every 45 seconds normally, and only while you’re on Root with the card open does it speed up as a train gets close (30 seconds under 5 minutes, 20 under 2). Across all cards it makes at most 5 requests a minute, nearest-due first. When Transperth says it’s busy every station now waits together (2 minutes, doubling up to 20), and the refresh button says how long is left instead of trying.' },
      { kind: 'improved', text: 'On Commute, where a train is now (“Now at Bayswater · 3 stops away…”) shows only when you tap that train. The “Live from Transperth” line is fainter.' },
      { kind: 'new', text: 'More songs have lyrics: if LRCLIB hasn’t got one, Leaf tries lyrics.ovh (plain text, not timed). No keys needed.' },
      { kind: 'improved', text: 'Lyrics and Genius overviews that were found are kept on the phone, so each song is only looked up once.' },
      { kind: 'fixed', text: 'When lyrics or the Genius overview can’t load, the Media card now says why (for example “LRCLIB: HTTP 403”) instead of showing nothing, and tries again next time instead of remembering the failure.' },
    ],
  },
  {
    version: '1.4.0',
    date: '2026-10-01',
    changes: [
      { kind: 'new', text: 'Switch cards off: weather, stocks, sports, flight, commute, traffic and news have a power action. A card that’s off collapses to its title with a “Turn on” button, and nothing of it fetches, polls or notifies. It remembers if it was pinned and pins itself again when it comes back; expanding it turns it back on.' },
      { kind: 'new', text: 'Idle cards: “Switch idle cards off” in Settings turns off cards you haven’t opened or tapped for the time you set, and “Turn them back on at” wakes only the ones the timer switched off. A card you’re viewing open on Root, or full screen, doesn’t count as idle. Each card has a “Switch off when idle” opt-out.' },
      { kind: 'new', text: 'Reminders card: each reminder rings as a system notification at its time, even with Leaf closed. Pick a quick time chip or set a custom time.' },
      { kind: 'new', text: 'Jump menu: a handle on the left edge of Root slides out a list of your cards - tap one to scroll to it.' },
      { kind: 'new', text: 'Notes show Markdown styled as you type, with a toolbar along the bottom of the card and a small bar over selected text (its position is estimated, so it may sit slightly off). Export a note as .md to Documents/Leaf when Leaf has All files access, otherwise to a folder you pick, or share it.' },
      { kind: 'new', text: 'Lyrics on the Media card from LRCLIB: three lines when expanded, following the song when the lyrics are timed, and everything full screen. A Genius overview is available too - add a token in Settings → Connections → Genius.' },
      { kind: 'new', text: 'Stopwatch: tap a lap’s name to label it.' },
      { kind: 'improved', text: 'Progress bars ease between values on the pinned lines, the flight route and live notifications.' },
      { kind: 'improved', text: 'Live notifications show the app’s icon and name at the top-left, small and faint, and the action buttons are frosted.' },
      { kind: 'improved', text: 'Pinned tiles come up by themselves when you arrive on Tiles from another page; coming back from an app leaves them as they were.' },
      { kind: 'new', text: 'Commute groups: make groups in a card’s settings (“To work”, “From work”…), move stops between them and reorder stops and groups with the arrows. The card shows the groups as tabs, and a pinned stop names its group.' },
      { kind: 'improved', text: 'Commute’s train and bus times say how fresh they are (“Live from Transperth · 12s ago”). If a refresh has failed or Transperth is busy, the times are marked ~ and say so instead of quietly showing old ones; a train that’s only on the timetable (not tracked yet) is marked ~ too. Tap that line to refresh the card’s times right away (allowed once a minute, apart from the automatic checks).' },
      { kind: 'improved', text: 'The closer the next train or bus, the more often Commute checks for changes: every 30 seconds, then 20 under 10 minutes, then 10 under 3 minutes - so a late or cancelled one shows sooner. Across all cards it never makes more than 12 requests a minute, nearest-due first, to stay gentle on Transperth.' },
      { kind: 'improved', text: 'Commute’s maps spread the stations over the whole width and height of the card instead of a square in the middle.' },
      { kind: 'fixed', text: 'Another go at blank Drawer icons: icons reload after you come back from another app.' },
    ],
  },
  {
    version: '1.3.6',
    date: '2026-10-01',
    changes: [
      { kind: 'new', text: 'Realtime bus times in Commute (experimental, off by default): turn on “Realtime buses” in the card’s settings to use Transperth’s tracked times. It’s an unofficial feed that isn’t supported and can stop working, so the card falls back to the timetable whenever it fails, and polls gently (about every 20 seconds while you’re looking, backing off on errors). Turn it off to use the timetable alone.' },
      { kind: 'fixed', text: 'Buses that start at a station now show on Commute’s bus map, waiting at the stop - and ones that lay over at a hub such as a train or university station are placed at the station until they leave.' },
      { kind: 'improved', text: 'Commute’s maps redraw every few seconds and keep their still parts (grid, routes, stops) between redraws, so they’re lighter to draw.' },
      { kind: 'improved', text: 'The weather card shows Australian states as WA, NSW, VIC and so on.' },
      { kind: 'improved', text: 'Under the Realtime buses setting, a line says what the feed is doing: connecting, connected, or why it fell back to the timetable. The app now sends Transperth’s session cookie itself, another go at the feed failing on the phone.' },
      { kind: 'fixed', text: 'Another go at My Collection wallpapers not applying: a failed try no longer leaves an empty file behind, and if one still can’t be set, a message now says why.' },
    ],
  },
  {
    version: '1.3.5',
    date: '2026-10-01',
    changes: [
      { kind: 'new', text: 'Bus stops in Commute have the live notification button too: a countdown to the next bus from the timetable (approximate - buses aren’t tracked).' },
      { kind: 'new', text: 'Each stop has a map zoom in Commute’s settings, so its map can be closer in or wider out.' },
      { kind: 'new', text: 'Tap a pinned Commute card to move along to your next stop (long-press opens the card).' },
      { kind: 'fixed', text: 'When a line has no more trains for the night, Commute says so - or what Transperth says is wrong with the line, such as a closure - with when the next train is from the timetable, instead of “Transperth doesn’t know” the station. With nothing running, it stops asking Transperth until shortly before then.' },
      { kind: 'improved', text: 'A bus stop name like “Kent St Before Smith Rd” puts where on the road it is on its own line, on the card and on the bus map.' },
      { kind: 'fixed', text: 'Commute’s service alerts no longer show an old open-ended alert for weeks: one with no end date stays for a day after it starts.' },
    ],
  },
  {
    version: '1.3.4',
    date: '2026-10-01',
    changes: [
      {
        kind: 'new',
        text: 'Commute shows Transperth’s service alerts for the lines and bus routes on the card - only today’s and tomorrow’s, and only ones that touch your stops. An open-ended alert stays for a day after it starts. Tap one to read it.',
      },
      {
        kind: 'new',
        text: 'Commute has a map for bus stops too: the buses due, placed from the timetable along the stops they come in by (approximate - buses aren’t tracked), with the route’s stops named.',
      },
      {
        kind: 'new',
        text: 'With several stops, Commute’s maps are a carousel you swipe, or tap a stop to bring its map up. Settings → Layout can show a map under each stop instead.',
      },
      {
        kind: 'improved',
        text: 'The leave alert no longer needs Google Maps. A free OpenRouteService key (Settings → Connections) gives real walking, cycling and driving routes; without one it estimates from the distance. The Transit option is gone - an alert that used it now counts a walk to the stop.',
      },
      { kind: 'improved', text: 'Settings → Card data now counts Commute’s downloaded bus timetable, and clearing Commute’s data deletes it (the next download is a fresh one).' },
    ],
  },
  {
    version: '1.3.3',
    date: '2026-09-30',
    changes: [
      {
        kind: 'improved',
        text: 'Deleting a card no longer throws away what it held: notes, to-dos, what you’ve watched and the rest are kept, and come back when you add the card again. A deleted card doesn’t run, refresh or notify. Leaf → Cards shows what’s kept and lets you forget it.',
      },
      {
        kind: 'new',
        text: 'Settings → Card data lists every card holding saved data - on Root or kept from a deleted card - with its size, and a button to clear it, for one card or all of them.',
      },
      { kind: 'fixed', text: 'Deleting a running timer now cancels its alarm, so it can’t ring after the card is gone.' },
      {
        kind: 'fixed',
        text: 'The search bar can no longer go missing: it is never hidden any more. Search now opens its own copy of the bar on top and takes it away again, and coming back from another app always closes search.',
      },
    ],
  },
  {
    version: '1.3.2',
    date: '2026-09-30',
    changes: [
      { kind: 'new', text: 'Leaf settings is now an app in the drawer and in search: tap it to open Settings, or pin it like any other app.' },
      { kind: 'fixed', text: 'Leaf now only ever runs one window: after an update, pressing Open in the installer and then Home no longer leaves a second copy running, and Leaf stays out of Recents.' },
      { kind: 'fixed', text: 'Another go at the search bar going missing: when you open an app from search, the bar is now fully back in place before Leaf leaves the screen.' },
    ],
  },
  {
    version: '1.3.1',
    date: '2026-09-30',
    changes: [
      { kind: 'new', text: 'Weather can use your location: “Use my location” in the city picker, and the card then follows you as you move.' },
      { kind: 'improved', text: 'Fields, chips and tiles inside cards are translucent like the drawer’s tiles, instead of solid black.' },
      { kind: 'new', text: 'Full-screen cards have pin, settings and delete along the top, beside the X.' },
    ],
  },
  {
    version: '1.3.0',
    date: '2026-09-30',
    changes: [
      { kind: 'new', text: 'Countdown card: name an event, pick its date, and see how many days are left.' },
      { kind: 'new', text: 'Weather, when open, now shows sunrise and sunset, the chance of rain, UV index, air quality and the moon’s phase.' },
      { kind: 'new', text: 'Wikipedia opens on today’s featured article and what happened on this day, until you search for something.' },
      { kind: 'new', text: 'Web search card with results right in the card - pick Serper or Tavily and add a key under Connections.' },
      { kind: 'improved', text: 'Cards that are removed from Leaf are now cleaned out of your saved setup automatically, backups included.' },
      { kind: 'removed', text: 'The Brave card - its search needs a paid plan. Web search replaces it.' },
      { kind: 'fixed', text: 'Another go at the search bar going missing after opening an app from search.' },
      { kind: 'new', text: 'What’s new: this list, in Settings and after every update.' },
    ],
  },
  {
    version: '1.2.0',
    date: '2026-09-30',
    changes: [
      { kind: 'new', text: 'Screen time card: today’s total and the apps you used most.' },
      { kind: 'new', text: 'Rename any app and give it your own icon - from your gallery, or from any installed icon pack (browse a whole pack, or pick the one it has for that app).' },
      { kind: 'new', text: 'YouTube card shows search results in the card once you add a YouTube key under Connections.' },
      { kind: 'new', text: 'DuckDuckGo card for instant answers, and a Wikipedia card that opens articles full screen.' },
      { kind: 'new', text: 'Choose which cards Leaf offers: Leaf → Cards on Root, or Settings → Cards.' },
      { kind: 'new', text: 'A tour of everything Leaf does: Settings → Take the tour.' },
      { kind: 'fixed', text: 'With drawers set to the top, they now rise into the space the pinned cards leave when the shelf comes up.' },
      { kind: 'fixed', text: 'Back from Root or Drawer returns to Tiles, and on Tiles it stays put instead of leaving the launcher.' },
      { kind: 'fixed', text: 'The pinned shelf remembers it was open after you launch an app from it.' },
    ],
  },
  {
    version: '1.1.2',
    date: '2026-09-30',
    changes: [
      { kind: 'fixed', text: 'Drawers rise into the freed space when the pinned shelf comes up (with drawers at the top).' },
      { kind: 'fixed', text: 'The search bar is put back whenever you come home.' },
    ],
  },
  {
    version: '1.1.1',
    date: '2026-09-30',
    changes: [
      { kind: 'improved', text: 'The frosted cover behind the pinned shelf sits lower.' },
      { kind: 'fixed', text: 'Drawers now lift into the space left by folded pinned cards after visiting Settings.' },
      { kind: 'improved', text: 'Hold an app in search to open its sheet, just like holding its tile.' },
    ],
  },
];
