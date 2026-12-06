"""Side-view and front-view figure in the rest-shake style (flat colours, outlines, real volume)."""
import math

SKIN='#E8A86C'; SKIN_D='#C88550'; SKIN_F='#B9794A'; HAIR='#251E19'; SHIRT='#3E3D40'; SHIRT_D='#323135'; SHIRT_F='#2B2A2D'
SHORTS='#1D1C1F'; SHORTS_F='#151417'; STRIPE='#D96126'; SOCK='#2C2B2E'; SHOE='#302E30'; SHOE_F='#262527'; SOLE='#D2601A'; BG='#0A0A0A'
BELL='#3A393D'; BELL_L='#6A696E'
S = 0.85  # figure scale so a standing man is about 390 px tall in 480

THIGH = 104*S; SHIN = 100*S; TORSO = 120*S; UARM = 78*S; FARM = 70*S
ANKLE_H = 16*S

def f(v): return f'{v:.1f}'
def add(a,b): return (a[0]+b[0],a[1]+b[1])
def sub(a,b): return (a[0]-b[0],a[1]-b[1])
def mul(a,k): return (a[0]*k,a[1]*k)
def ln(a): return math.hypot(*a)
def unit(a):
    l=ln(a) or 1.0; return (a[0]/l,a[1]/l)
def lerp(a,b,t): return (a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t)
def polar(origin, ang_deg, length):
    """angle 0 = straight down, positive = toward -x (the way he faces: left)."""
    r=math.radians(ang_deg); return (origin[0]-math.sin(r)*length, origin[1]+math.cos(r)*length)

def ik(a, b, l1, l2, prefer):
    """Two-bone joint between a and b. Picks the bend that sits most toward `prefer`."""
    d=sub(b,a); dist=min(ln(d), l1+l2-0.5); dist=max(dist, abs(l1-l2)+0.5)
    u=unit(d)
    x=(l1*l1-l2*l2+dist*dist)/(2*dist); h=math.sqrt(max(l1*l1-x*x,0))
    base=add(a,mul(u,x)); p1=(-u[1],u[0]); p2=(u[1],-u[0])
    c1=add(base,mul(p1,h)); c2=add(base,mul(p2,h))
    def score(c): 
        v=sub(c,base); return v[0]*prefer[0]+v[1]*prefer[1]
    return c1 if score(c1)>=score(c2) else c2

def cap(a,b,ra,rb,fill,outline=None,ow=2.5):
    """Tapered limb: polygon between two circles, with a darker outline underneath."""
    out=[]
    def shape(ra,rb,fill):
        d=sub(b,a); L=ln(d) or 1; u=(d[0]/L,d[1]/L); n=(-u[1],u[0])
        # tangent offset for tapered capsule
        s=(ra-rb)/L if L>abs(ra-rb) else 0; c=math.sqrt(max(1-s*s,0))
        def pt(P,r,sign): 
            nn=(n[0]*c+u[0]*s*-1*0, n[1]*c)
            return (P[0]+sign*r*(n[0]*c - u[0]*s*0), P[1]+sign*r*(n[1]*c))
        p1=(a[0]+n[0]*ra,a[1]+n[1]*ra); p2=(b[0]+n[0]*rb,b[1]+n[1]*rb)
        p3=(b[0]-n[0]*rb,b[1]-n[1]*rb); p4=(a[0]-n[0]*ra,a[1]-n[1]*ra)
        return (f'<path d="M{f(p1[0])} {f(p1[1])} L{f(p2[0])} {f(p2[1])} L{f(p3[0])} {f(p3[1])} L{f(p4[0])} {f(p4[1])} Z" fill="{fill}"/>'
                f'<circle cx="{f(a[0])}" cy="{f(a[1])}" r="{f(ra)}" fill="{fill}"/><circle cx="{f(b[0])}" cy="{f(b[1])}" r="{f(rb)}" fill="{fill}"/>')
    if outline: out.append(shape(ra+ow,rb+ow,outline))
    out.append(shape(ra,rb,fill))
    return ''.join(out)

def smooth(points, fill, close=True):
    """Closed smooth path through points (quadratic midpoints)."""
    n=len(points); mids=[lerp(points[i],points[(i+1)%n],0.5) for i in range(n)]
    d=f'M{f(mids[-1][0])} {f(mids[-1][1])}'
    for i in range(n):
        p=points[i]; m=mids[i]
        d+=f' Q{f(p[0])} {f(p[1])} {f(m[0])} {f(m[1])}'
    return f'<path d="{d} Z" fill="{fill}"/>'


