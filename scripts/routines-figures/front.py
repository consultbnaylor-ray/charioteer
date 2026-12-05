"""Front-on figure: the rest-shake figure, with posable arms and legs."""
import math
from figure import (SKIN,SKIN_D,HAIR,SHIRT,SHIRT_D,SHORTS,STRIPE,SOCK,SHOE,SOLE,BG,BELL,BELL_L,svg,f)

def rot_pt(p,a,c):
    r=math.radians(a); dx,dy=p[0]-c[0],p[1]-c[1]
    return (c[0]+dx*math.cos(r)-dy*math.sin(r), c[1]+dx*math.sin(r)+dy*math.cos(r))

def arm(side, sx, sy, upper, fore, hand_deg=0, bell=None, L1=78, L2=70):
    """side -1 = viewer left, +1 = viewer right. Angles from straight down, positive = away from body (180 = straight up)."""
    a1=math.radians(upper)*side; ex,ey=sx+L1*math.sin(a1), sy+L1*math.cos(a1)
    a2=math.radians(fore)*side; wx,wy=ex+L2*math.sin(a2), ey+L2*math.cos(a2)
    a3=math.radians(hand_deg+fore)*side
    s=[]
    for col,wu,wf in ((SKIN_D,25,22),(SKIN,21,18)):
        s.append(f'<path d="M{sx+(ex-sx)*0.15:.1f} {sy+(ey-sy)*0.15:.1f} L{ex:.1f} {ey:.1f}" stroke="{col}" stroke-width="{wu}" stroke-linecap="round"/>')
        s.append(f'<path d="M{ex:.1f} {ey:.1f} L{wx:.1f} {wy:.1f}" stroke="{col}" stroke-width="{wf}" stroke-linecap="round"/>')
    ang=-math.degrees(a3)
    hx=wx+12*math.sin(a3); hy=wy+12*math.cos(a3)
    s.append(f'<g transform="rotate({ang:.2f} {wx:.1f} {wy:.1f})"><ellipse cx="{wx:.1f}" cy="{wy+11:.1f}" rx="10.5" ry="13.5" fill="{SKIN}" stroke="{SKIN_D}" stroke-width="2"/>'
             f'<ellipse cx="{wx-side*8:.1f}" cy="{wy+7:.1f}" rx="4.5" ry="8" fill="{SKIN}" stroke="{SKIN_D}" stroke-width="1.5"/></g>')
    if bell:
        # dumbbell gripped at the wrist, bar horizontal across the hand
        bx,by=wx+(hx-wx)*0.6, wy+(hy-wy)*0.6
        s.append(f'<path d="M{bx-14:.1f} {by:.1f} L{bx+14:.1f} {by:.1f}" stroke="#151416" stroke-width="7" stroke-linecap="round"/>')
        for u in (-19,19):
            s.append(f'<rect x="{bx+u-6:.1f}" y="{by-15:.1f}" width="12" height="30" rx="4" fill="{BELL}"/><rect x="{bx+u-6:.1f}" y="{by-15:.1f}" width="3.5" height="30" rx="2" fill="{BELL_L}"/>')
    # short sleeve over the upper arm
    sd=-math.degrees(a1)
    s.append(f'<g transform="rotate({sd:.2f} {sx:.1f} {sy:.1f})"><path d="M{sx-side*14:.1f} {sy-10:.1f} Q{sx+side*6:.1f} {sy-16:.1f} {sx+side*16:.1f} {sy-2:.1f} L{sx+side*16:.1f} {sy+36:.1f} Q{sx:.1f} {sy+41:.1f} {sx-side*15:.1f} {sy+36:.1f} Z" fill="{SHIRT}"/>'
             f'<path d="M{sx+side*15:.1f} {sy+35:.1f} Q{sx:.1f} {sy+40:.1f} {sx-side*14:.1f} {sy+35:.1f}" stroke="{SHIRT_D}" stroke-width="3" fill="none"/></g>')
    return ''.join(s)

def shoe(x,y,d,tilt=0):
    return (f'<g transform="rotate({tilt:.1f} {x:.1f} {y-24:.1f})">'
            f'<path d="M{x-20} {y} C{x-22} {y-18} {x-10} {y-28} {x} {y-28} C{x+12} {y-28} {x+22} {y-18} {x+21+d*6} {y} Z" fill="{SHOE}"/>'
            f'<path d="M{x-21} {y-2} L{x+22+d*6} {y-2} L{x+21+d*6} {y+6} Q{x} {y+9} {x-20} {y+6} Z" fill="{SOLE}"/>'
            f'<path d="M{x-8} {y-17} L{x+8} {y-21} M{x-10} {y-11} L{x+10} {y-15}" stroke="#3E3C3E" stroke-width="2.5" stroke-linecap="round"/></g>')

