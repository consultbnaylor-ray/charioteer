"""Labelled contact sheets of the clips that ship (assets/routines): one sheet per programme (every exercise at every
level, 3 frames each with the exercise name under every frame) plus a full audit sheet of every clip, in pages.
Usage: python3 programme_sheets.py [out_dir]"""
import json, os, subprocess, sys, numpy as np
from PIL import Image, ImageDraw, ImageFont
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'))
OUT=sys.argv[1] if len(sys.argv)>1 else '/workspace/routine-figures-v2'
CL=f'{ROOT}/assets/routines'
sys.path.insert(0,os.path.dirname(__file__))
from sheets import P
cat=json.load(open(f'{ROOT}/src/features/routines/catalogue.json'))
EX={e['id']:e for e in cat['exercises']}
T=240; CAP=40
try: FONT=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',14); FB=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',22)
except Exception: FONT=FB=ImageFont.load_default()
_cache={}
def frames(key):
    if key not in _cache:
        raw=subprocess.run(['ffmpeg','-v','error','-i',f'{CL}/{key}.small.mp4','-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True,check=True).stdout
        a=np.frombuffer(raw,np.uint8).reshape(-1,480,480,3)
        p=P.get(key,144); idx=(0,p//4,p//2)
        _cache[key]=[Image.fromarray(a[i]).resize((T,T)) for i in idx]
    return _cache[key]
def walk(o,acc):
    if isinstance(o,dict):
        if 'exerciseId' in o: acc.append(o['exerciseId'])
        for v in o.values(): walk(v,acc)
    elif isinstance(o,list):
        for v in o: walk(v,acc)
def sheet(title, items, path, per_row=2):
    rows=(len(items)+per_row-1)//per_row
    W=Image.new('RGB',(per_row*3*T+(per_row-1)*16, 50+rows*(T+CAP)),'#141414'); d=ImageDraw.Draw(W)
    d.text((10,12),title,fill='white',font=FB)
    for n,(eid,tag) in enumerate(items):
        e=EX[eid]; key=e.get('animation',eid); r,c=divmod(n,per_row); x0=c*(3*T+16); y0=50+r*(T+CAP)
        for i,im in enumerate(frames(key)):
            W.paste(im,(x0+i*T,y0))
            d.text((x0+i*T+6,y0+T+3),e['name'],fill='white',font=FONT)
            d.text((x0+i*T+6,y0+T+20),f'{tag}  [{key}]' if i==0 else ('quarter' if i==1 else 'half'),fill='#9a9a9a',font=FONT)
    W.save(path); return path
os.makedirs(OUT,exist_ok=True); made=[]
LV={'beginner':'Beg','intermediate':'Int','advanced':'Adv'}
for p in cat['programmes']:
    order=[]; lv={}
    for L in p['levels']:
        acc=[]; walk(L,acc)
        for a in acc:
            if a not in lv: lv[a]=[]; order.append(a)
            if LV.get(L['id'],L['id']) not in lv[a]: lv[a].append(LV.get(L['id'],L['id']))
    items=[(a,'/'.join(lv[a])) for a in order]
    made.append(sheet(f"{p['name']} - every exercise at every level (start / quarter / half of one rep)",items,f"{OUT}/programme-{p['id']}-contact-sheet.png"))
allx=[(e['id'],'') for e in cat['exercises']]
seen=set(); uniq=[]
for eid,t in allx:
    k=EX[eid].get('animation',eid)
    if k in seen: continue
    seen.add(k); uniq.append((eid,t))
half=(len(uniq)+1)//2
made.append(sheet(f'Full audit 1/2 - every clip ({len(uniq)} clips)',uniq[:half],f'{OUT}/full-audit-contact-sheet-1.png'))
made.append(sheet(f'Full audit 2/2 - every clip ({len(uniq)} clips)',uniq[half:],f'{OUT}/full-audit-contact-sheet-2.png'))
print('\n'.join(made))