def head_art(k, skin=None, skin_d=None, hair=None):
    """The ORIGINAL character head, side view, in a local frame: +x is the way the face looks, -y is the crown.
    Plain skin face with NO eye, brow or mouth drawn: the profile reads only from the silhouette (forehead, small nose,
    lips, chin, jaw), a small ear, and a full, thick, slightly tousled dark hair cap over the top and back of the head
    down to the ear and the nape, with a spiky fringe at the front hairline."""
    skin=skin or SKIN; skin_d=skin_d or SKIN_D; hair=hair or HAIR
    P=lambda pts: ' '.join(f'{f(x*k)} {f(y*k)}' for x,y in pts)
    o=[]
    # skull and face in one profile silhouette: forehead, nose, upper lip, lower lip, chin, jaw
    o.append(f'<path d="M{P([(-22,-4)])} C{P([(-22,-22),(-6,-31),(10,-29)])} C{P([(19,-27),(24,-19),(24,-10)])} '
             f'C{P([(24,-6),(25,-3),(26,0)])} C{P([(28,3),(31,6),(31.5,8.5)])} C{P([(31,10),(28,10.5),(26.5,11)])} '
             f'C{P([(27.5,12.5),(27.5,14),(26,15)])} C{P([(26.5,16),(26,17),(24.5,17.5)])} C{P([(25.5,20),(24.5,24),(21,26.5)])} '
             f'C{P([(16.5,29.5),(9,29.5),(3,27)])} C{P([(-5,24.5),(-15,20.5),(-20,13)])} C{P([(-22,8),(-22,2),(-22,-4)])} Z" fill="{skin}"/>')
    # hair: a close-fitting cap over a round skull (like the original dead-bug figure). Smooth rounded top just above the
    # skull, a few small spikes at the back of the crown, and the back is one ROUND convex curve hugging the skull down to
    # the nape: everything behind the ear is hair (no bare skull, no diagonal cut, nothing puffy). A small sideburn hook in
    # front of the ear to about mid-ear, and a short fringe that sweeps forward and down to a pointed tip above the brow.
    o.append(f'<path d="M{P([(27.5,-11)])} C{P([(26,-16),(24.5,-20),(22,-23)])} C{P([(17,-31),(7,-35),(-4,-34.5)])} '
             f'L{P([(-11,-33.5)])} L{P([(-13.5,-36.5)])} L{P([(-15.5,-32.5)])} L{P([(-19.5,-33)])} L{P([(-20.5,-28.5)])} '
             f'C{P([(-24,-24),(-26,-15),(-26,-5)])} C{P([(-26,3),(-23,10.5),(-17.5,16)])} C{P([(-15,15.5),(-12.5,14.5),(-10.5,13.8)])} '
             f'C{P([(-8,13.3),(-5,13),(-3,11.5)])} L{P([(-2,-4)])} C{P([(-1,-5),(0,-5),(0.5,-4.5)])} '
             f'L{P([(1.5,4.5)])} L{P([(4,5)])} L{P([(6.5,-8)])} C{P([(7,-12),(9,-14.5),(12,-15)])} '
             f'L{P([(15,-12)])} L{P([(17,-16)])} L{P([(20,-11.5)])} L{P([(22,-14.5)])} Z" fill="{hair}"/>')
    # small ear, drawn over the hair so it always shows
    o.append(f'<ellipse cx="{f(-5*k)}" cy="{f(5*k)}" rx="{f(5.5*k)}" ry="{f(8*k)}" fill="{skin}" stroke="{skin_d}" stroke-width="{f(0.8*k)}"/>')
    o.append(f'<path d="M{P([(-6.5,2)])} C{P([(-4,2),(-3,5),(-5,8)])}" stroke="{skin_d}" stroke-width="{f(0.8*k)}" fill="none" stroke-linecap="round" opacity="0.7"/>')
    return ''.join(o)

