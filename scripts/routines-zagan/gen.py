import json, os, re, subprocess, sys, urllib.request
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
    trim = 'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.02,areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.02,areverse'
    m = subprocess.run(['ffmpeg','-hide_banner','-i',rawp,'-af',trim+',loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json','-f','null','-'],capture_output=True,text=True).stderr
    j = json.loads(m[m.rindex('{'):m.rindex('}')+1])
    gain = -16.0 - float(j['input_i']) + CORR.get(k, 0.0)
    ln = f"volume={gain:.2f}dB,alimiter=limit=0.89:attack=1:release=50:level=false"
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',rawp,'-af',trim+',afade=t=in:d=0.005,'+ln+',aresample=48000,apad=pad_dur=0.35','-ac','1','-ar','48000','-c:a','aac','-b:a','96k','-movflags','+faststart',f'm4a/{k}.m4a'],check=True)
    print(k, repr(text), flush=True)
