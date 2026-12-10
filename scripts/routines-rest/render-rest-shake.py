import math, os, sys, subprocess, cairosvg
FPS=24; SECS=4; N=FPS*SECS
# Cycles per 4 s loop. Whole numbers keep the loop seamless. Halved on 10 Dec 2026 so the shake looks relaxed
# (was 12 shakes and 2 swings per loop, i.e. 3 shakes a second).
SHAKES=6; SWINGS=1
SKIN='#E8A86C'; SKIN_D='#C88550'; HAIR='#251E19'; SHIRT='#3E3D40'; SHIRT_D='#323135'
SHORTS='#1D1C1F'; STRIPE='#D96126'; SOCK='#2C2B2E'; SHOE='#302E30'; SOLE='#D2601A'; BG='#0A0A0A'

def rot(x,y,a,cx,cy):
    r=math.radians(a); dx,dy=x-cx,y-cy
    return cx+dx*math.cos(r)-dy*math.sin(r), cy+dx*math.sin(r)+dy*math.cos(r)

def arm(side, t):
    """side -1 = figure's right (viewer left), +1 = viewer right. Angles: positive = away from body."""
    w=2*math.pi
    # gentle outward swing (SWINGS per loop) + loose shake (SHAKES per loop)
    phase = 0.0 if side<0 else 0.35
    abduct = 9 + 5*(0.5-0.5*math.cos(w*(SWINGS*t/SECS)))            # 9..14 deg
    shake = math.sin(w*(SHAKES*t/SECS) + phase*w)
    upper = abduct + 1.5*shake
    fore = upper + 4 + 5*shake                                   # forearm flicks sideways
    hand = fore + 6*math.sin(w*(SHAKES*t/SECS) + phase*w - 0.6)     # wrist lags, loose
    shrug = 1.6*abs(shake)
    sx, sy = 240 + side*56, 132 - shrug
    L1, L2 = 78, 70
    a1 = math.radians(upper)*side
    ex, ey = sx + L1*math.sin(a1), sy + L1*math.cos(a1)
    a2 = math.radians(fore)*side
    wx, wy = ex + L2*math.sin(a2), ey + L2*math.cos(a2)
    a3 = math.radians(hand)*side
    hx, hy = wx + 12*math.sin(a3), wy + 12*math.cos(a3)
    sleeve_deg = -math.degrees(a1)
    s = []
    # arm (outline then fill)
    for col, wu, wf in ((SKIN_D, 25, 22), (SKIN, 21, 18)):
        s.append(f'<path d="M{sx+(ex-sx)*0.15:.1f} {sy+(ey-sy)*0.15:.1f} L{ex:.1f} {ey:.1f}" stroke="{col}" stroke-width="{wu}" stroke-linecap="round"/>')
        s.append(f'<path d="M{ex:.1f} {ey:.1f} L{wx:.1f} {wy:.1f}" stroke="{col}" stroke-width="{wf}" stroke-linecap="round"/>')
    # hand: relaxed mitten
    s.append(f'<g transform="rotate({-math.degrees(a3):.2f} {wx:.1f} {wy:.1f})"><ellipse cx="{wx:.1f}" cy="{wy+11:.1f}" rx="10" ry="13.5" fill="{SKIN}" stroke="{SKIN_D}" stroke-width="2"/>'
             f'<ellipse cx="{wx - side*8:.1f}" cy="{wy+7:.1f}" rx="4.5" ry="8" fill="{SKIN}" stroke="{SKIN_D}" stroke-width="1.5"/></g>')
    # short sleeve over upper arm
    s.append(f'<g transform="rotate({sleeve_deg:.2f} {sx:.1f} {sy:.1f})"><path d="M{sx-side*14:.1f} {sy-10:.1f} Q{sx+side*6:.1f} {sy-16:.1f} {sx+side*16:.1f} {sy-2:.1f} L{sx+side*16:.1f} {sy+36:.1f} Q{sx:.1f} {sy+41:.1f} {sx-side*15:.1f} {sy+36:.1f} Z" fill="{SHIRT}"/>'
             f'<path d="M{sx+side*15:.1f} {sy+35:.1f} Q{sx:.1f} {sy+40:.1f} {sx-side*14:.1f} {sy+35:.1f}" stroke="{SHIRT_D}" stroke-width="3" fill="none"/></g>')
    return ''.join(s), shrug

