"""Sets Leaf up on an emulator as a phone someone lives with, for recording clips.

    python3 tools/demo-phone/pose.py <adb> <emulator serial> <wallpaper.jpg>

The emulator needs root (a Google APIs image), Leaf opened once since the apps were installed (make-apps.py), and the
Delta icon pack. It replaces Leaf's cards, tiles and look there: only for a phone kept for this.
"""
import json
import subprocess
import sys
import tempfile
import time
from datetime import date, datetime, timedelta
from pathlib import Path

import mmkv

adb, serial, wallpaper = sys.argv[1:4]
if not serial.startswith('emulator-'):
    sys.exit('Only for an emulator')

APP = 'com.harshpatel.leaf'
FILES = f'/data/data/{APP}/files'
DELTA = 'website.leifs.delta.foss'


def run(*args):
    return subprocess.run([adb, '-s', serial, *args], check=True, capture_output=True, stdin=subprocess.DEVNULL).stdout


run('root')
time.sleep(2)
folder = Path(tempfile.mkdtemp())
# Android starts its home app again as soon as it's stopped, so what's copied can be half-written: go again if it is.
for go in range(8):
    run('shell', 'am', 'force-stop', APP)
    for name in ('canopy-store', 'canopy-store.crc'):
        run('pull', f'{FILES}/mmkv/{name}', str(folder / name))
    meta = (folder / 'canopy-store.crc').read_bytes()
    try:
        saved = mmkv.read((folder / 'canopy-store').read_bytes(), meta)
        break
    except ValueError:
        time.sleep(2)
else:
    sys.exit('Could not read what Leaf has saved')
owner = run('shell', 'stat', '-c', '%U:%G', FILES).decode().strip()


def put(name, state, version=0):
    """Lays these over what a store has saved."""
    old = json.loads(saved[name]) if name in saved else {'state': {}, 'version': version}
    old['state'].update(state)
    saved[name] = json.dumps(old, ensure_ascii=False, separators=(',', ':'))


# Early evening, whatever the time is here: the times on the cards then go with the status bar and the picture.
evening = datetime.now().replace(hour=20, minute=12, second=0)
run('shell', 'settings', 'put', 'global', 'auto_time', '0')
run('shell', 'date', evening.strftime('%m%d%H%M%Y.%S'))
now = int(evening.timestamp() * 1000)
MINUTE = 60_000
day = lambda ahead: (date.today() + timedelta(days=ahead)).isoformat()
task = lambda i, text, done=False: {'id': f't{i}', 'text': text, 'done': done}