class Side:
    """Facing left. All joints are given in world px."""
    def __init__(self, hip, shoulder, sign=1):
        self.hip=hip; self.shoulder=shoulder; self.aw=1.0
        self.axis=unit(sub(shoulder,hip))
        self.n=mul((self.axis[1], -self.axis[0]), sign)     # front of the body
    # ---- pieces
    def _note_low(self, pts):
        # lowest painted point of a shoe (sole stroke is 8 wide, so +4 on the sole line)
        y=max(q[1] for q in pts)+4
        self.lowest=max(getattr(self,'lowest',-1e9), y)
    def shoe(self, ankle, dirdeg, far=False, bend=False, flip=False):
        """dirdeg: toe direction. 0 = pointing left. positive = toe pointing down.
        bend=True: the foot bends at the ball (a calf raise): heel to ball tilts by dirdeg, the toes stay flat on the floor."""
        r=math.radians(dirdeg); d=(-math.cos(r), math.sin(r)); p=(d[1],-d[0])
        if flip: p=(-p[0],-p[1])          # mirrored shoe: toes pointing right with the sole still underneath
        def W(u,w): return (ankle[0]+d[0]*u+p[0]*w, ankle[1]+d[1]*u+p[1]*w)
        col=SHOE_F if far else SHOE
        if bend and dirdeg>0.5:
            u0,w0=30*S,24*S; piv=W(u0,w0)
            def F(u,w): return (piv[0]-(u-u0), piv[1]+(w-w0))
            o=[smooth([W(-15,-8),W(4,-10),W(18,-1),F(34,6),F(46,12),F(48,20),F(u0,20),W(-16,20)],col)]
            a=W(-17,18); b=W(u0,21); c=F(49,21)
            o.append(f'<path d="M{f(a[0])} {f(a[1])} L{f(b[0])} {f(b[1])} L{f(c[0])} {f(c[1])}" stroke="{SOLE if not far else "#B24F15"}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>')
            l0=W(8,-2); l1=W(18,3)
            o.append(f'<path d="M{f(l0[0])} {f(l0[1])} L{f(l1[0])} {f(l1[1])}" stroke="#4A484B" stroke-width="2.5" stroke-linecap="round"/>')
            self._note_low([a,b,c]+[W(-15,-8),W(4,-10),W(18,-1),F(34,6),F(46,12),F(48,20)])
            return ''.join(o)
        up=[W(-15,-6),W(4,-9),W(22,2),W(42,10),W(46,16),W(-16,16)]
        o=[]
        o.append(f'<rect x="{f(ankle[0]-13)}" y="{f(ankle[1]-14)}" width="26" height="14" rx="3" fill="{SOCK}" transform="rotate({f(-dirdeg*0)} {f(ankle[0])} {f(ankle[1])})"/>' if False else '')
        o.append(smooth([W(-15,-8),W(4,-10),W(24,2),W(46,12),W(48,20),W(-16,20)],col))
        o.append(f'<path d="M{f(W(-17,18)[0])} {f(W(-17,18)[1])} L{f(W(49,21)[0])} {f(W(49,21)[1])}" stroke="{SOLE if not far else "#B24F15"}" stroke-width="8" stroke-linecap="round"/>')
        o.append(f'<path d="M{f(W(10,0)[0])} {f(W(10,0)[1])} L{f(W(24,6)[0])} {f(W(24,6)[1])}" stroke="#4A484B" stroke-width="2.5" stroke-linecap="round"/>')
        self._note_low([W(-17,18),W(49,21),W(-15,-8),W(4,-10),W(24,2),W(46,12),W(48,20),W(-16,20)])
        return ''.join(o)
    def leg(self, ankle, foot_deg, far, prefer=(-1,0), bend=False, flip=False):
        knee=ik(self.hip, ankle, THIGH, SHIN, prefer)
        skin=SKIN_F if far else SKIN; od=SKIN_D if not far else '#9A6540'
        s=[]
        # sock + shin + thigh
        s.append(cap(knee, ankle, 20*S, 14.5*S, skin, od, 2.4))
        s.append(cap(self.hip, knee, 29*S, 21*S, skin, od, 2.4))
        s.append(self.shoe(ankle, foot_deg, far, bend, flip))
        return ''.join(s), knee
    def shorts(self, knee, far):
        col=SHORTS_F if far else SHORTS
        end=lerp(self.hip, knee, 0.56)
        s=cap(self.hip, end, 34*S, 30*S, col, None)
        if not far:
            a=lerp(self.hip,knee,0.14); b=lerp(self.hip,knee,0.5)
            # stripe sits on the outside of the leg: slightly toward the front
            sd=unit(sub(knee,self.hip)); nn=(sd[1],-sd[0])
            sh=3*S
            a=(a[0]+nn[0]*sh,a[1]+nn[1]*sh); b=(b[0]+nn[0]*sh,b[1]+nn[1]*sh)
            s+=f'<path d="M{f(a[0])} {f(a[1])} L{f(b[0])} {f(b[1])}" stroke="{STRIPE}" stroke-width="6" stroke-linecap="round"/>'
        return s
    def torso(self):
        h=self.hip; a=self.axis; n=self.n; L=TORSO
        def P(t,w): return (h[0]+a[0]*t*L+n[0]*w*S, h[1]+a[1]*t*L+n[1]*w*S)
        pts=[P(0.07,-40),P(0.0,-6),P(0.06,35),P(0.3,33),P(0.62,42),P(0.93,33),P(1.05,6),P(0.97,-30),P(0.6,-38),P(0.25,-38)]
        # hem of the shirt (shorts show below)
        return smooth(pts, SHIRT)
    def neck_head(self, tilt=0.0, part='both', bend=0.35):
        sh=self.shoulder; a=self.axis
        r=math.radians(tilt)
        up=(a[0]*math.cos(r)-a[1]*math.sin(r), a[0]*math.sin(r)+a[1]*math.cos(r))
        sg=1 if (self.n[0]*(up[1])-self.n[1]*(up[0]))>=0 else -1  # keep front consistent with the body
        nrm=(up[1]*(-1)*-1, -up[0])
        nrm=mul(nrm, 1 if (nrm[0]*self.n[0]+nrm[1]*self.n[1])>=0 else -1)
        # the head sits on the line of the spine (the neck only bends a little: 35% of the tilt) and the head itself
        # turns by the full tilt, so a prone figure looks at the floor ahead of its hands without the head rearing up
        r2=math.radians(tilt*bend)
        along=(a[0]*math.cos(r2)-a[1]*math.sin(r2), a[0]*math.sin(r2)+a[1]*math.cos(r2))
        neck_top=add(sh, mul(along, 30*S))
        c=add(sh, mul(along, 66*S)); c=add(c, mul(nrm, 3*S))
        s=[cap(add(sh,mul(along,2)), neck_top, 14*S, 12*S, SKIN_D, None)]
        dn=mul(up,-1)
        k=S*1.32
        h=f'<g transform="matrix({f(nrm[0])} {f(nrm[1])} {f(dn[0])} {f(dn[1])} {f(c[0])} {f(c[1])})">'+head_art(k)+'</g>'
        if part=='neck': return s[0]
        if part=='head': return h
        return s[0]+h
    def arm(self, hand, far, prefer=(1,0.3), shoulder_off=(0,0), hold=None, elbow=None):
        sh=add(self.shoulder, mul(self.axis,-8*S)); sh=add(sh, shoulder_off)
        if far: sh=add(sh,(3*S,0))
        if elbow is None: elbow=ik(sh, hand, UARM, FARM, prefer)
        skin=SKIN_F if far else SKIN; od=SKIN_D if not far else '#9A6540'
        shirt=SHIRT_F if far else SHIRT
        s=[]
        s.append(cap(elbow, hand, 14*S*self.aw, 11*S*self.aw, skin, od, 2.2))
        s.append(cap(sh, elbow, 18*S*self.aw, 14.5*S*self.aw, skin, od, 2.2))
        # sleeve over the top 52% of the upper arm
        e=lerp(sh,elbow,0.55); s.append(cap(sh, e, 21*S*self.aw, 19*S*self.aw, shirt, None))
        # hand
        s.append(f'<circle cx="{f(hand[0])}" cy="{f(hand[1])}" r="{f(12*S*self.aw)}" fill="{skin}" stroke="{od}" stroke-width="2"/>')
        if hold: s.append(hold(hand, elbow))
        return ''.join(s), elbow