def frame(i):
    t = i/FPS
    breathe = 1.2*math.sin(2*math.pi*t/SECS)   # one slow breath per loop
    left, shr_l = arm(-1, t); right, shr_r = arm(1, t)
    by = -breathe
    p = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480" width="480" height="480"><rect width="480" height="480" fill="{BG}"/>',
         f'<ellipse cx="240" cy="430" rx="78" ry="7" fill="#151515"/>']
    # legs
    for x in (217, 263):
        p.append(f'<path d="M{x} 290 L{x + (-1 if x<240 else 1)*1} 388" stroke="{SKIN_D}" stroke-width="35" stroke-linecap="round"/>')
        p.append(f'<path d="M{x} 290 L{x + (-1 if x<240 else 1)*1} 388" stroke="{SKIN}" stroke-width="31" stroke-linecap="round"/>')
        p.append(f'<rect x="{x-14}" y="384" width="28" height="14" rx="3" fill="{SOCK}"/>')
    # shoes
    for x, d in ((214,-1),(266,1)):
        p.append(f'<path d="M{x-20} 422 C{x-22} 404 {x-10} 394 {x} 394 C{x+12} 394 {x+22} 404 {x+21+d*6} 422 Z" fill="{SHOE}"/>')
        p.append(f'<path d="M{x-21} 420 L{x+22+d*6} 420 L{x+21+d*6} 428 Q{x} 431 {x-20} 428 Z" fill="{SOLE}"/>')
        p.append(f'<path d="M{x-8} 405 L{x+8} 401 M{x-10} 411 L{x+10} 407" stroke="#3E3C3E" stroke-width="2.5" stroke-linecap="round"/>')
    p.append(f'<g transform="translate(0 {by:.2f})">')
    # neck
    p.append(f'<rect x="228" y="96" width="24" height="34" rx="6" fill="{SKIN_D}"/>')
    # torso
    p.append(f'<path d="M228 116 Q240 120 252 116 Q280 118 292 124 Q302 130 300 146 Q290 190 280 236 L200 236 Q190 190 180 146 Q178 130 188 124 Q200 118 228 116 Z" fill="{SHIRT}"/>')
    p.append(f'<path d="M224 118 Q240 132 256 118" stroke="{SHIRT_D}" stroke-width="5" fill="none" stroke-linecap="round"/>')
    p.append(f'<path d="M210 170 Q212 205 206 232" stroke="{SHIRT_D}" stroke-width="3" fill="none" opacity="0.7"/>')
    # shorts
    p.append(f'<path d="M199 230 L281 230 L289 300 L246 302 L240 272 L234 302 L191 300 Z" fill="{SHORTS}"/>')
    p.append(f'<path d="M199 233 L192 298" stroke="{STRIPE}" stroke-width="6"/><path d="M281 233 L288 298" stroke="{STRIPE}" stroke-width="6"/>')
    p.append(f'<rect x="199" y="228" width="82" height="7" rx="2" fill="#151417"/>')
    # head
    p.append(f'<ellipse cx="213" cy="80" rx="6" ry="9" fill="{SKIN_D}"/><ellipse cx="267" cy="80" rx="6" ry="9" fill="{SKIN_D}"/>')
    p.append(f'<ellipse cx="240" cy="74" rx="27" ry="33" fill="{SKIN}"/>')
    p.append(f'<path d="M213 74 C208 50 216 36 232 33 C238 28 252 29 258 34 C270 38 274 54 268 74 C266 62 262 56 256 54 C250 58 240 59 232 56 C224 54 218 60 213 74 Z" fill="{HAIR}"/>')
    p.append(f'<path d="M232 56 C236 50 244 48 250 52" stroke="{HAIR}" stroke-width="4" fill="none" stroke-linecap="round"/>')
    p.append(left + right)
    p.append('</g></svg>')
    return ''.join(p)

out = sys.argv[1] if len(sys.argv)>1 else 'frames'
os.makedirs(out, exist_ok=True)
for i in range(N):
    cairosvg.svg2png(bytestring=frame(i).encode(), write_to=f'{out}/f{i:03d}.png')
open(f'{out}/f000.svg','w').write(frame(0))
