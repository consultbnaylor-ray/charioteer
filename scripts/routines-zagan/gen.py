import json, os, re, subprocess, sys, urllib.request
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'zagan-audio'))
from encode import encode
steps = json.load(open('steps.json'))
def slug(s): return re.sub(r'[^a-z0-9]+','-',s.lower()).strip('-')
def secs(n):
    if n >= 60 and n % 60 == 0: return '1 minute' if n == 60 else f'{n // 60} minutes'
    return f'{n} seconds'
def dose(s):
    if s['seconds'] is not None: return f"{secs(s['seconds'])}{' each side' if s['perSide'] else ''}."
    if s['reps'] is not None and s['repsMax']: return f"{s['reps']} to {s['repsMax']} reps."
    if s['reps'] is not None: return f"{s['reps']} reps." + (f" Hold {s['hold']} seconds." if s['hold'] else '')
    return None
clips = {}
for s in steps:
    clips['name-'+slug(s['name'])] = ('name', s['name']+'.')
    if s['setCount']>1: clips[f"set-{s['setIndex']+1}-of-{s['setCount']}"] = ('set', f"Set {s['setIndex']+1} of {s['setCount']}.")
    d = dose(s)
    if d: clips['dose-'+slug(d)] = ('dose', d)
    if s.get('say'): clips['say-'+slug(s['say'])] = ('say', s['say'])
print(len(clips), 'clips', sum(len(t) for _,t in clips.values()), 'chars')
json.dump(clips, open('clips.json','w'), indent=1)
os.makedirs('raw', exist_ok=True); os.makedirs('m4a', exist_ok=True)
CORR = json.load(open('corr.json')) if os.path.exists('corr.json') else {}
key = os.environ['XAI_API_KEY']
for k,(kind,text) in sorted(clips.items()):
    rawp = f'raw/{k}.wav'
    if not os.path.exists(rawp) or os.path.getsize(rawp) < 2000:
        body = json.dumps({'text':text,'voice_id':'zagan','language':'en','speed':0.9,'output_format':{'codec':'wav','sample_rate':48000}}).encode()
        req = urllib.request.Request('https://api.x.ai/v1/tts', data=body, headers={'Authorization':'Bearer '+key,'Content-Type':'application/json'})
        with urllib.request.urlopen(req, timeout=60) as r: open(rawp,'wb').write(r.read())
    # Shared encoder: keeps the whole ending, adds 0.5 s of silence (see ../zagan-audio/encode.py for why).
    print(k, repr(text), encode(rawp, f'm4a/{k}.m4a', CORR.get(k, 0.0)), flush=True)
