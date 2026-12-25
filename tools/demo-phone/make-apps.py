#!/usr/bin/env python3
"""
Placeholder apps for the demo emulator: the names, package ids and launcher activities of apps people really have, so icon packs
theme them, and a plain screen inside. They're only for recording Leaf. Never install them on a phone someone uses.

make-apps.py <icon pack apk> <simple-icons folder> <output folder>

Needs ANDROID_HOME (build-tools, a platform) and a JDK. Icons: simple-icons (CC0) where it has one, else the icon pack's.
"""
import json, os, re, subprocess, sys, tempfile, zipfile
from pathlib import Path

HERE = Path(__file__).parent
pack, simple, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
sdk = Path(os.environ['ANDROID_HOME'])
tools = sorted((sdk / 'build-tools').iterdir())[-1]
jar = sorted((sdk / 'platforms').iterdir())[-1] / 'android.jar'
out.mkdir(parents=True, exist_ok=True)


def run(*args):
    done = subprocess.run([str(a) for a in args], capture_output=True, text=True)
    if done.returncode: sys.exit(f'{args[0]} {args[1]}: {done.stderr or done.stdout}')
    return done.stdout


ACTIVITY = '''package leaf.demo;
public class Main extends android.app.Activity {
  protected void onCreate(android.os.Bundle b) {
    super.onCreate(b);
    int colour = getResources().getColor(getResources().getIdentifier("brand", "color", getPackageName()), null);
    getWindow().setStatusBarColor(colour); getWindow().setNavigationBarColor(colour);
    android.widget.FrameLayout all = new android.widget.FrameLayout(this);
    all.setBackgroundColor(colour);
    android.widget.ImageView icon = new android.widget.ImageView(this);
    icon.setImageResource(getResources().getIdentifier("glyph", "drawable", getPackageName()));
    int size = (int) (96 * getResources().getDisplayMetrics().density);
    all.addView(icon, new android.widget.FrameLayout.LayoutParams(size, size, android.view.Gravity.CENTER));
    setContentView(all);
  }
}'''

work = Path(tempfile.mkdtemp())
(work / 'src').mkdir(); (work / 'src/Main.java').write_text(ACTIVITY)
run('javac', '--release', '11', '-cp', jar, '-d', work / 'classes', work / 'src/Main.java')
run(tools / 'd8', '--lib', jar, '--output', work, work / 'classes/leaf/demo/Main.class')
key = out / 'demo.keystore'
if not key.exists():
    run('keytool', '-genkeypair', '-keystore', key, '-storepass', 'leafdemo', '-alias', 'demo', '-keyalg', 'RSA', '-validity', '10000', '-dname', 'CN=Leaf demo')

archive = zipfile.ZipFile(pack)
themed = archive.read('assets/appfilter.xml').decode()
files = {}
name = None
for line in run(tools / 'aapt2', 'dump', 'resources', pack).splitlines():
    if m := re.search(r'resource \S+ drawable/(\S+)', line): name = m[1]
    elif name and (m := re.search(r'\(file\) (\S+\.(?:png|webp))', line)): files[name] = m[1]
known = {i['slug'] if 'slug' in i else re.sub(r'[^a-z0-9]', '', i['title'].lower()): i['hex'] for i in json.loads((simple / 'data/simple-icons.json').read_text())}
COLOURS = {'commbank': 'FFCC00', 'linkedin': '0A66C2', 'amazon': 'F4F4F4', 'microsoftteams': '5059C9', 'microsoftoutlook': '0F6CBD', 'slack': '4A154B', 'openai': 'FFFFFF', 'auspost': 'DC1928', 'iview': '0E1B2C', 'disneyplus': '0B1F5B'}

for package, label, slug in json.loads((HERE / 'apps.json').read_text()):
    found = re.findall(r'ComponentInfo\{' + re.escape(package) + r'/([^}]*)\}"[^>]*drawable="([^"]*)"', themed)
    if not found: print('the icon pack has nothing for', package); continue
    # The activity most of the pack's entries agree on, over seasonal and modded ones. (Leaf also matches a pack by package alone.)
    drawables = [d for _, d in found]
    drawable = max(set(drawables), key=drawables.count)
    names = [a for a, d in found if d == drawable]
    activity = next((a for a in names if not re.search(r'jojoy|aiwu|byfen|pollock', a) and re.fullmatch(r'[A-Za-z_]\w*(\.[A-Za-z_]\w*)+', a)), f'{package}.Launcher')
    res = work / package / 'res'
    for d in ('drawable', 'mipmap-anydpi', 'values'): (res / d).mkdir(parents=True, exist_ok=True)
    svg = simple / f'icons/{slug}.svg'
    colour = known.get(slug, COLOURS.get(slug, '303030')) if svg.exists() else COLOURS.get(slug, 'F2F2F2')
    light = sum(int(colour[i:i + 2], 16) * w for i, w in ((0, .3), (2, .59), (4, .11))) > 170
    if svg.exists():
        path = re.search(r' d="([^"]+)"', svg.read_text())[1]
        shape = f'<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="%ddp" android:height="%ddp" android:viewportWidth="%d" android:viewportHeight="%d"><group android:translateX="%d" android:translateY="%d"><path android:fillColor="{"#FF111111" if light else "#FFFFFFFF"}" android:pathData="{path}"/></group></vector>'
        (res / 'drawable/glyph.xml').write_text(shape % (96, 96, 24, 24, 0, 0))
        (res / 'drawable/front.xml').write_text(shape % (108, 108, 60, 60, 18, 18))
    else:
        (res / f'drawable/glyph{Path(files[drawable]).suffix}').write_bytes(archive.read(files[drawable]))
        (res / 'drawable/front.xml').write_text('<inset xmlns:android="http://schemas.android.com/apk/res/android" android:drawable="@drawable/glyph" android:inset="22%"/>')
    (res / 'mipmap-anydpi/icon.xml').write_text('<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/brand"/><foreground android:drawable="@drawable/front"/></adaptive-icon>')
    (res / 'values/v.xml').write_text(f'<resources><color name="brand">#{colour}</color></resources>')
    manifest = work / package / 'AndroidManifest.xml'
    manifest.write_text(f'''<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="{package}" android:versionCode="1" android:versionName="demo">
<uses-sdk android:minSdkVersion="26" android:targetSdkVersion="34"/>
<application android:label="{label}" android:icon="@mipmap/icon" android:theme="@android:style/Theme.DeviceDefault.NoActionBar">
<activity android:name="leaf.demo.Main" android:exported="true"/>
<activity-alias android:name="{activity}" android:targetActivity="leaf.demo.Main" android:exported="true"><intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity-alias>
</application></manifest>''')
    apk = work / package / 'a.apk'
    run(tools / 'aapt2', 'compile', '--dir', res, '-o', work / package / 'res.zip')
    run(tools / 'aapt2', 'link', '-o', apk, '-I', jar, '--manifest', manifest, work / package / 'res.zip')
    with zipfile.ZipFile(apk, 'a') as z: z.write(work / 'classes.dex', 'classes.dex')
    run(tools / 'zipalign', '-f', '4', apk, work / package / 'b.apk')
    run(tools / 'apksigner', 'sign', '--ks', key, '--ks-pass', 'pass:leafdemo', '--out', out / f'{package}.apk', work / package / 'b.apk')
    print(package, activity, drawable)