def dumbbell(hand, ang=90):
    """Dumbbell with the bar through the hand. ang: bar direction in degrees (0 = horizontal)."""
    r=math.radians(ang); d=(math.cos(r),math.sin(r))
    def P(u): return (hand[0]+d[0]*u, hand[1]+d[1]*u)
    s=[]
    a,b=P(-13),P(13)
    s.append(f'<path d="M{f(a[0])} {f(a[1])} L{f(b[0])} {f(b[1])}" stroke="#151416" stroke-width="7" stroke-linecap="round"/>')
    for u in (-17,17):
        c=P(u)
        s.append(f'<g transform="translate({f(c[0])} {f(c[1])}) rotate({f(ang)})"><rect x="-6" y="-14" width="12" height="28" rx="4" fill="{BELL}"/><rect x="-6" y="-14" width="3.5" height="28" rx="2" fill="{BELL_L}"/></g>')
    return ''.join(s)

def svg(body, ground=None):
    g=''
    if ground: g=f'<rect x="{f(ground[0])}" y="{f(ground[1])}" width="{f(ground[2])}" height="5" rx="2" fill="#1B1B1D"/>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480" width="480" height="480"><rect width="480" height="480" fill="{BG}"/>{g}{body}</svg>'


def shoe_drop(dirdeg, bend=False, flip=False):
    """How far the lowest painted point of a shoe sits below its ankle point."""
    t=Side((0,0),(0,-10)); t.shoe((0,0),dirdeg,False,bend,flip); return t.lowest
