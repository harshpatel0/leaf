#!/usr/bin/env python3
"""Records a clip of Leaf on an emulator that draws in software.

Leaf has to be the slow build (slow-build.sh, same SLOW): the clip is recorded in real time while everything moves slowly,
then sped up, so a few frames a second come out as a smooth clip. Times in a script are clip time, in seconds.

    python3 record.py <adb> <serial> <out.mp4> <script.json> [--slow 6]

script.json: {"length": 6, "do": [[at, "tap", x, y], [at, "swipe", x1, y1, x2, y2, seconds], [at, "hold", x, y, seconds],
              [at, "key", "BACK"], [at, "text", "words"], [at, "shell", "any command"]]}
"""
import json
import subprocess
import sys
import threading
import time

adb, serial, out, script = sys.argv[1:5]
slow = float(sys.argv[sys.argv.index('--slow') + 1]) if '--slow' in sys.argv else 6
plan = json.load(open(script))
FILE = '/sdcard/clip.mp4'


def shell(command):
    return subprocess.run([adb, '-s', serial, 'shell', command], stdin=subprocess.DEVNULL, capture_output=True, text=True)


def command(kind, *args):
    ms = lambda seconds: int(seconds * slow * 1000)
    if kind == 'tap':
        return 'input tap %d %d' % tuple(args)
    if kind == 'swipe':
        return 'input swipe %d %d %d %d %d' % (*args[:4], ms(args[4]))
    if kind == 'hold':
        return 'input swipe %d %d %d %d %d' % (args[0], args[1], args[0], args[1], ms(args[2]))
    if kind == 'key':
        return 'input keyevent ' + args[0]
    if kind == 'text':
        return "input text '%s'" % args[0].replace(' ', '%s')
    if kind == 'shell':
        return args[0]
    raise SystemExit('what is ' + kind)


real = plan['length'] * slow
recorder = subprocess.Popen([adb, '-s', serial, 'shell', 'screenrecord --bit-rate 24000000 --time-limit %d %s' % (real + 2, FILE)], stdin=subprocess.DEVNULL)
time.sleep(1.2)
start = time.time()
for at, kind, *args in plan['do']:
    wait = start + at * slow - time.time()
    if wait > 0:
        time.sleep(wait)
    threading.Thread(target=shell, args=(command(kind, *args),)).start()
recorder.wait()
raw = out + '.raw.mp4'
subprocess.run([adb, '-s', serial, 'pull', FILE, raw], check=True, capture_output=True)
shell('rm ' + FILE)
frames = subprocess.run(['ffprobe', '-v', 'error', '-count_packets', '-select_streams', 'v', '-show_entries', 'stream=nb_read_packets,duration', '-of', 'csv=p=0', raw], capture_output=True, text=True).stdout.strip()
print('duration, frames:', frames)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', raw, '-vf', 'setpts=PTS/%g,fps=30' % slow, '-t', str(plan['length']), '-an',
                '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', out], check=True)