put('canopy.ui', {
    'theme': 'dark', 'surfaceStyle': 'glass', 'accent': '#8FD3FF', 'fontFamily': 'jost', 'iconSource': 'iconpack',
    'onboarded': True, 'settingsTourSeen': True, 'homePromptPending': False, 'folderOpen': 'full', 'useDrawers': True,
    'hidePinnedTiles': False, 'drawerVertical': 'bottom', 'drawerHorizontal': 'left', 'pinnedStripOnRoot': False, 'autoPinLive': False, 'messageStrip': True, 'glanceOff': ['calls'],
}, 5)
put('canopy.iconPacks', {'selectedPacks': [DELTA]})
put('canopy.background', {'source': 'photo', 'photoUri': f'file://{FILES.replace("/data/data", "/data/user/0")}/demo-wallpaper.jpg', 'presetId': None, 'unsplash': None, 'seed': None})
put('canopy.assistant.v1', {'enabled': True, 'superchargeSeen': True})
put('canopy.root', {'archived': {}, 'disabledWidgets': [], 'foldedGroups': [], 'cards': [
    {'id': f'demo_{kind}', 'type': kind, 'collapsed': collapsed, 'updatedAt': now - 6 * MINUTE, 'data': data}
    for kind, collapsed, data in [
        ('countdown', True, {'events': [{'id': 'e1', 'name': 'Rottnest', 'date': day(5)}, {'id': 'e2', 'name': 'Albany', 'date': day(21)}]}),
        ('worldtime', True, {'zones': ['Europe/London', 'Asia/Tokyo', 'America/New_York']}),
        ('screentime', False, {'count': 3}),
        ('weather', True, {'place': {'name': 'Perth', 'admin': 'Western Australia', 'country': 'Australia', 'latitude': -31.95, 'longitude': 115.86, 'timezone': 'Australia/Perth'}}),
        ('todo', False, {'list': 0, 'lists': [{'id': 'l1', 'name': 'Shopping list', 'items': [task(1, 'Coffee', True), task(2, 'Sourdough'), task(3, 'Mangoes'), task(4, 'Birthday candles')]}]}),
    ]
]})
put('canopy.pinned', {'items': [
    *({'id': f'pin_card_{card}', 'kind': 'card', 'cardId': f'demo_{card}'} for card in ('weather',)),
    *({'id': f'pin_{app}', 'kind': 'app', 'packageName': app} for app in ('com.google.android.dialer', 'com.whatsapp', 'com.android.chrome', 'com.spotify.music', 'com.android.camera2')),
]})
drawer = lambda name, icon, *apps: {'id': f'demo_{icon}', 'name': name, 'iconKey': icon, 'packageNames': list(apps)}
put('canopy.tiles', {'tileSettings': {}, 'drawers': [
    drawer('Social', 'social', 'com.whatsapp', 'com.instagram.android', 'com.discord', 'com.reddit.frontpage', 'com.snapchat.android', 'com.zhiliaoapp.musically', 'org.telegram.messenger', 'com.facebook.orca', 'com.twitter.android', 'com.bereal.ft'),
    drawer('Watch & listen', 'entertainment', 'com.spotify.music', 'com.netflix.mediaclient', 'com.google.android.youtube', 'au.net.abc.iview', 'com.disney.disneyplus', 'com.audible.application', 'com.shazam.android', 'tv.twitch.android.app'),
    drawer('Work', 'briefcase', 'com.google.android.gm', 'com.Slack', 'com.microsoft.teams', 'notion.id', 'com.google.android.calendar', 'com.google.android.apps.docs', 'com.github.android', 'com.linkedin.android'),
    drawer('Out & about', 'favorites', 'com.google.android.apps.maps', 'com.ubercab', 'com.ubercab.eats', 'com.airbnb.android', 'com.strava', 'com.booking', 'com.google.android.apps.translate'),
    drawer('Money & shops', 'shopping', 'com.commbank.netbank', 'com.woolworths', 'com.amazon.mShop.android.shopping', 'com.ebay.mobile', 'com.ingka.ikea.app', 'com.paypal.android.p2pmobile', 'com.google.android.apps.walletnfcrel'),
]}, 2)
# Limits are pressed into service by hand, on screen: Instagram has the one that's shown.
put('canopy.wellbeing.v1', {'enabled': True, 'limits': {'com.instagram.android': {'mode': 'gentle', 'minutes': 0, 'waitSeconds': 4, 'windowMinutes': 2}, 'com.zhiliaoapp.musically': {'mode': 'strict', 'minutes': 20, 'waitSeconds': 15, 'windowMinutes': 2}}})

store, crc = mmkv.write(saved, meta)
(folder / 'canopy-store').write_bytes(store)
(folder / 'canopy-store.crc').write_bytes(crc)
run('shell', 'am', 'force-stop', APP)
for name in ('canopy-store', 'canopy-store.crc'):
    run('push', str(folder / name), f'{FILES}/mmkv/{name}')
run('push', wallpaper, f'{FILES}/demo-wallpaper.jpg')
run('shell', f'chown {owner} {FILES}/mmkv/* {FILES}/demo-wallpaper.jpg; chmod 600 {FILES}/mmkv/*; restorecon -R {FILES}')
run('shell', 'am', 'force-stop', APP)
for permission in ('appops set {} GET_USAGE_STATS allow', 'pm grant {} android.permission.READ_CALENDAR'):
    subprocess.run([adb, '-s', serial, 'shell', permission.format(APP)], stdin=subprocess.DEVNULL, capture_output=True)
# A status bar with nothing to say but the time.
run('shell', 'settings', 'put', 'global', 'sysui_demo_allowed', '1')
for command in ('enter', 'clock -e hhmm 2012', 'battery -e level 82 -e plugged false', 'network -e wifi show -e level 4 -e fully true', 'network -e mobile hide', 'notifications -e visible false'):
    run('shell', f'am broadcast -a com.android.systemui.demo -e command {command}')
run('shell', f'cmd role add-role-holder android.app.role.HOME {APP}')
run('shell', 'input', 'keyevent', 'HOME')
run('shell', 'cmd', 'uimode', 'night', 'yes')
print('Posed')
