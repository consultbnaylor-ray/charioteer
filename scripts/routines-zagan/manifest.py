import json,subprocess,re
clips=json.load(open('clips.json')); steps=json.load(open('steps.json'))
def slug(s): return re.sub(r'[^a-z0-9]+','-',s.lower()).strip('-')
def dur(k): return round(float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f'm4a/{k}.m4a'],capture_output=True,text=True).stdout)*1000)
m={"voice":{"provider":"xai","endpoint":"POST /v1/tts","voice_id":"zagan","language":"en","speed":0.9,"source":"wav 48 kHz","post":"start trimmed to 50 ms before the speech, ending kept to the end of its natural decay (nothing above -75 dBFS cut), 5 ms fade-in, about -16 LUFS (peak limited at -1.5 dBFS), then 500 ms of digital silence, AAC mono 48 kHz 96 kbps (scripts/zagan-audio/encode.py; scripts/zagan-audio/check_tails.py checks every ending)"},
   "composition":"spokenCue(step) = name + '.' + (setCount > 1 ? ' Set i of n.' : '') + ' ' + dose + (say ? ' ' + say : ''). Play the clips for each part in order (each clip already ends with at least 300 ms of quiet tail, usually about 550 to 650 ms). If any part has no clip, use expo-speech for the whole line.",
   "clips":{}, "names":{}, "sets":{}, "doses":{}, "says":{}, "lines":{}}
for k,(kind,text) in sorted(clips.items()):
    m["clips"][k]={"text":text,"file":f"{k}.m4a","durationMs":dur(k)}
    {"name":m["names"],"set":m["sets"],"dose":m["doses"],"say":m["says"]}[kind][text[:-1] if kind=='name' else text]=k
def secs(n):
    if n >= 60 and n % 60 == 0: return '1 minute' if n == 60 else f'{n // 60} minutes'
    return f'{n} seconds'
def dose(s):
    if s['seconds'] is not None: return f"{secs(s['seconds'])}{' each side' if s['perSide'] else ''}."
    if s['reps'] is not None and s['repsMax']: return f"{s['reps']} to {s['repsMax']} reps."
    if s['reps'] is not None: return f"{s['reps']} reps." + (f" Hold {s['hold']} seconds." if s['hold'] else '')
for s in steps:
    keys=['name-'+slug(s['name'])]
    if s['setCount']>1: keys.append(f"set-{s['setIndex']+1}-of-{s['setCount']}")
    d=dose(s)
    if d: keys.append('dose-'+slug(d))
    if s.get('say'): keys.append('say-'+slug(s['say']))
    text=' '.join(m['clips'][k]['text'] for k in keys)
    assert text==s['c'], (text,s['c'])
    m["lines"][s['c']]=keys
m["lines"]=dict(sorted(m["lines"].items()))
with open('zaganCueManifest.json','w') as f: json.dump(m,f,indent=2,ensure_ascii=False); f.write('\n')
print(len(m['clips']),len(m['lines']))