def front(left, right, spread=0, bob=0.0, shrug=(0,0), lift=0, extra_back='', headtilt=0.0, ground=True, knee_bend=0, k=1.0, lying=False):
    """left/right: dict(upper=, fore=, hand=, bell=). spread: degrees each leg opens. lift: raises feet off the floor."""
    by=-bob
    p=[f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480" width="480" height="480"><rect width="480" height="480" fill="{BG}"/><g transform="translate(240 436) scale({k}) translate(-240 -436)">']
    if ground and not lying: p.append(f'<ellipse cx="240" cy="{430-lift*0:.0f}" rx="{78+spread*1.6:.0f}" ry="7" fill="#151515" opacity="{max(0.25,1-lift/60):.2f}"/>')
    if lying: p.append('<rect x="30" y="16" width="420" height="440" rx="26" fill="#16161A"/><rect x="30" y="16" width="420" height="440" rx="26" fill="none" stroke="#202026" stroke-width="4"/>')
    p.append(extra_back)
    hipy=290+by
    for side in (-1,1):
        hx=240+side*23
        ang=math.radians(spread)*side
        L=98*(0.5 if lying else 1)
        ax=hx+math.sin(ang)*L
        ay=hipy+math.cos(ang)*L
        # keep the feet planted: spread legs shorten vertically, so lower the ankle to the floor unless lifted
        ay=max(ay, 0)
        for col,wu in ((SKIN_D,35),(SKIN,31)):
            p.append(f'<path d="M{hx} {hipy:.1f} L{ax:.1f} {ay:.1f}" stroke="{col}" stroke-width="{wu}" stroke-linecap="round"/>')
        p.append(f'<g transform="rotate({-math.degrees(ang)*0.5:.1f} {ax:.1f} {ay:.1f})"><rect x="{ax-14:.1f}" y="{ay-6:.1f}" width="28" height="14" rx="3" fill="{SOCK}"/></g>')
        p.append(shoe(ax, ay+34, side, tilt=math.degrees(ang)*0.5))
    p.append(f'<g transform="translate(0 {by:.2f})">')
    p.append(f'<rect x="228" y="96" width="24" height="34" rx="6" fill="{SKIN_D}"/>')
    sl,sr=shrug
    p.append(f'<path d="M228 {116-sl*0:.0f} Q240 120 252 116 Q280 118 292 124 Q302 130 300 146 Q290 190 280 236 L200 236 Q190 190 180 146 Q178 130 188 124 Q200 118 228 116 Z" fill="{SHIRT}"/>')
    p.append(f'<path d="M224 118 Q240 132 256 118" stroke="{SHIRT_D}" stroke-width="5" fill="none" stroke-linecap="round"/>')
    p.append(f'<path d="M210 170 Q212 205 206 232" stroke="{SHIRT_D}" stroke-width="3" fill="none" opacity="0.7"/>')
    p.append(f'<path d="M199 230 L281 230 L289 300 L246 302 L240 272 L234 302 L191 300 Z" fill="{SHORTS}"/>')
    p.append(f'<path d="M199 233 L192 298" stroke="{STRIPE}" stroke-width="6"/><path d="M281 233 L288 298" stroke="{STRIPE}" stroke-width="6"/>')
    p.append(f'<rect x="199" y="228" width="82" height="7" rx="2" fill="#151417"/>')
    p.append(f'<g transform="rotate({headtilt:.1f} 240 110)"><ellipse cx="213" cy="80" rx="6" ry="9" fill="{SKIN_D}"/><ellipse cx="267" cy="80" rx="6" ry="9" fill="{SKIN_D}"/>')
    p.append(f'<ellipse cx="240" cy="74" rx="27" ry="33" fill="{SKIN}"/>')
    p.append(f'<path d="M213 74 C208 50 216 36 232 33 C238 28 252 29 258 34 C270 38 274 54 268 74 C266 62 262 56 256 54 C250 58 240 59 232 56 C224 54 218 60 213 74 Z" fill="{HAIR}"/>')
    p.append(f'<path d="M232 56 C236 50 244 48 250 52" stroke="{HAIR}" stroke-width="4" fill="none" stroke-linecap="round"/></g>')
    for side,a,shr in ((-1,left,sl),(1,right,sr)):
        sx=240+side*56; sy=132-shr
        p.append(arm(side,sx,sy,a['upper'],a['fore'],a.get('hand',0),a.get('bell')))
    p.append('</g></g></svg>')
    return ''.join(p)
