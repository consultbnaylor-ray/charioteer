"""Head-on (front) prone figures: diamond push-up and plank shoulder taps.
Camera low in front of him, looking at his face and shoulders. Same character parts and colours as every other clip:
smooth tapered limbs, the same shirt, shorts and skin, and the ORIGINAL front head (plain oval face, ears, full spiky
dark hair, no drawn features). The torso, legs and feet recede behind the shoulders (foreshortened)."""
import math
from figure import *
import front as FR

def sm(x): return 0.5-0.5*math.cos(2*math.pi*(x%1.0))
def ease(t): t=max(0.0,min(1.0,t)); return t*t*(3-2*t)
def mix(a,b,t): return (a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t)

def front_head(cx, cy, s=1.08, look=0.6):
    """Original front head. look 0..1: he looks down at the floor ahead, so more hair on top and a foreshortened face."""
    sy=s*(1-0.08*look)
    fr=7*look                                    # fringe line sits lower when looking down
    o=[f'<g transform="translate({cx:.1f} {cy:.1f}) scale({s:.3f} {sy:.3f})">']
    o.append(f'<ellipse cx="-27" cy="3" rx="6" ry="9" fill="{SKIN_D}"/><ellipse cx="27" cy="3" rx="6" ry="9" fill="{SKIN_D}"/>')
    o.append(f'<ellipse cx="0" cy="0" rx="27" ry="32" fill="{SKIN}"/>')
    # full hair: thick cap over the top down to the ears, tousled crown, spiky fringe
    # close-fitting cap: smooth round top just above the skull, short fringe spikes, hair stops above the ears
    o.append(f'<path d="M-27 -6 C-28.5 -24 -18 -35.5 0 -36 C18 -35.5 28.5 -24 27 -6 L24.5 -8 '
             f'L22 {-11+fr:.1f} L18 {-7+fr:.1f} L13 {-12+fr:.1f} L8 {-7.5+fr:.1f} L3 {-12.5+fr:.1f} '
             f'L-2 {-7.5+fr:.1f} L-7 {-12.5+fr:.1f} L-12 {-7.5+fr:.1f} L-17 {-12+fr:.1f} L-21 {-7.5+fr:.1f} L-24.5 -8 Z" fill="{HAIR}"/>')
    o.append(f'<path d="M-7 -35 L-5 -38.5 L-2 -35.5 L1 -39 L4 -35.5 L7 -38 L9 -34.5 Z" fill="{HAIR}"/>')
    o.append('</g>')
    return ''.join(o)

def limb(a,b,ra,rb,col=None,od=None): return cap(a,b,ra,rb,col or SKIN,od or SKIN_D,2.4)

def hand_plain(c, rot=0.0, thumb=1):
    """A hand planted palm down, seen from the front: knuckles toward the camera."""
    x,y=c
    return (f'<g transform="rotate({rot:.1f} {x:.1f} {y:.1f})">'
            f'<rect x="{x-17:.1f}" y="{y-12:.1f}" width="34" height="25" rx="11" fill="{SKIN}" stroke="{SKIN_D}" stroke-width="2.2"/>'
            f'<path d="M{x-8:.1f} {y+5:.1f} L{x-8:.1f} {y+12:.1f} M{x:.1f} {y+6:.1f} L{x:.1f} {y+13:.1f} M{x+8:.1f} {y+5:.1f} L{x+8:.1f} {y+12:.1f}" stroke="{SKIN_D}" stroke-width="1.6" stroke-linecap="round"/></g>')

def hand_open(c, ang):
    """The lifted hand: flat, fingers pointing along the forearm direction ang (degrees, screen)."""
    x,y=c
    return (f'<g transform="rotate({ang:.1f} {x:.1f} {y:.1f})">'
            f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="13" ry="11" fill="{SKIN}" stroke="{SKIN_D}" stroke-width="2.2"/>'
            f'<rect x="{x+3:.1f}" y="{y-8:.1f}" width="19" height="16" rx="7" fill="{SKIN}" stroke="{SKIN_D}" stroke-width="2.2"/>'
            f'<rect x="{x+4:.1f}" y="{y-6.5:.1f}" width="14" height="13" rx="6" fill="{SKIN}"/></g>')

def diamond_hands(cx, cy):
    """Thumbs touching on top, index fingertips touching below: a clear diamond on the mat between the hands."""
    o=[]
    for side in (-1,1):
        px=cx+side*30                                   # palm
        # palm and the three outer fingers pointing at the camera
        o.append(f'<ellipse cx="{px:.1f}" cy="{cy+1:.1f}" rx="21" ry="15" fill="{SKIN}" stroke="{SKIN_D}" stroke-width="2.2"/>')
        o.append(f'<ellipse cx="{px+side*2:.1f}" cy="{cy+12:.1f}" rx="16" ry="8" fill="{SKIN}" stroke="{SKIN_D}" stroke-width="2.2"/>')
        o.append(f'<ellipse cx="{px+side*1:.1f}" cy="{cy+6:.1f}" rx="19" ry="11" fill="{SKIN}"/>')
        # thumb (up and in to the top vertex) and index finger (down and in to the bottom vertex)
        tb=(cx+side*22,cy-3); tt=(cx+side*0.5,cy-13)
        ib=(cx+side*22,cy+4); it=(cx+side*0.5,cy+16)
        o.append(limb(tb,tt,5.6,4.8)); o.append(limb(ib,it,5.6,4.6))
    return ''.join(o)

