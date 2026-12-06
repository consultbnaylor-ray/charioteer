#!/usr/bin/env python3
"""
Measure how every Zagan voice clip ends and write assets/audio/voice-tails.json, which the tests read.

Usage: python3 scripts/zagan-audio/check_tails.py            (writes the JSON, exits 1 on a problem)
       python3 scripts/zagan-audio/check_tails.py --check    (only checks, writes nothing)

For each clip: its length, the quiet tail (from the last 5 ms window above -60 dBFS to the end of the file),
the level of that last window, and whether the speech stops dead (see deadStop below: the sound was cut off rather than
faded by the voice itself). A clip fails with under 300 ms of quiet tail, or with a
dead stop. Run it after encoding new clips with scripts/zagan-audio/encode.py.
"""
import hashlib, json, os, subprocess, sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIRS = ['assets/audio/wimhof-zagan', 'assets/audio/routines-zagan']
OUT = 'assets/audio/voice-tails.json'
MIN_TAIL_MS = 300
SR = 48000
# Clips whose ending was trimmed before they reached this repo and whose raw take is not kept here. Re-encode each one
# from its raw take with scripts/zagan-audio/encode.py, then remove it from this list (and from voiceTails.test.ts).
KNOWN_DEAD_STOP = {
    'assets/audio/routines-zagan/name-skater-jumps.m4a',  # added in eb1c28e (home-gym HIIT); raw take not on file
}


def load(path):
    raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'])
    return np.frombuffer(raw, dtype=np.float32)


def measure(path):
    x = load(path)
    win = 240
    n = len(x) // win
    db = 20 * np.log10(np.sqrt(np.mean(x[: n * win].reshape(n, win) ** 2, axis=1)) + 1e-12)
    loud = np.where(db > -60)[0]
    last = loud[-1]
    duration = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path]))
    return {
        'durationMs': round(duration * 1000),
        'tailMs': round((len(x) - (last + 1) * win) / SR * 1000),
        'endLevelDb': round(float(db[last]), 1),
        # Dead stop: speech still above -52 dBFS, then a drop of 12 dB+ in one window and digital silence within
        # 15 ms. A voice's own ending fades, or drops into the take's noise floor (about -65 to -78 dBFS) which
        # then carries on; a trimmed ending falls straight to nothing.
        'deadStop': bool(db[last] > -52 and (last + 1 >= n or db[last + 1] < db[last] - 12)
                         and (last + 3 >= n or db[last + 3] < -90)),
        'sha256': hashlib.sha256(open(path, 'rb').read()).hexdigest(),
    }


def main():
    check_only = '--check' in sys.argv
    result = {}
    problems = []
    for d in DIRS:
        for name in sorted(os.listdir(os.path.join(ROOT, d))):
            if not name.endswith('.m4a'):
                continue
            rel = f'{d}/{name}'
            m = measure(os.path.join(ROOT, rel))
            result[rel] = m
            if m['tailMs'] < MIN_TAIL_MS:
                problems.append(f'{rel}: only {m["tailMs"]} ms of quiet tail')
            if m['deadStop'] and rel not in KNOWN_DEAD_STOP:
                problems.append(f'{rel}: speech stops dead at {m["endLevelDb"]} dBFS (ending trimmed off)')
    if not check_only:
        with open(os.path.join(ROOT, OUT), 'w') as f:
            json.dump(result, f, indent=1)
            f.write('\n')
    for p in problems:
        print(p)
    print(f'{len(result)} clips, {len(problems)} problems')
    sys.exit(1 if problems else 0)


if __name__ == '__main__':
    main()