ANKLE_FIXES=[]
FLOOR_TOL=1.0  # up to 1 px overlap into the 5 px floor line is contact, not penetration
LIFTS=[]
def compose(p, ground=None, back='', front_extra=''):
    """p: dict with hip, shoulder, sign, tilt, near/far ankle + foot deg, hands, prefers, hold fns."""
    B=Side(p['hip'],p['shoulder'],p.get('sign',1)); B.aw=p.get('arm_w',1.0)
    if ground:   # FLOOR RULE, per foot: raise an ankle just enough that its shoe never goes through the floor line
        p=dict(p)
        for s_ in ('near','far'):
            a=p[s_+'_ankle']; off=shoe_drop(p.get(s_+'_foot',0),p.get(s_+'_foot_bend',False),p.get(s_+'_foot_flip',False))
            if a[1]+off > ground[1]+FLOOR_TOL:
                ANKLE_FIXES.append(a[1]+off-ground[1]); p[s_+'_ankle']=(a[0],ground[1]-off)
    out=[back]
    far_arm,_=B.arm(p['far_hand'],True,p.get('arm_prefer',(1,0.3)),hold=p.get('far_hold'),elbow=p.get('far_elbow'))
    out.append(far_arm)
    fl,fk=B.leg(p['far_ankle'],p.get('far_foot',0),True,p.get('far_leg_prefer',p.get('leg_prefer',(-1,0))),p.get('far_foot_bend',False),p.get('far_foot_flip',False))
    out.append(fl); out.append(B.shorts(fk,True))
    nl,nk=B.leg(p['near_ankle'],p.get('near_foot',0),False,p.get('near_leg_prefer',p.get('leg_prefer',(-1,0))),p.get('near_foot_bend',False),p.get('near_foot_flip',False))
    out.append(nl); out.append(B.shorts(nk,False))
    if p.get('head_over_arm'):        # neck tucked under the shirt, head drawn over the arm (arms overhead by the ears)
        out.append(B.neck_head(p.get('tilt',0),'neck',p.get('neck_bend',0.35))); out.append(B.torso()); head=B.neck_head(p.get('tilt',0),'head',p.get('neck_bend',0.35))
    else:
        out.append(B.torso()); head=B.neck_head(p.get('tilt',0),'both',p.get('neck_bend',0.35)); out.append(head)
    na,_=B.arm(p['near_hand'],False,p.get('arm_prefer',(1,0.3)),hold=p.get('near_hold'),elbow=p.get('near_elbow'))
    out.append(na)
    if p.get('head_over_arm'): out.append(head)      # arms overhead by the ears: keep the face readable
    out.append(front_extra)
    # FLOOR RULE: no shoe (heel, sole or toe) may ever go below the floor line. If a pose would push one through,
    # the whole figure is lifted so the lowest shoe point sits exactly on the floor.
    if ground and getattr(B,'lowest',-1e9) > ground[1]+FLOOR_TOL:
        lift=B.lowest-ground[1]
        LIFTS.append(lift)
        return svg(back+f'<g transform="translate(0 {-lift:.2f})">'+''.join(out[1:])+'</g>',ground)
    return svg(''.join(out),ground)