GROUND=(240,430,200,13)
def _scene(sy, head_y, hip_y, feet_dx, sdx, arms, ch, look):
    """arms: dict side -> (shoulder joint, elbow, wrist, hand svg). Everything drawn back to front."""
    o=[f'<ellipse cx="{GROUND[0]}" cy="{GROUND[1]}" rx="{GROUND[2]}" ry="{GROUND[3]}" fill="#151515"/>']
    # legs and feet, foreshortened behind
    for side in (-1,1):
        hx=240+side*20; ax=240+side*feet_dx; ay=392
        o.append(limb((hx,hip_y),(ax,ay),17,12))
        o.append(f'<g transform="translate({ax:.1f} {ay+10:.1f}) scale(0.62) translate({-ax:.1f} {-(ay+10):.1f})">'+FR.shoe(ax,ay+34,side,tilt=0)+'</g>')
    # shorts
    o.append(f'<path d="M{240-34} {hip_y-18:.1f} L{240+34} {hip_y-18:.1f} L{240+38} {hip_y+14:.1f} Q240 {hip_y+24:.1f} {240-38} {hip_y+14:.1f} Z" fill="{SHORTS}"/>')
    o.append(f'<path d="M{240-32} {hip_y-14:.1f} L{240-36} {hip_y+12:.1f} M{240+32} {hip_y-14:.1f} L{240+36} {hip_y+12:.1f}" stroke="{STRIPE}" stroke-width="5" stroke-linecap="round"/>')
    # shirt: broad shoulders tapering away from the camera
    ce=sy+ch
    pts=[(240-sdx-18,sy-4),(240,sy-24),(240+sdx+18,sy-4),(240+sdx-6,sy+ch*0.45),(240+52,ce-6),(240,ce+3),(240-52,ce-6),(240-sdx+6,sy+ch*0.45)]
    o.append(smooth(pts,SHIRT))
    o.append(f'<path d="M{240-40} {ce-8:.1f} Q240 {ce+8:.1f} {240+40} {ce-8:.1f}" stroke="{SHIRT_D}" stroke-width="3" fill="none" opacity="0.8"/>')
    o.append(front_head(240,head_y,1.08,look))
    for side in sorted(arms, key=lambda s_: arms[s_][4]):
        S,E,W,hand,_z=arms[side]
        o.append(limb(E,W,13.5,10.5))
        o.append(limb(S,E,17,14))
        e=mix(S,E,0.52)
        o.append(cap(S,e,17.5,16.5,SHIRT,None))                       # sleeve
        o.append(f'<circle cx="{S[0]:.1f}" cy="{S[1]:.1f}" r="16" fill="{SHIRT}"/>')
        o.append(hand)
    return svg(''.join(o), None)

def diamond(x):
    """Head-on, camera low. Hands together under the chest, thumbs and index fingers touching in a diamond on the mat.
    Lower the chest toward the hands, elbows bending and flaring out and slightly back, then press up. Two reps in 6 s."""
    d=sm(2*x)                                                   # 0 top, 1 bottom
    e=ease(d)
    sy=268+100*e; head_y=sy-10-10*e; hip_y=362-10*e
    hc=(240,419)
    arms={}
    for side in (-1,1):
        S=(240+side*76,sy+6)
        W=(240+side*32,409)
        top=mix(S,W,0.5); top=(top[0]+side*7,top[1])
        bot=(240+side*134,398)                                   # flared out and slightly back
        E=mix(top,bot,e)
        arms[side]=(S,E,W,'',0)
    # diamond hands drawn after the forearms
    hand=diamond_hands(*hc)
    o=_scene(sy,head_y,hip_y,34,76,arms,78-42*e,0.7)
    return o.replace('</svg>',hand+'</svg>')

def plank_shoulder_tap(x):
    """Head-on high plank, feet a little wider for balance, straight arms, body in one line, hips level. Each hand lifts
    and reaches ACROSS the body to tap the OPPOSITE shoulder, then goes back down: right hand to left shoulder, then left
    hand to right shoulder. Two taps per side in 6 s."""
    sy=270; head_y=260; hip_y=362
    hs=76
    # four phases of 1.5 s: right hand, left hand, right hand, left hand
    ph=(x*4)%1.0; who=int(x*4)%2                                 # 0: viewer-right hand taps, 1: viewer-left
    lift=ease(ph/0.38) if ph<0.38 else (1.0 if ph<0.5 else 1-ease((ph-0.5)/0.38) if ph<0.88 else 0.0)
    tap=0.0
    if 0.38<=ph<0.5: tap=-3*math.sin(math.pi*(ph-0.38)/0.12*3)  # a quick double-tap at the shoulder
    arms={}
    for side in (-1,1):
        S=(240+side*hs,sy+6)
        W0=(240+side*hs,409)
        top=mix(S,W0,0.5)
        if (side==1)==(who==0):
            T=(240-side*52,293+tap)                              # opposite shoulder, hand just in front of it
            E1=(mix(S,T,0.5)[0],mix(S,T,0.5)[1]+36)              # elbow drops toward the camera
            W=mix(W0,T,lift); W=(W[0],W[1]-22*math.sin(math.pi*lift))
            E=mix(top,E1,lift)
            ang=math.degrees(math.atan2(W[1]-E[1],W[0]-E[0]))
            arms[side]=(S,E,W,hand_open(W,ang),1)
        else:
            arms[side]=(S,top,W0,hand_plain((W0[0],W0[1]+10)),0)
    return _scene(sy,head_y,hip_y,50,hs,arms,78,0.5)
