#!/usr/bin/env python3
"""
Encode Zagan voice clips (Wim Hof cues and guided-routine cues) from the raw xAI TTS takes
(voice zagan, wav 48 kHz) without cutting the ending.

Usage: python3 encode.py RAW_DIR OUT_DIR [CORR_JSON]
CORR_JSON is optional: {"clip-id": extra_gain_db} for small per-clip loudness nudges (the routines' corr.json).

The first encodes trimmed trailing "silence" at about -50 dB on the raw take, then padded 350 ms. That threshold sat
above the quiet end of the last sound (the "th" of mouth, the "s" of breaths, the "p" of up), so 120-300 ms of the
final phoneme was cut off and replaced by digital silence. This script never trims the end of the speech:
- lead-in: starts 50 ms before the first sound above -50 dBFS (raw scale);
- ending: keeps the take until 80 ms after its last sound above -75 dBFS (the take decays to true zero by itself);
- loudness: one linear gain to about -16 LUFS integrated, then a look-ahead peak limiter at -1.5 dBFS (delay compensated,
  no auto level) that only touches the few loudest peaks; no dynamic loudnorm;
- 5 ms fade-in on the lead-in only, no fade-out on the words;
- then 0.5 s of digital silence appended (apad), AAC-LC mono 48 kHz 96 kbps in .m4a, +faststart.
"""
import json, os, subprocess, sys
import numpy as np

SR = 48000
LEAD_S = 0.05
TAIL_KEEP_S = 0.08
PAD_S = 0.5
TARGET_LUFS = -16.0
MAX_TP = -1.5


def load(path):
    raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'])
    return np.frombuffer(raw, dtype=np.float32)


def frames_db(x, win=240):
    n = len(x) // win
    rms = np.sqrt(np.mean(x[: n * win].reshape(n, win) ** 2, axis=1) + 1e-20)
    return 20 * np.log10(rms)


def bounds(x):
    db = frames_db(x)
    loud = np.where(db > -50)[0]
    quiet = np.where(db > -75)[0]
    start = max(0, loud[0] * 240 - int(LEAD_S * SR))
    end = min(len(x), (quiet[-1] + 1) * 240 + int(TAIL_KEEP_S * SR))
    return start, end


def measure(path, start, end):
    af = f"atrim=start_sample={start}:end_sample={end},loudnorm=I={TARGET_LUFS}:TP={MAX_TP}:print_format=json"
    err = subprocess.run(['ffmpeg', '-hide_banner', '-i', path, '-af', af, '-f', 'null', '-'], capture_output=True, text=True).stderr
    stats = json.loads(err[err.rindex('{'):err.rindex('}') + 1])
    return float(stats['input_i']), float(stats['input_tp'])


def encode(path, out, extra_gain_db=0.0):
    """Encode one raw take to `out`. Returns a one-line description."""
    x = load(path)
    start, end = bounds(x)
    lufs, tp = measure(path, start, end)
    gain = TARGET_LUFS - lufs + extra_gain_db
    af = ','.join([
        f'atrim=start_sample={start}:end_sample={end}',
        'asetpts=PTS-STARTPTS',
        f'volume={gain:.2f}dB',
        f'alimiter=limit={10 ** (MAX_TP / 20):.4f}:level=0:latency=1',
        'afade=t=in:d=0.005',
        f'apad=pad_dur={PAD_S}',
    ])
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', path, '-af', af, '-ac', '1', '-ar', str(SR),
                    '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', out], check=True)
    return f'kept {start / SR:.3f}-{end / SR:.3f} s of the take, gain {gain:+.2f} dB (from {lufs:.1f} LUFS, {tp:.1f} dBTP)'


def main(raw_dir, out_dir, corr_path=None):
    os.makedirs(out_dir, exist_ok=True)
    corr = json.load(open(corr_path)) if corr_path else {}
    for name in sorted(os.listdir(raw_dir)):
        if not name.endswith('.wav'):
            continue
        cue = name[:-4]
        print(cue + ': ' + encode(os.path.join(raw_dir, name), os.path.join(out_dir, f'{cue}.m4a'), corr.get(cue, 0.0)))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None)
