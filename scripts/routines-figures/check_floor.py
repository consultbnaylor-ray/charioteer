"""Floor check: scans EVERY frame of EVERY clip and fails if any part of the figure (foot, toe, heel, hand, body)
or its kit is painted below the floor line. Side-view scenes: the floor is the top of the 5 px floor bar.
Front-view scenes (no floor bar): the floor is the bottom of the contact shadow ellipse.
3D scenes (bench, floor fly): the lowest point of every shoe, sock and dumbbell must be at or above z=0.
Usage: python3 check_floor.py [move,move,...]   exit code 1 + a list of offenders if anything goes through."""
import sys, re, io
import numpy as np, cairosvg
from PIL import Image
import moves
from figure import BG
N=144; TOL=1.0
RECT=re.compile(r'<rect x="[-\d.]+" y="([-\d.]+)" width="[-\d.]+" height="5" rx="2" fill="#1B1B1D"/>')
SHAD=re.compile(r'<ellipse cx="[-\d.]+" cy="([-\d.]+)" rx="[-\d.]+" ry="([-\d.]+)" fill="#151515"[^>]*/>')
bg=np.array([int(BG[i:i+2],16) for i in (1,3,5)])
def floor_of(s):
    m=RECT.search(s)
    if m: return float(m.group(1)), RECT.sub('',s)
    m=SHAD.findall(s)
    if m: return max(float(a)+float(b) for a,b in m), SHAD.sub('',s)
    return None, s
def check(fn):
    bad=[]
    for i in range(N):
        moves.FLOOR3D.clear()
        s=moves.render(getattr(moves,fn)(i/N))
        fy,s2=floor_of(s)
        if fy is None and moves.FLOOR3D:
            # 3D scenes (bench, floor fly): every floor-touching element must sit on or above the floor plane z=0
            low=min(moves.FLOOR3D,key=lambda t:t[1])
            if low[1] < -TOL: bad.append((i,f'{low[0]} {-low[1]:.0f} units below the floor plane',int(-low[1])))
            continue
        if fy is None: bad.append((i,'no floor found',0)); continue
        a=np.array(Image.open(io.BytesIO(cairosvg.svg2png(bytestring=s2.encode(),output_width=480,output_height=480))).convert('RGB')).astype(int)
        m=(np.abs(a-bg).sum(2)>60)
        r0=int(np.ceil(fy+TOL))+1
        rows=np.where(m[r0:].any(1))[0]
        if len(rows): bad.append((i,f'{rows[-1]+r0-fy:.0f}px below floor y={fy:.0f}',int(m[r0:].sum())))
    return bad
if __name__=='__main__':
    names=sys.argv[1].split(',') if len(sys.argv)>1 else moves.MOVES
    fails=0
    for fn in names:
        b=check(fn)
        if b:
            fails+=1; fr=[x[0] for x in b]
            print(f'FAIL {fn}: {len(b)} frames (e.g. f{fr[0]:03d}..f{fr[-1]:03d}); worst {max(b,key=lambda x:x[2])[1]}',flush=True)
        else: print(f'ok   {fn}',flush=True)
    print(f'{fails} clip(s) with a below-floor frame' if fails else 'all clips clear of the floor')
    sys.exit(1 if fails else 0)
