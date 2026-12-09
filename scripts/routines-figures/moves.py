import math
from figure import *
import front as FR

FL=440
ANK=FL-24
LEG=THIGH+SHIN
def dist(a,b): return math.hypot(a[0]-b[0],a[1]-b[1])
def sm(x): return 0.5-0.5*math.cos(2*math.pi*(x%1.0))
def sine(x,k=1,ph=0): return math.sin(2*math.pi*(k*x+ph))
def hold(x, ramp=0.22):
    x=x%1.0
    if x<ramp: return 0.5-0.5*math.cos(math.pi*x/ramp)
    if x<0.5: return 1.0
    if x<0.5+ramp: return 0.5+0.5*math.cos(math.pi*(x-0.5)/ramp)
    return 0.0
def sh_from(hip, lean):   # standing-style torso, lean degrees toward the front (left)
    return (hip[0]-math.sin(math.radians(lean))*TORSO, hip[1]-math.cos(math.radians(lean))*TORSO)
def foot_ankle(ball, th):
    r=math.radians(th); d=(-math.cos(r),math.sin(r)); p=(math.sin(r),math.cos(r))
    return (ball[0]-30*S*d[0]-24*S*p[0], ball[1]-30*S*d[1]-24*S*p[1])
def polar_a(origin, ang, length):  # 0 down, + toward left
    r=math.radians(ang); return (origin[0]-math.sin(r)*length, origin[1]+math.cos(r)*length)
def bell_h(ang=38): return lambda hand,elbow: dumbbell(hand,ang)
def bell_v(): return lambda hand,elbow: dumbbell(hand,90)
STAND_HIP=ANK-LEG*0.985

# ------------------------------------------------------------------ legs / standing
def squat(x, bells=False):
    d=sm(x); ax=272
    hip=(ax+52*d-4, STAND_HIP+88*d); lean=6+28*d; sh=sh_from(hip,lean)
    if bells:
        hand=(sh[0]+4, sh[1]+UARM+FARM-4); fh=(hand[0]+4,hand[1]-3)
        return dict(hip=hip,shoulder=sh,near_ankle=(ax,ANK),far_ankle=(ax-8,ANK),near_hand=hand,far_hand=fh,tilt=-8*d,
                    near_hold=bell_h(),far_hold=bell_h(),arm_prefer=(1,0.2))
    hand=(sh[0]-24-84*d, sh[1]+96-112*d)
    return dict(hip=hip,shoulder=sh,near_ankle=(ax,ANK),far_ankle=(ax-8,ANK),near_hand=hand,far_hand=(hand[0]-4,hand[1]-2),tilt=-10*d,arm_prefer=(0.4,1))
def dumbbell_squat(x): return squat(x,True)

def reverse_lunge(x):
    d=hold(x,0.28)*1.0; fx=262
    near=(fx,ANK)
    back_ball=(fx+60+118*d, FL-4)
    back_ank=foot_ankle(back_ball, 40+30*d) if d>0.02 else (fx+10,ANK)
    # blend from standing ankle to the pivot ankle
    k=min(1,d*4)
    back_ank=(fx+10+(back_ank[0]-fx-10)*k, ANK+(back_ank[1]-ANK)*k) if d>0.02 else (fx+10,ANK)
    hip=(fx+34*d+6, STAND_HIP+90*d); sh=sh_from(hip,4+4*d)
    hand=(hip[0]-10, hip[1]-16); fhand=(hand[0]+6,hand[1])
    return dict(hip=hip,shoulder=sh,near_ankle=near,far_ankle=back_ank,far_foot=(40+30*d)*min(1,d*4),far_foot_bend=True,near_hand=hand,far_hand=fhand,tilt=0,
                arm_prefer=(1,0.1),near_elbow=None)

def _lift_feet(p, body=False):
    """Keep every shoe on or above the floor: a tipped-up foot (rear lunge foot, calf raise) is lifted so the toe
    just touches the floor instead of poking through it. body=True lifts the whole body with it (calf raises)."""
    lift_body=0
    for sd in ('near','far'):
        a=p[sd+'_ankle']; low=a[1]+_shoe_low(p.get(sd+'_foot',0))-(FL+1)
        if low>0:
            p[sd+'_ankle']=(a[0],a[1]-low); lift_body=max(lift_body,low)
    if body and lift_body>0:
        for k in ('hip','shoulder','near_hand','far_hand','near_elbow','far_elbow'):
            if p.get(k) is not None: p[k]=(p[k][0],p[k][1]-lift_body)
    return p

def calf_raise(x):
    """Heels lift and the body rises onto the balls of the feet. The foot bends at the ball: heel to ball tilts up,
    the toes stay flat on the floor, the ankle extends in line with the shin. One slow rep in 6 s."""
    d=sm(x); ball=(236,FL-4)
    th=40*d
    ank=foot_ankle(ball, th)
    hip=(ank[0]+4, ank[1]-LEG*0.985); sh=sh_from(hip,2)
    hand=(sh[0]-6, sh[1]+UARM+FARM-10)
    return dict(hip=hip,shoulder=sh,near_ankle=ank,near_foot=th,far_ankle=(ank[0]+8,ank[1]),far_foot=th,
                near_foot_bend=True,far_foot_bend=True,near_hand=hand,far_hand=(hand[0]+4,hand[1]-3),arm_prefer=(1,0.2))

def wall_sit(x):
    """A held wall sit: back flat on the wall, thighs level, knees at 90 degrees over the ankles, shins vertical, feet
    flat. Arms crossed on the chest. Only a slow breath moves (two breaths in 6 s); hips, feet and the floor never move."""
    wallX=372
    br=0.5-0.5*math.cos(2*math.pi*2*x)          # 0..1, two breaths per loop, seamless
    hip=(wallX-30*S-2, ANK-SHIN)
    ank=(hip[0]-THIGH, ANK)
    sh=(hip[0]+2, hip[1]-TORSO-1.6*br)
    hand=(sh[0]-34, sh[1]+34-1.2*br)             # forearms folded across the chest
    back=(f'<rect x="{wallX+6}" y="-400" width="1200" height="{FL+400}" fill="#131315"/>'
          f'<rect x="{wallX}" y="-400" width="8" height="{FL+400}" fill="#222225"/>')
    return dict(hip=hip,shoulder=sh,near_ankle=ank,far_ankle=(ank[0]+6,ank[1]),near_hand=hand,far_hand=(hand[0]+8,hand[1]-6),
                tilt=0,arm_prefer=(-0.4,1),leg_prefer=(-1,-0.2),_back=back)

def _gait(x, k, lift_h, arm_a, knee_up=1.0, fx=262, bounce=8):
    """Running-in-place. Returns pose."""
    ph=2*math.pi*k*x
    hipy=STAND_HIP-bounce*abs(math.sin(ph))
    hip=(fx,hipy); sh=sh_from(hip,6)
    def leg(p):
        l=max(0,math.sin(p))               # 0..1 knee up
        stance=(fx+6-10*math.cos(p), ANK)
        raised=(hip[0]-THIGH*0.9*knee_up, hip[1]+SHIN*0.92)
        raised=(raised[0], max(raised[1], ANK-lift_h))
        a=(stance[0]+(raised[0]-stance[0])*l, stance[1]+(raised[1]-stance[1])*l)
        foot=30*l
        # on the bounce the stance leg would have to stretch past its length: come up onto the ball of the foot instead
        if l==0 and math.dist(hip,a)>THIGH+SHIN-2:
            # rise onto the ball: tip the foot down just enough, with the toe still touching the floor
            for fdeg in range(0,61,2):
                a2=(a[0], FL+1-_shoe_low(fdeg))
                if math.dist(hip,a2)<=THIGH+SHIN-2: break
            a=a2; foot=fdeg
        return a, foot
    na,nf=leg(ph); fa,ff=leg(ph+math.pi)
    def armp(p):
        al=arm_a*math.sin(p)                # upper arm swing, + forward
        el=polar_a(sh,al,UARM)
        ha=polar_a(el,al+100,FARM)
        return el,ha
    ne,nh=armp(ph+math.pi); fe,fh=armp(ph)
    return dict(hip=hip,shoulder=sh,near_ankle=na,near_foot=nf,far_ankle=fa,far_foot=ff,near_hand=nh,far_hand=fh,near_elbow=ne,far_elbow=fe,tilt=-4)
def high_knees(x): return _gait(x,6,95,52,1.0,bounce=10)
def march(x): return _gait(x,3,48,30,0.62,bounce=3)

def thigh_stretch(x):
    d=hold(x,0.28); ax=270
    hip=(ax+2, STAND_HIP); sh=sh_from(hip,0)
    th=-6*d
    knee=polar_a(hip,th,THIGH); flex=150*d
    ank_near=polar_a(knee, th-flex, SHIN)
    hand=(ank_near[0]+2, ank_near[1]-6) if d>0.05 else (sh[0]-4, sh[1]+UARM+FARM-8)
    hand=(sh[0]-4+(ank_near[0]+4-sh[0]+4)*d, (sh[1]+UARM+FARM-8)+(ank_near[1]-6-(sh[1]+UARM+FARM-8))*d)
    far=(ax+4,ANK)
    return dict(hip=hip,shoulder=sh,near_ankle=ank_near,near_foot=-40*d+0,far_ankle=far,near_hand=hand,far_hand=(sh[0]-10,sh[1]+UARM+FARM-14),
                tilt=0,arm_prefer=(0.3,1),leg_prefer=(-1,0.2))

def jump_squat(x):
    u=(x*3)%1.0; ax=272
    if u<0.42: d=sm(u/0.42*0.5); h=0
    elif u<0.58: d=1-sm((u-0.42)/0.16*0.5)*0+0; d=1-((u-0.42)/0.16); h=0
    elif u<0.84: d=0; h=44*math.sin(math.pi*(u-0.58)/0.26)
    else: d=0.55*(1-(u-0.84)/0.16)*(1 if u<0.9 else 1); d=0.55*sm(0.5+ (u-0.84)/0.16*0.5)*2 if False else 0.55*(1-(u-0.84)/0.16); h=0
    hip=(ax+60*d-4, STAND_HIP+98*d-h); lean=6+34*d; sh=sh_from(hip,lean)
    a=min(1,h/36)
    L=UARM+FARM
    hang=(sh[0]+2, sh[1]+L-8); back=(sh[0]+52, sh[1]+62); air=(sh[0]-26, sh[1]-L*0.82)
    w=min(1,d*1.6)
    hand=(hang[0]+(back[0]-hang[0])*w, hang[1]+(back[1]-hang[1])*w)
    hand=(hand[0]+(air[0]-hand[0])*a, hand[1]+(air[1]-hand[1])*a)
    ank=(ax,ANK-h); fo=(35*min(1,h/30))
    return dict(hip=hip,shoulder=sh,near_ankle=ank,near_foot=fo,far_ankle=(ax-8,ANK-h),far_foot=fo,near_hand=hand,far_hand=(hand[0]+4,hand[1]-2),tilt=-8*d,arm_prefer=(0.6,1))

def single_leg_calf_raise(x):
    """Standing on one foot, same rigid foot as the calf raise: the heel lifts, the foot bends only at the ball, the toes
    stay on the floor. The other leg is lifted behind: thigh about vertical (a touch forward), knee bent about 85
    degrees, shin back, toes pointed down and relaxed. The lifted foot is held still, well clear behind the standing
    calf, and the far leg is drawn behind the standing leg. Hands rest lightly on the hips."""
    p=calf_raise(x); hip=p['hip']; sh=p['shoulder']
    ta=math.radians(-5)                                   # thigh a touch forward of vertical
    knee=(hip[0]+THIGH*math.sin(ta), hip[1]+THIGH*math.cos(ta))
    sa=math.radians(80)                                   # shin 85 degrees from the thigh, pointing back
    p['far_ankle']=(knee[0]+SHIN*0.995*math.sin(sa), knee[1]+SHIN*0.995*math.cos(sa))
    p['far_foot']=155; p['far_foot_bend']=False           # plantar-flexed: toes point back (right) and a little down, sole up and back, heel nearest the bum
    p['far_leg_prefer']=(-1,0.0); p['near_leg_prefer']=(-1,0.2)
    hand=(hip[0]-8, hip[1]-14)                            # hands on the hips, elbows out behind
    p['near_hand']=hand; p['far_hand']=(hand[0]+5,hand[1]-2); p['arm_prefer']=(1,-0.2)
    return p

def _shoe_low(dirdeg):
    """How far below the ankle the lowest point of the shoe sits for a toe direction (see Side.shoe)."""
    r=math.radians(dirdeg); d=(-math.cos(r), math.sin(r)); p=(d[1],-d[0])
    pts=[(-15,-8),(4,-10),(24,2),(46,12),(48,20),(-16,20),(-17,22),(49,25)]
    return max(d[1]*u+p[1]*w for u,w in pts)
def bulgarian(x):
    """Side view. Front foot flat with the knee over it; rear foot plantar-flexed, laces down on the bench seat, sole up,
    toes pointing back. The rear ankle stays extended (about 140 degrees between shin and foot) and the foot rolls on
    its laces as the shin angle changes, so it never hooks up. Lowering: the rear knee drops toward the floor under
    the hip, the rear shin angles back up to the bench. Torso upright to slightly forward, dumbbells at the sides."""
    d=hold(x,0.28); fx=232
    near=(fx,ANK)
    benchTop=352+_shoe_low(160)                    # same seat height as before
    benchX=410
    hip=(290+28*d, 256+82*d)
    sh=sh_from(hip, 6+6*d)
    hand=(sh[0]+2, sh[1]+UARM+FARM-4)
    prefer=(-0.2,1)
    ax=426; ay=352
    for _ in range(8):
        kn=ik(hip,(ax,ay),THIGH,SHIN,prefer)
        a_s=math.degrees(math.atan2(ay-kn[1],ax-kn[0]))   # shin direction, + = down (screen)
        a_f=max(-4,min(20,a_s+40))                        # foot about 40 degrees off the shin line: plantar-flexed
        rear_deg=180-a_f
        ay=benchTop-_shoe_low(rear_deg)                   # laces / toes just touch the seat
    rear=(ax,ay)
    back=(f'<rect x="{benchX-24}" y="{benchTop:.1f}" width="104" height="16" rx="6" fill="#2A2A2D"/>'
          f'<rect x="{benchX-8}" y="{benchTop+14:.1f}" width="10" height="{FL-benchTop-12:.1f}" fill="#202022"/><rect x="{benchX+56}" y="{benchTop+14:.1f}" width="10" height="{FL-benchTop-12:.1f}" fill="#202022"/>')
    return dict(hip=hip,shoulder=sh,near_ankle=near,near_foot=0,far_ankle=rear,far_foot=rear_deg,near_hand=hand,far_hand=(hand[0]+4,hand[1]-2),
                near_hold=bell_h(),far_hold=bell_h(),tilt=-6*d,arm_prefer=(1,0.2),_back=back,
                near_leg_prefer=(-1,0.1), far_leg_prefer=prefer)

def rdl(x):
    d=sm(x); ax=262
    hip=(ax+56*d+2, STAND_HIP+3+16*d); lean=4+76*d; sh=sh_from(hip,lean)   # soft knees throughout, never locked
    hand=(sh[0]-6+0, sh[1]+UARM+FARM-6); 
    return dict(hip=hip,shoulder=sh,near_ankle=(ax,ANK),far_ankle=(ax-8,ANK),near_hand=hand,far_hand=(hand[0]+4,hand[1]-3),
                near_hold=bell_h(),far_hold=bell_h(),tilt=-30*d,arm_prefer=(1,0.2),leg_prefer=(-1,0))

# ------------------------------------------------------------------ floor / plank
FLOOR=FL-6
def glute_bridge(x):
    d=hold(x,0.28); th=math.radians(34*d)
    sh=(150, FLOOR-32)
    hip=(sh[0]+TORSO*math.cos(th), sh[1]-TORSO*math.sin(th)+ (0 if d==0 else 0))
    hip=(hip[0], hip[1]+0) 
    ank=(sh[0]+TORSO+THIGH*0.82+14, FLOOR-24)
    hand=(sh[0]+UARM+FARM-8, FLOOR-14)
    return dict(hip=hip,shoulder=sh,sign=-1,near_ankle=ank,near_foot=180,far_ankle=(ank[0]-14,ank[1]),far_foot=180,
                near_foot_flip=True,far_foot_flip=True,   # heels under the knees, toes pointing away from the body
                near_hand=hand,far_hand=(hand[0]-4,hand[1]),tilt=34*d,neck_bend=1.0,leg_prefer=(0,-1),arm_prefer=(0,-1),_ground=(30,FLOOR,420))

def mountain_climber(x):
    """High plank, side view: hands under the shoulders, arms straight, body in one line, hips level, head neutral
    looking at the floor just ahead of the hands. Knees drive alternately toward the chest; the trailing foot stays on
    its toes on the floor. Three drives per leg in 6 s."""
    k=3; ph=2*math.pi*k*x
    base=_pushup_side(0, FL-12)
    sh=base['shoulder']; hip0=base['hip']; plank_ank=base['near_ankle']; hand=base['near_hand']
    hip=(hip0[0],hip0[1]-8*max(0,math.sin(ph))-8*max(0,math.sin(ph+math.pi)))
    def leg(p):
        l=max(0,math.sin(p))
        drive=(hip[0]-34, FL-62)                  # knee up under the chest, foot off the floor
        ly=l**0.35                                # the foot lifts first, then travels forward: knee clears the floor
        a=(plank_ank[0]+(drive[0]-plank_ank[0])*l, plank_ank[1]+(drive[1]-plank_ank[1])*ly)
        return a, base['near_foot']*(1-l)+40*l, l<0.12, (-0.6-0.4*min(1,l*3), 0.8-0.6*min(1,l*3))
    na,nf,nb,npf=leg(ph); fa,ff,fb,fpf=leg(ph+math.pi)
    # the driving knee passes under the hips: lift the hips just enough that it never brushes through the floor
    for a_,pf_ in ((na,npf),(fa,fpf)):
        kn=ik(hip,a_,THIGH,SHIN,pf_)
        if kn[1]>FL-24: hip=(hip[0],hip[1]-(kn[1]-(FL-24)))
    return dict(hip=hip,shoulder=sh,near_ankle=na,near_foot=nf,far_ankle=fa,far_foot=ff,near_foot_bend=nb,far_foot_bend=fb,near_leg_prefer=npf,far_leg_prefer=fpf,near_hand=hand,far_hand=(hand[0]+3,hand[1]),
                tilt=32,leg_prefer=(-0.6,0.8),arm_prefer=(1,-0.35),_ground=(60,FL,380))
def long_lever_plank(x):
    """Forearm plank with the elbows a little ahead of the shoulders: forearms on the mat, body one rigid straight line
    from head to heels, hips level, on the toes, head neutral looking at the floor. Static hold, only breathing."""
    br=1.0*math.sin(2*math.pi*2*x)
    elbow=(150,FL-14); hand=(92,FL-15)
    ea=math.radians(24)                              # upper arm leans back: elbows ahead of the shoulders
    sh=(elbow[0]+UARM*math.sin(ea)+8*S*0.4, elbow[1]-UARM*math.cos(ea)-8*S*0.9)
    R=TORSO+LEG*0.992
    th=60; b0=(0,FL-4); a0=foot_ankle(b0,th); off=(a0[0]-b0[0],a0[1]-b0[1])
    ank_y=a0[1]
    ank=(sh[0]+math.sqrt(R*R-(ank_y-sh[1])**2), ank_y)
    hip=add(sh, mul(unit(sub(ank,sh)),TORSO)); hip=(hip[0],hip[1]+br)
    return dict(hip=hip,shoulder=sh,near_ankle=ank,near_foot=th,far_ankle=(ank[0]+6,ank[1]),far_foot=th,near_foot_bend=True,far_foot_bend=True,
                near_hand=hand,far_hand=(hand[0]+5,hand[1]),near_elbow=elbow,far_elbow=(elbow[0]+5,elbow[1]),tilt=32,
                leg_prefer=(-0.6,0.8),arm_prefer=(1,0.2),_ground=(30,FL,420))
def hollow_rock(x):
    """On the back in a rigid hollow (boat) shape: lower back on the mat, shoulders and head lifted with the chin a
    little tucked, arms straight overhead by the ears, straight legs together lifted. The whole shape rocks head to toe
    about its middle, rolling on the curved back. Three rocks in 6 s."""
    rock=sine(x,3)
    th=math.radians(5*rock)                        # whole-body rotation, + = feet down / head up
    P=(272, FLOOR)                                 # contact under the lower back
    hipL=(0,-30)
    shL=(hipL[0]-TORSO*math.cos(math.radians(28)), hipL[1]-TORSO*math.sin(math.radians(28)))
    L=LEG*0.995
    ankL=(hipL[0]+L*math.cos(math.radians(18)), hipL[1]-L*math.sin(math.radians(18)))
    reach=(UARM+FARM)*0.99
    handL=(shL[0]-reach*math.cos(math.radians(30)), shL[1]-reach*math.sin(math.radians(30)))
    roll=-150*th                                   # rolling on the curved back moves the contact point
    def T(p):
        c,s_=math.cos(-th),math.sin(-th)
        return (P[0]+roll+p[0]*c-p[1]*s_, P[1]+p[0]*s_+p[1]*c)
    hip=T(hipL); sh=T(shL); ank=T(ankL); hand=T(handL)
    v=unit(sub(ank,hip)); fd=180+math.degrees(math.atan2(-v[1],v[0]))   # toes pointed along the legs
    return dict(hip=hip,shoulder=sh,sign=-1,near_ankle=ank,near_foot=fd,far_ankle=(ank[0]-3,ank[1]-3),far_foot=fd,
                near_foot_flip=True,far_foot_flip=True,
                near_hand=hand,far_hand=(hand[0]-3,hand[1]-3),tilt=22,head_over_arm=True,leg_prefer=(0,-1),arm_prefer=(0,-1),_ground=(30,FLOOR,420))
def russian_twist(x):
    """Side view. Sitting on the floor, torso leaning back about 45 degrees with a straight back, knees bent, heels
    resting on the floor with the feet flexed and the toes pointing up off the floor (beginner version). Both hands
    hold one dumbbell end-on in front of the chest. The torso turns so the dumbbell taps beside the near hip (in
    front of the body) and then beside the far hip (behind the body, partly hidden). Two taps each side."""
    tw=math.sin(2*math.pi*2*x)                   # +1 near hip, -1 far hip
    e=abs(tw)**0.8
    hip=(318,FLOOR-30); ta=math.radians(45)
    sh=(hip[0]+TORSO*math.sin(ta), hip[1]-TORSO*math.cos(ta))
    axis=unit(sub(sh,hip)); front=(axis[1],-axis[0])           # toward the knees and up
    # thighs and knees stay where they were with the feet lifted; only the shins swing down so the heels rest on the
    # floor line (1 px into the 5 px line so the contact reads), feet flexed with the toes up off the floor
    FT=-30
    knee=ik(hip,(hip[0]-THIGH*0.95-SHIN*0.62, hip[1]-52),THIGH,SHIN,(0,-1))
    ay=FLOOR-shoe_drop(FT)+1; ank=(knee[0]-math.sqrt(SHIN**2-(ay-knee[1])**2), ay)
    c0=add(add(sh, mul(axis,-40*S)), mul(front,54*S))          # dumbbell in front of the chest
    tap=(hip[0]-30, FLOOR-22)                                  # beside the hip, just above the floor
    c=lerp(c0,tap,e)
    behind = tw<0
    return dict(hip=hip,shoulder=sh,near_ankle=ank,near_foot=FT,far_ankle=(ank[0]-6,ank[1]),far_foot=FT,
                near_hand=(c[0]+5,c[1]+2),far_hand=(c[0]-5,c[1]-2),tilt=-4,leg_prefer=(0,-1),arm_prefer=(front[0]*0.2-axis[0]*0.2+0.8,1),
                _bell=c,_behind=behind,_ground=(30,FLOOR,420))

def hanging_leg_raise(x):
    """Side view. Hanging from a bar, arms straight overhead, body vertical, head facing forward with the chin well
    clear of the bar. Straight legs rise to hip height with the toes pointed, then lower slowly. One rep in 6 s."""
    d=hold(x,0.3); barY=-30
    hx=258
    reach=(UARM+FARM)*0.99
    hand=(hx+16,barY+2); fhand=(hx+22,barY+2)   # hands a touch behind the head line so the face shows
    sh=(hx+2, barY+2+math.sqrt(reach**2-14**2)+8*S)          # arm joint sits 8*S below the shoulder point
    hip=(sh[0]+1, sh[1]+TORSO)
    a=math.radians(4+86*d)               # 4 = hanging, 90 = legs level with the hips
    L=LEG*0.997
    ank=(hip[0]-L*math.sin(a), hip[1]+L*math.cos(a))
    foot=90-math.degrees(a)+8            # toes pointed, following the shin
    back=(f'<rect x="150" y="{barY-6}" width="240" height="12" rx="6" fill="#3A3A3E"/><rect x="146" y="{barY-6}" width="10" height="{FL-barY+6}" fill="#1F1F22"/><rect x="384" y="{barY-6}" width="10" height="{FL-barY+6}" fill="#1F1F22"/>')
    return dict(hip=hip,shoulder=sh,near_ankle=ank,near_foot=foot,far_ankle=(ank[0]+7,ank[1]-3),far_foot=foot,near_hand=hand,far_hand=fhand,
                tilt=10,head_over_arm=True,leg_prefer=(-1,0),arm_prefer=(1,0.0),_back=back,_hands_over=True)

_LL={}
def _legs_low(inner, ang, Fb):
    key=(hash(inner),ang)
    if key not in _LL:
        import cairosvg, io, numpy as np
        from PIL import Image
        g=(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480" width="480" height="480">'
           '<defs><clipPath id="legs"><rect x="-400" y="250" width="1300" height="900"/></clipPath></defs>'
           f'<g transform="translate(240 200) rotate({ang:.3f}) translate({-Fb[0]} {-Fb[1]})"><g clip-path="url(#legs)">{inner}</g></g></svg>')
        a=np.array(Image.open(io.BytesIO(cairosvg.svg2png(bytestring=g.encode(),output_width=480,output_height=480))).convert('RGBA'))[:,:,3]
        rows=np.where((a>100).any(1))[0]
        _LL[key]=rows[-1]+1-200
    return _LL[key]
def _side_plank_front(dip, top_arm, bell=False, breath=0.0):
    """Front view, the way a side plank is usually shown: lying on his left side, propped on the forearm with the elbow
    under the shoulder (forearm pointing toward the camera), feet stacked on the floor at the right, body in one straight
    line rising to the shoulders at the left, head in line, face to the camera. dip 0..1 lowers the hips toward the
    floor: the legs pivot on the feet and the torso pivots so the shoulder stays over the elbow."""
    import front as FR
    from figure import SKIN, SKIN_D, SHIRT, BG
    up_d,fore_d=top_arm
    body=FR.front(dict(upper=0,fore=0),dict(upper=up_d,fore=fore_d),ground=False)
    # strip the svg wrapper and the bottom (viewer-left) arm; the bottom arm is drawn on its own below
    inner=body[body.index('<g transform="translate(240 436)'):body.rindex('</svg>')]
    inner=inner.replace(FR.arm(-1,240-56,132,0,0,0,None),'')
    inner=inner.replace('<rect width="480" height="480" fill="'+BG+'"/>','')
    def R(p,ang,c=(0,0)):
        r=math.radians(ang); dx,dy=p[0]-c[0],p[1]-c[1]
        return (dx*math.cos(r)-dy*math.sin(r), dx*math.sin(r)+dy*math.cos(r))
    Fb=(240,428)
    def legs_low(ang):                           # lowest painted point of the rotated legs, relative to the pivot
        return _legs_low(inner, round(ang,1), Fb)
    phiL=-62.3-10*dip
    Fs=(398, FL-legs_low(phiL))                  # feet contact: the lower shoe sits ON the floor line, never through it
    Hb=(240,262)                                 # bend point at the hips
    Sb=(184,132)                                 # bottom shoulder socket
    phi=-62.3
    d0=R((Hb[0]-Fb[0],Hb[1]-Fb[1]),phi); H0=(Fs[0]+d0[0],Fs[1]+d0[1])
    s0=R((Sb[0]-Fb[0],Sb[1]-Fb[1]),phi); S0=(Fs[0]+s0[0],Fs[1]+s0[1])
    E=(S0[0],FL-14)                              # elbow on the floor under the shoulder
    ua=E[1]-S0[1]
    phiL=phi-10*dip                              # legs pivot on the feet, hips go down
    dl=R((Hb[0]-Fb[0],Hb[1]-Fb[1]),phiL); H=(Fs[0]+dl[0],Fs[1]+dl[1]+breath)
    rT=math.dist(Hb,Sb)
    # shoulder: on the circle round the elbow (upper arm length) and at torso length from the hips
    dd=math.dist(H,E); aa=(rT*rT-ua*ua+dd*dd)/(2*dd); hh=math.sqrt(max(0,rT*rT-aa*aa))
    ux,uy=(E[0]-H[0])/dd,(E[1]-H[1])/dd
    S1=(H[0]+ux*aa+uy*hh, H[1]+uy*aa-ux*hh); S2=(H[0]+ux*aa-uy*hh, H[1]+uy*aa+ux*hh)
    S=S1 if S1[1]<S2[1] else S2
    vb=(Sb[0]-Hb[0],Sb[1]-Hb[1]); vs=(S[0]-H[0],S[1]-H[1])
    phiT=math.degrees(math.atan2(vs[1],vs[0])-math.atan2(vb[1],vb[0]))
    def grp(ang,piv_b,piv_s,clip):
        return (f'<g transform="translate({piv_s[0]:.2f} {piv_s[1]:.2f}) rotate({ang:.3f}) translate({-piv_b[0]} {-piv_b[1]})">'
                f'<g clip-path="url(#{clip})">{inner}</g></g>')
    o=[f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480" width="480" height="480"><rect width="480" height="480" fill="{BG}"/>',
       '<defs><clipPath id="legs"><rect x="-400" y="250" width="1300" height="900"/></clipPath>'
       '<clipPath id="upper"><rect x="-400" y="-600" width="1300" height="872"/></clipPath></defs>',
       f'<rect x="40" y="{FL}" width="400" height="5" rx="2" fill="#1B1B1D"/>']
    o.append(grp(phiL,Fb,Fs,'legs'))
    # bottom arm: upper arm from the shoulder down to the elbow on the floor; the forearm points at the camera
    lim=lambda a,b,w,c: f'<path d="M{a[0]:.1f} {a[1]:.1f} L{b[0]:.1f} {b[1]:.1f}" stroke="{c}" stroke-width="{w}" stroke-linecap="round"/>'
    o.append(lim(S,E,25,SKIN_D)); o.append(lim(S,E,21,SKIN))
    fe=(E[0]-10,E[1]+3)
    o.append(lim(E,fe,24,SKIN_D)); o.append(lim(E,fe,20,SKIN))
    o.append(f'<ellipse cx="{fe[0]-6:.1f}" cy="{fe[1]+1:.1f}" rx="12" ry="9" fill="{SKIN}" stroke="{SKIN_D}" stroke-width="2"/>')
    up=grp(phiT,Hb,H,'upper')
    if bell:
        # dumbbell held end-on in the top hand (a disc reads the same at any angle)
        a1=math.radians(up_d); ex,ey=296+78*math.sin(a1),132+78*math.cos(a1)
        a2=math.radians(fore_d); wx,wy=ex+70*math.sin(a2),ey+70*math.cos(a2)
        hx,hy=wx+12*math.sin(a2),wy+12*math.cos(a2)
        up=up.replace('</g></g>',_end_bell(hx,hy)+'</g></g>',1) if False else up[:-len('</g></g>')]+_end_bell(hx,hy)+'</g></g>'
    o.append(up)
    # sleeve over the top of the bottom upper arm
    sl=(S[0]+(E[0]-S[0])*0.42,S[1]+(E[1]-S[1])*0.42)
    o.append(lim(S,sl,32,SHIRT))
    o.append('</svg>')
    return ''.join(o)

def side_plank_hip_dip(x):
    """Front view: forearm side plank, elbow under the shoulder, body straight; the hips dip toward the floor and lift,
    three dips per loop. Top arm straight up holding a dumbbell, as the cue suggests."""
    d=sm(x*3)
    return _side_plank_front(d,(117.7,117.7),bell=True)

def side_plank(x):
    """Front view: forearm side plank held, elbow under the shoulder, hips lifted in one straight line, top hand on the
    hip. Only a small breathing movement."""
    b=1.2*math.sin(2*math.pi*x*2)
    return _side_plank_front(0,(12,-30),breath=b)

def weighted_sit_up(x):
    d=hold(x,0.30); a=math.radians(20)
    u=(math.cos(a),-math.sin(a)); up=(-math.sin(a),-math.cos(a))
    bx,by=250,360      # bench surface point at the seat
    hipc=add((bx,by), mul(up,34*S))
    hip=hipc
    phi=math.radians(12+118*d)
    lying=(-u[0],-u[1]); ang0=math.atan2(lying[1],lying[0])
    ang=ang0+phi
    axis=(math.cos(ang),math.sin(ang))
    sh=add(hip, mul(axis,TORSO))
    ank=add(add((bx,by), mul(u,THIGH*0.78+SHIN*0.55)), mul(up,28))
    chest=add(add(sh,mul(axis,-26*S)), mul((axis[1],-axis[0]),-34*S*0+0))
    nrm=(-axis[1],axis[0]) if False else (axis[1],-axis[0])
    hand=add(add(sh, mul(axis,-30)), mul(nrm,-1*0))
    hand=add(sh,(-10*0,0)); 
    front=(-nrm[0],-nrm[1])                  # he faces his knees
    hand=add(add(sh,mul(axis,-52*S)),mul(front,34*S))   # dumbbell held against the chest
    eprefer=(front[0]*0.35-axis[0],front[1]*0.35-axis[1])  # elbows point down toward the hips
    ps=[(bx-190*u[0],by-190*u[1]),(bx+170*u[0],by+170*u[1])]
    bench=f'<g><path d="M{f(ps[0][0])} {f(ps[0][1])} L{f(ps[1][0])} {f(ps[1][1])}" stroke="#2A2A2D" stroke-width="26" stroke-linecap="round"/><path d="M{f(ps[0][0])} {f(ps[0][1])} L{f(ps[1][0])} {f(ps[1][1])}" stroke="#3A3A3E" stroke-width="14" stroke-linecap="round"/>'
    for t in (-120,120):
        px=bx+t*u[0]; py=by+t*u[1]
        bench+=f'<rect x="{f(px-5)}" y="{f(py+10)}" width="10" height="{f(FL-py-8)}" fill="#1F1F22"/>'
    pad=add((bx,by), mul(u,THIGH*0.6+SHIN*0.4+60)); 
    bench+=f'<circle cx="{f(pad[0]+10)}" cy="{f(pad[1]-6)}" r="13" fill="#4A4A4E"/></g>'
    return dict(hip=hip,shoulder=sh,sign=-1,near_ankle=ank,near_foot=155,far_ankle=(ank[0]-8,ank[1]),far_foot=155,near_foot_flip=True,far_foot_flip=True,
                near_hand=hand,far_hand=(hand[0]+3,hand[1]-3),tilt=-(20*(1-d)),leg_prefer=(0,-1),arm_prefer=eprefer,
                near_hold=lambda h,e:dumbbell(h,70),_back=bench,_ground=(30,FL,420))

def ovh_triceps_ext(x):
    """Standing tall, side view, one dumbbell held in both hands. The upper arms stay vertical with the elbows pointing
    straight up, close beside the ears, and never move. Only the forearms move: they lower the dumbbell behind the head
    until the elbow is at about 90 degrees (dumbbell around ear / top-of-neck height, never down the back), then extend
    to straight arms overhead. Head upright and in front of the arms. Two reps in 6 s."""
    d=sm(x*2)                                   # 0 straight overhead, 1 lowest
    hip=(260,STAND_HIP); sh=sh_from(hip,0)
    sj=(sh[0], sh[1]+8*S)                       # arm joint (8*S below the shoulder point on the torso axis)
    elbow=(sj[0]+19, sj[1]-UARM+2)              # up beside and just behind the ear (about 10 deg back), fixed: the near arm is drawn in front of the head, face and ear stay clear
    a=math.radians(104*d)                       # forearm angle from vertical: 0 straight up, ~90 elbow bent to a right angle
    hand=(elbow[0]+math.sin(a)*FARM, elbow[1]-math.cos(a)*FARM)
    def hold(h,e): return dumbbell((h[0]+3,h[1]+16),90)
    return dict(hip=hip,shoulder=sh,near_ankle=(262,ANK),far_ankle=(254,ANK),near_hand=hand,far_hand=(hand[0]+3,hand[1]),
                near_elbow=elbow,far_elbow=(elbow[0]+3,elbow[1]),near_hold=hold,far_hold=lambda h,e:'',tilt=0,arm_w=0.86)   # slightly thinner arms; z-order: far arm, head, NEAR ARM IN FRONT

# ------------------------------------------------------------------ front views
def arm_circle(x):
    ph=2*math.pi*x*4
    L=dict(upper=82+12*math.sin(ph), fore=82+12*math.sin(ph)+4*math.cos(ph))
    R=dict(upper=82+12*math.sin(ph+math.pi*0.0), fore=82+12*math.sin(ph)+4*math.cos(ph))
    return FR.front(L,R,k=0.92)
def shoulder_roll(x):
    ph=2*math.pi*x*4
    s=max(0,math.sin(ph)); s2=max(0,math.sin(ph+math.pi*0.0))
    r=dict(upper=10+4*s,fore=14+4*s)
    return FR.front(r,r,shrug=(14*s,14*s))
def jumping_jack(x):
    u=(x*4)%1.0; o=sm(u*1.0) if True else 0
    o=0.5-0.5*math.cos(2*math.pi*u)
    up=o; air=max(0,math.sin(math.pi*o))
    arm=dict(upper=18+138*o, fore=22+144*o)
    return FR.front(arm,arm,spread=2+20*o,bob=10*math.sin(math.pi*o),k=0.82)
def render(pose):
    if isinstance(pose,str): return pose
    back=pose.pop('_back','') if '_back' in pose else ''
    ground=pose.pop('_ground',(40,FL,400))
    pose.pop('_hands_over',None); z=pose.pop('_z',None)
    if '_bell' in pose: pose['_ground']=ground; return _render_twist(pose)
    front=pose.pop('_front','')
    return compose(pose, ground, back, front)
MOVES = ['squat','dumbbell_squat','reverse_lunge','calf_raise','wall_sit','high_knees','march','thigh_stretch','jump_squat',
         'single_leg_calf_raise','bulgarian','rdl','glute_bridge','floor_fly','mountain_climber','long_lever_plank','hollow_rock',
         'russian_twist','hanging_leg_raise','side_plank_hip_dip','side_plank','weighted_sit_up','ovh_triceps_ext','arm_circle','shoulder_roll',
         'jumping_jack','overhead_press']

# ------------------------------------------------------------------ bent-over rear delt fly
def _end_bell(x, y):
    """Dumbbell seen end-on (neutral grip, bar pointing at the camera)."""
    return (f'<circle cx="{x:.1f}" cy="{y:.1f}" r="17" fill="{BELL}"/><circle cx="{x:.1f}" cy="{y:.1f}" r="17" fill="none" stroke="{BELL_L}" stroke-width="3"/>'
            f'<circle cx="{x:.1f}" cy="{y:.1f}" r="5" fill="#151416"/>')

def rear_delt_fly(x):
    """Front view, bent over toward the camera: hips back, knees bent, flat back, neck neutral.
    Both arms open out like wings to shoulder height, then come back together under the chest. Two reps in 6 s."""
    from figure import SKIN, SKIN_D, HAIR, SHIRT, SHIRT_D, SHORTS, STRIPE, SOCK
    d=sm(2*x)
    p=[f'<ellipse cx="240" cy="434" rx="96" ry="7" fill="#151515"/>']
    # legs: knees bent and pushed a little out, hips back
    for side in (-1,1):
        hip=(240+side*28,300); knee=(240+side*54,354); ank=(240+side*42,400)
        for col,w in ((SKIN_D,35),(SKIN,31)):
            p.append(f'<path d="M{hip[0]} {hip[1]} L{knee[0]} {knee[1]} L{ank[0]} {ank[1]}" stroke="{col}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>')
        p.append(f'<ellipse cx="{knee[0]}" cy="{knee[1]+2}" rx="10" ry="8" fill="{SKIN_D}" opacity="0.55"/>')
        p.append(f'<rect x="{ank[0]-14}" y="{ank[1]-6}" width="28" height="14" rx="3" fill="{SOCK}"/>')
        p.append(FR.shoe(ank[0], ank[1]+34, side))
    p.append(f'<path d="M192 282 L288 282 L302 334 L254 338 L240 316 L226 338 L178 334 Z" fill="{SHORTS}"/>')
    p.append(f'<path d="M288 286 L300 330" stroke="{STRIPE}" stroke-width="6"/><path d="M192 286 L180 330" stroke="{STRIPE}" stroke-width="6"/>')
    # upper back seen above the head, then the chest leaning toward the camera
    p.append(f'<path d="M186 222 Q192 190 240 184 Q288 190 294 222 Z" fill="{SHIRT_D}"/>')
    p.append(f'<path d="M182 226 Q186 208 214 204 Q240 200 266 204 Q294 208 298 226 Q298 262 286 292 L194 292 Q182 262 182 226 Z" fill="{SHIRT}"/>')
    p.append(f'<path d="M204 262 Q240 274 276 262" stroke="{SHIRT_D}" stroke-width="3" fill="none" opacity="0.7"/>')
    p.append(f'<rect x="196" y="285" width="88" height="8" rx="2" fill="#151417"/>')
    # arms: upper-arm angle from straight down, + = out to the side. Soft elbows throughout.
    up=-10+90*d; fo=up-10-12*d
    for side in (-1,1):
        sx=240+side*58; sy=218
        p.append(FR.arm(side,sx,sy,up,fo,0,None))
        a1=math.radians(up)*side; ex,ey=sx+78*math.sin(a1), sy+78*math.cos(a1)
        a2=math.radians(fo)*side; wx,wy=ex+70*math.sin(a2), ey+70*math.cos(a2)
        p.append(_end_bell(wx+12*math.sin(a2), wy+12*math.cos(a2)))
    # head in front of the shoulders, neck in line with the back: the ORIGINAL faceless front head, looking down at the floor
    import headon as _HO
    p.append(_HO.front_head(240,222,1.0,0.8))
    return svg(''.join(p))
MOVES.append('rear_delt_fly')

# ------------------------------------------------------------------ hammer curl (side view, neutral grip)
def hammer_curl(x):
    """Side view so the neutral grip shows: the dumbbell lies along the line of the thumb,
    upright when the forearm is level. Elbows pinned to the sides. Two reps in 6 s."""
    d=sm(2*x)
    hip=(258,STAND_HIP); sh=sh_from(hip,1)
    axis=unit(sub(sh,hip)); top=add(sh,mul(axis,-8*S))
    elbow=(top[0]-4*S, top[1]+UARM*0.99)
    fang=10+128*d                     # forearm: 10 = hanging, 138 = curled up
    def hand_at(e): return polar(e, fang, FARM)
    hand=hand_at(elbow)
    fe=(elbow[0]+3*S, elbow[1]); fh=hand_at(fe)
    bar=fang                          # handle square to the forearm (neutral grip), turning only with the forearm
    bell=lambda h,e: f'<g transform="translate({h[0]:.1f} {h[1]:.1f}) scale(1.35) translate({-h[0]:.1f} {-h[1]:.1f})">'+dumbbell(h, bar)+'</g>'
    return dict(hip=hip,shoulder=sh,near_ankle=(262,ANK),far_ankle=(254,ANK),near_hand=hand,far_hand=fh,
                near_elbow=elbow,far_elbow=fe,near_hold=bell,far_hold=bell,tilt=-2)
MOVES.append('hammer_curl')

# ------------------------------------------------------------------ diamond push-up (front view, from slightly above)
def _cap(a,b,w,col):
    return f'<path d="M{a[0]:.1f} {a[1]:.1f} L{b[0]:.1f} {b[1]:.1f}" stroke="{col}" stroke-width="{w}" stroke-linecap="round"/>'

def _diamond_hands(cy):
    """Two hands flat on the mat, thumbs and index fingers touching: the gap between them is a diamond."""
    from figure import SKIN, SKIN_D
    out=[]
    top=(240,cy-8); left=(226,cy+12); bot=(240,cy+32)
    for side in (-1,1):
        X=lambda x: 240+side*(x-240)
        pts=[(X(194),cy-30),(X(224),cy-30),(X(238),cy-9),(X(227),cy+12),(X(239),cy+33),(X(231),cy+42),(X(214),cy+46),(X(198),cy+40),(X(188),cy+12)]
        out.append('<path d="M'+' L'.join(f'{x:.1f} {y:.1f}' for x,y in pts)+f' Z" fill="{SKIN}" stroke="{SKIN_D}" stroke-width="2.2" stroke-linejoin="round"/>')
        # finger lines on the outer fingers
        for k,(a,b) in enumerate((((X(214),cy+20),(X(212),cy+44)),((X(203),cy+18),(X(199),cy+38)))):
            out.append(f'<path d="M{a[0]:.1f} {a[1]:.1f} L{b[0]:.1f} {b[1]:.1f}" stroke="{SKIN_D}" stroke-width="2" stroke-linecap="round"/>')
    # the diamond gap shows the mat
    out.append(f'<path d="M{top[0]} {top[1]} L{left[0]} {left[1]} L{bot[0]} {bot[1]} L{480-left[0]} {left[1]} Z" fill="#26262B" stroke="{SKIN_D}" stroke-width="1.5"/>')
    return ''.join(out)

def diamond_push_up(x):
    """Front view, his head toward the camera. Hands together under the chest in a diamond.
    Elbows tuck back along the ribs as he lowers his chest to his hands. Two reps in 6 s."""
    from figure import SKIN, SKIN_D, HAIR, SHIRT, SHIRT_D, SHORTS, STRIPE, SOCK, SHOE, SOLE
    d=sm(2*x)
    p=[]
    # mat, seen from the front and a little above
    p.append('<path d="M120 120 L360 120 L452 456 L28 456 Z" fill="#17171A"/>')
    hy=414                                  # hands
    sy=282+44*d                             # shoulders drop toward the hands
    hip_y=sy-104+6*d; feet_y=150
    # legs going away from the camera, then shorts and the back of the shirt
    for side in (-1,1):
        h=(240+side*22,hip_y); f=(240+side*30,feet_y)
        p.append(_cap(h,f,32,SKIN_D)); p.append(_cap(h,f,28,SKIN))
        p.append(f'<ellipse cx="{f[0]:.1f}" cy="{f[1]-6:.1f}" rx="13" ry="10" fill="{SHOE}"/><ellipse cx="{f[0]:.1f}" cy="{f[1]-11:.1f}" rx="10" ry="4" fill="{SOLE}"/>')
    p.append(f'<path d="M206 {hip_y-14:.1f} L274 {hip_y-14:.1f} L280 {hip_y+22:.1f} L200 {hip_y+22:.1f} Z" fill="{SHORTS}"/>')
    p.append(f'<path d="M206 {hip_y-10:.1f} L202 {hip_y+20:.1f} M274 {hip_y-10:.1f} L278 {hip_y+20:.1f}" stroke="{STRIPE}" stroke-width="5"/>')
    p.append(f'<path d="M200 {hip_y+16:.1f} L280 {hip_y+16:.1f} L304 {sy+4:.1f} Q240 {sy+16:.1f} 176 {sy+4:.1f} Z" fill="{SHIRT_D}"/>')
    p.append(f'<path d="M176 {sy-6:.1f} Q186 {sy-30:.1f} 240 {sy-34:.1f} Q294 {sy-30:.1f} 304 {sy-6:.1f} Q300 {sy+20:.1f} 240 {sy+26:.1f} Q180 {sy+20:.1f} 176 {sy-6:.1f} Z" fill="{SHIRT}"/>')
    p.append(f'<g transform="translate(240 {hy}) scale(0.8) translate(-240 {-hy})">'+_diamond_hands(hy)+'</g>')
    # arms: shoulder -> elbow -> wrist. Elbows go back (up the picture) and stay close to the ribs.
    for side in (-1,1):
        sh=(240+side*60, sy-2)
        wr=(240+side*25, hy-20)
        mid=((sh[0]+wr[0])/2+side*8, (sh[1]+wr[1])/2)
        tuck=(240+side*72, sh[1]-26)
        el=(mid[0]+(tuck[0]-mid[0])*d, mid[1]+(tuck[1]-mid[1])*d)
        for col,wu,wf in ((SKIN_D,25,22),(SKIN,21,18)):
            p.append(_cap(sh,el,wu,col)); p.append(_cap(el,wr,wf,col))
        # short sleeve over the top of the upper arm
        e=(sh[0]+(el[0]-sh[0])*0.45, sh[1]+(el[1]-sh[1])*0.45)
        p.append(_cap(sh,e,30,SHIRT))
    # head in front, between the shoulders, looking at the floor ahead: crown and brow show
    hc=(240, sy+4)
    p.append(f'<ellipse cx="{hc[0]-26}" cy="{hc[1]+4:.1f}" rx="5" ry="8" fill="{SKIN_D}"/><ellipse cx="{hc[0]+26}" cy="{hc[1]+4:.1f}" rx="5" ry="8" fill="{SKIN_D}"/>')
    p.append(f'<ellipse cx="{hc[0]}" cy="{hc[1]:.1f}" rx="27" ry="28" fill="{SKIN}"/>')
    p.append(f'<path d="M213 {hc[1]+4:.1f} C209 {hc[1]-22:.1f} 222 {hc[1]-28:.1f} 240 {hc[1]-28:.1f} C258 {hc[1]-28:.1f} 271 {hc[1]-22:.1f} 267 {hc[1]+4:.1f} C262 {hc[1]-2:.1f} 252 {hc[1]-4:.1f} 240 {hc[1]-4:.1f} C228 {hc[1]-4:.1f} 218 {hc[1]-2:.1f} 213 {hc[1]+4:.1f} Z" fill="{HAIR}"/>')
    p.append(f'<path d="M226 {hc[1]+8:.1f} L237 {hc[1]+9:.1f} M243 {hc[1]+9:.1f} L254 {hc[1]+8:.1f}" stroke="{HAIR}" stroke-width="3" stroke-linecap="round"/>')
    p.append(f'<ellipse cx="232" cy="{hc[1]+15:.1f}" rx="3" ry="2" fill="#2A1A10"/><ellipse cx="248" cy="{hc[1]+15:.1f}" rx="3" ry="2" fill="#2A1A10"/>')
    return svg(''.join(p))
MOVES.append('diamond_push_up')


# ------------------------------------------------------------------ Advanced HIIT: spin bike, rower, burpee
STEEL='#46464B'; STEEL_L='#6C6C72'; STEEL_D='#2E2E32'; RUBBER='#1C1C1F'
def _line(a,b,w,col,cap='round'):
    return f'<path d="M{a[0]:.1f} {a[1]:.1f} L{b[0]:.1f} {b[1]:.1f}" stroke="{col}" stroke-width="{w}" stroke-linecap="{cap}"/>'
def _disc(c,r,col,stroke=None,sw=0):
    st=f' stroke="{stroke}" stroke-width="{sw}"' if stroke else ''
    return f'<circle cx="{c[0]:.1f}" cy="{c[1]:.1f}" r="{r:.1f}" fill="{col}"{st}/>'
def _ease(t):
    t=max(0.0,min(1.0,t)); return 0.5-0.5*math.cos(math.pi*t)

def spin_bike(x, turns=8, lean=42):
    """Seated on an exercise (spin) bike, side view, steady hard pedalling. 8 turns of the cranks in 6 s (80 rpm).
    The easy version turns 5 times in 6 s (50 rpm) and sits a little more upright."""
    rev=-2*math.pi*turns*x                 # facing left: cranks (and flywheel) turn anticlockwise on screen, front pedal going down
    C=(262,394); R=34                      # crank centre, crank length
    fly=(172,390)                          # flywheel under the front guard
    hip=(298,248+1.5*math.sin(2*rev)); sh=sh_from(hip,lean)
    def pedal(a): return (C[0]+R*math.cos(a), C[1]+R*math.sin(a))
    pn=pedal(rev); pf=pedal(rev+math.pi)
    def ankle(p,a):
        # foot stays roughly level, toe dipping a little as the pedal comes over the top
        return (p[0]+27, p[1]-16), 6*math.sin(a)
    na,nf=ankle(pn,rev); fa,ff=ankle(pf,rev+math.pi)
    bar=(158,254)                          # handlebar grip
    back=[]
    # floor feet, frame, flywheel, seat post, handlebar post
    back.append(f'<rect x="150" y="426" width="46" height="14" rx="5" fill="{STEEL_D}"/><rect x="298" y="426" width="46" height="14" rx="5" fill="{STEEL_D}"/>')
    back.append(_line((172,432),(322,432),12,STEEL_D))
    back.append(_line((314,430),(308,300),10,STEEL))              # seat post
    back.append(_line((178,432),(186,300),12,STEEL))              # front post
    back.append(_line((192,300),(158,256),11,STEEL))              # handlebar stem
    back.append(_line((190,424),(C[0],C[1]),12,STEEL_D))          # down tube to the cranks
    back.append(_line((C[0],C[1]),(310,322),12,STEEL_D))          # tube to the seat
    back.append(_disc(fly,46,'#26262A',STEEL_L,4))
    back.append(_disc(fly,33,'#303034'))
    for k in range(6):
        a=rev*0.7+k*math.pi/3
        back.append(_line(fly,(fly[0]+31*math.cos(a),fly[1]+31*math.sin(a)),5,'#4A4A50'))
    back.append(_disc(fly,9,STEEL_L))
    back.append(_line(C,pf,9,STEEL_D))                             # far crank arm
    back.append(f'<rect x="{pf[0]-17:.1f}" y="{pf[1]-3:.1f}" width="34" height="9" rx="4" fill="{STEEL_D}"/>')
    # saddle and bars: drawn behind the rider, then the grips in front
    back.append(f'<path d="M272 {hip[1]+26:.1f} Q302 {hip[1]+16:.1f} 334 {hip[1]+32:.1f} Q328 {hip[1]+42:.1f} 298 {hip[1]+40:.1f} Q274 {hip[1]+40:.1f} 272 {hip[1]+26:.1f} Z" fill="{RUBBER}" stroke="{STEEL}" stroke-width="2"/>')
    front=[]
    front.append(_disc(C,15,STEEL,STEEL_L,3))                      # chainring
    front.append(_line(C,pn,10,STEEL))                              # near crank arm
    front.append(f'<rect x="{pn[0]-17:.1f}" y="{pn[1]+1:.1f}" width="34" height="10" rx="4" fill="{STEEL}" stroke="{STEEL_L}" stroke-width="1.5"/>')
    front.append(_line((bar[0]-12,bar[1]),(bar[0]+12,bar[1]),9,RUBBER))
    return dict(hip=hip,shoulder=sh,near_ankle=na,near_foot=nf,far_ankle=fa,far_foot=ff,
                near_hand=(bar[0]+2,bar[1]-1),far_hand=(bar[0]+6,bar[1]-3),tilt=-24,leg_prefer=(-1,-0.1),arm_prefer=(0.6,1),
                _back=''.join(back),_front=''.join(front),_ground=(120,440,260))

def rower(x, strokes=3):
    """Indoor rower, side view, three strokes in 6 s (30 a minute); the easy version two (20 a minute).
    Straight, neutral back all the way: he hinges at the hips, never rounds.
    Catch: shins vertical, body leaning forward to about 1 o'clock, arms straight.
    Drive: legs first, then the hips swing the body back, then the arms pull.
    Finish: legs flat, body only 10-15 degrees past upright, shoulders just behind the hips, handle to the lower ribs, elbows past the body,
    head in line and eyes forward. Recovery in reverse: arms, then body, then knees."""
    u=(x*strokes)%1.0
    DR=0.36 if strokes==3 else 0.30
    def ramp(t,a,b): return _ease((t-a)/(b-a))
    if u<DR:
        s=u/DR; L=ramp(s,0.0,0.55); B=ramp(s,0.4,0.8); A=ramp(s,0.68,1.0)
    else:
        r=(u-DR)/(1-DR); A=1-ramp(r,0.0,0.28); B=1-ramp(r,0.2,0.5); L=1-ramp(r,0.45,1.0)
    ank=(204,378)
    hip=(260+114*L, 362)
    lean=30-42*B                                   # +30 forward at the catch, only -12 back at the finish (nearly upright)
    sh=sh_from(hip,lean)
    catch=(-123,22)                                # arms long, reaching just above the knees
    # handle to the lower ribs: a point on the front of the torso a little over half way up
    ax=unit(sub(sh,hip)); front=(ax[1],-ax[0]) if ax[1]<0 else (-ax[1],ax[0])
    ribs=add(add(hip,mul(ax,0.56*TORSO)),mul((-abs(front[0]),front[1]),30*S))
    fin=sub(ribs,sh)
    vec=(catch[0]+(fin[0]-catch[0])*A, catch[1]+(fin[1]-catch[1])*A)
    hand=(sh[0]+vec[0], sh[1]+vec[1])
    seat_x=hip[0]
    fly=(100,388)
    back=[]
    # rail, legs of the machine, flywheel cage, foot plate
    back.append(_line((126,404),(468,424),13,STEEL_D))
    back.append(f'<rect x="120" y="424" width="26" height="16" rx="5" fill="{STEEL_D}"/><rect x="436" y="428" width="40" height="12" rx="5" fill="{STEEL_D}"/>')
    back.append(_line((140,404),(132,430),10,STEEL))
    back.append(_disc(fly,50,'#26262A',STEEL_L,4)); back.append(_disc(fly,34,'#303034'))
    for k in range(8):
        a=-rev_fly(x,strokes)+k*math.pi/4
        back.append(_line(fly,(fly[0]+32*math.cos(a),fly[1]+32*math.sin(a)),4,'#4A4A50'))
    back.append(_disc(fly,8,STEEL_L))
    back.append(f'<g transform="rotate(-32 {ank[0]+2} {ank[1]+8})"><rect x="{ank[0]-34}" y="{ank[1]+10}" width="82" height="9" rx="4" fill="{STEEL}"/></g>')
    back.append(_line((ank[0]+6,ank[1]+22),(ank[0]+12,408),9,STEEL))
    back.append(f'<rect x="{seat_x-28:.1f}" y="{hip[1]+30:.1f}" width="56" height="12" rx="6" fill="{RUBBER}" stroke="{STEEL}" stroke-width="2"/>')
    back.append(f'<rect x="{seat_x-16:.1f}" y="{hip[1]+42:.1f}" width="32" height="10" rx="3" fill="{STEEL_D}"/>')
    back.append(_line((fly[0]+10,fly[1]-40),(hand[0]-10,hand[1]),4,'#8A8A90'))
    front=[]
    front.append(_line((hand[0]-12,hand[1]),(hand[0]+12,hand[1]),9,RUBBER))
    # head in line with the back, turned just enough that the eyes look forward: chin up a little at the catch, level at the finish
    tilt=0.6*lean
    return dict(hip=hip,shoulder=sh,near_ankle=ank,near_foot=-40,far_ankle=(ank[0]-2,ank[1]-1),far_foot=-40,
                near_hand=hand,far_hand=(hand[0]+3,hand[1]-2),tilt=tilt,leg_prefer=(-0.5,-1),arm_prefer=(1,0.35),
                _back=''.join(back),_front=''.join(front),_ground=(70,440,420))
def rev_fly(x, strokes=3):
    u=(x*strokes)%1.0
    return 2*math.pi*(strokes*math.sin(math.pi*u)**2)*0.5

def _mixp(a,b,t):
    out={}
    for k in set(a)|set(b):
        va,vb=a.get(k,b.get(k)),b.get(k,a.get(k))
        if isinstance(va,bool) or va is None: out[k]=va if t<0.5 else vb
        elif isinstance(va,tuple): out[k]=tuple(va[i]+(vb[i]-va[i])*t for i in range(len(va)))
        elif isinstance(va,(int,float)): out[k]=va+(vb-va)*t
        else: out[k]=va
    return out
def _bk_stand():
    return dict(hip=(268,STAND_HIP),shoulder=sh_from((268,STAND_HIP),6),near_ankle=(272,ANK),far_ankle=(264,ANK),near_foot=0,far_foot=0,
                near_hand=(sh_from((268,STAND_HIP),6)[0]-10,sh_from((268,STAND_HIP),6)[1]+UARM+FARM-8),far_hand=(sh_from((268,STAND_HIP),6)[0]-4,sh_from((268,STAND_HIP),6)[1]+UARM+FARM-14),
                tilt=0,leg_prefer=(-1,0),arm_prefer=(0.4,1))
def _bk_crouch():
    hip=(318,356); sh=sh_from(hip,72); hand=(198,428)
    return dict(hip=hip,shoulder=sh,near_ankle=(274,ANK),far_ankle=(266,ANK),near_foot=0,far_foot=0,near_hand=hand,far_hand=(hand[0]+8,hand[1]),
                tilt=-10,leg_prefer=(-1,0),arm_prefer=(0.6,0.9))
def _bk_plank(drop=0.0):
    hand=(190,428)
    ball=(452,FL-4); ank=foot_ankle(ball,64)
    # rigid straight body pivoting on the toes: legs stay straight in the chest drop (no knee through the floor)
    R=dist((196,300),ank); sy=300+66*drop
    sh=(ank[0]-math.sqrt(R*R-(ank[1]-sy)**2), sy)
    hip=add(sh, mul(unit(sub(ank,sh)),TORSO))
    hip=(hip[0],hip[1]-2)
    return dict(hip=hip,shoulder=sh,near_ankle=ank,far_ankle=(ank[0]+8,ank[1]),near_foot=64,far_foot=64,near_foot_bend=True,far_foot_bend=True,near_hand=hand,far_hand=(hand[0]+8,hand[1]),
                tilt=34-8*drop,leg_prefer=(-0.6,0.8),arm_prefer=(1,0.1))
def _bk_air(h):
    ax=272; hip=(268,STAND_HIP-h); sh=sh_from(hip,2); L=UARM+FARM
    air=(sh[0]-5,sh[1]-L*1.0)
    return dict(hip=hip,shoulder=sh,near_ankle=(ax,ANK-h),far_ankle=(ax-8,ANK-h),near_foot=35,far_foot=35,near_hand=air,far_hand=(air[0]+6,air[1]+2),
                tilt=-4,leg_prefer=(-1,0),arm_prefer=(0.3,1))

def burpee(x):
    """Burpee with a chest drop, side view. Three in 6 s: down, feet back, chest down, up, feet in, jump with hands overhead."""
    u=(x*3)%1.0
    S0,CR,PL,DN,AIR=_bk_stand(),_bk_crouch(),_bk_plank(0),_bk_plank(1),None
    def seg(a,b,t0,t1,u=u): return _mixp(a,b,_ease((u-t0)/(t1-t0)))
    if u<0.14: p=seg(S0,CR,0.0,0.14)
    elif u<0.26:
        p=seg(CR,PL,0.14,0.26)
        w=(u-0.14)/0.12; hop=-40*math.sin(math.pi*w)       # feet kick back with a small hop
        p['hip']=(p['hip'][0],p['hip'][1]-26*math.sin(math.pi*w))   # hips stay up while the feet travel
        p['near_ankle']=(p['near_ankle'][0],p['near_ankle'][1]+hop); p['far_ankle']=(p['far_ankle'][0],p['far_ankle'][1]+hop*0.9)
    elif u<0.35: p=seg(PL,DN,0.26,0.35)
    elif u<0.44: p=seg(DN,PL,0.35,0.44)
    elif u<0.56:
        p=seg(PL,CR,0.44,0.56)
        w=(u-0.44)/0.12; hop=-40*math.sin(math.pi*w)
        p['hip']=(p['hip'][0],p['hip'][1]-26*math.sin(math.pi*w))   # hips stay up while the feet travel
        p['near_ankle']=(p['near_ankle'][0],p['near_ankle'][1]+hop); p['far_ankle']=(p['far_ankle'][0],p['far_ankle'][1]+hop*0.9)
    elif u<0.66:
        p=seg(CR,_bk_air(0),0.56,0.66)
        sw=-46*math.sin(math.pi*_ease((u-0.56)/0.10))          # arms swing up in front
        for k in ('near_hand','far_hand'): p[k]=(p[k][0]+sw,p[k][1])
    elif u<0.82:
        w=(u-0.66)/0.16; h=62*math.sin(math.pi*w)
        p=_bk_air(h); 
    else:
        t=_ease((u-0.82)/0.14)
        p=_mixp(_bk_air(0),S0,t)
        sw=-52*math.sin(math.pi*min(1.0,(u-0.82)/0.14))         # arms sweep down in front
        for k in ('near_hand','far_hand'): p[k]=(p[k][0]+sw,p[k][1])
    return p
def spin_bike_easy(x): return spin_bike(x,5,34)
def rower_easy(x): return rower(x,2)
for _m in ('spin_bike','spin_bike_easy','rower','rower_easy','burpee'): MOVES.append(_m)

# ------------------------------------------------------------------ Intermediate HIIT: skater jumps, jumping lunges
def _front_body(shift=0.0, bob=0.0, legs=None, left=None, right=None, k=0.82, shadow_x=0.0, lift=0.0):
    """Front-on rest figure with a knee in each leg. legs: {side: (knee, ankle)} in figure coordinates.
    shift moves the whole man sideways (a skater's bound); bob moves him up (positive) or down."""
    from figure import SKIN, SKIN_D, HAIR, SHIRT, SHIRT_D, SHORTS, STRIPE, SOCK, BG
    by=-bob
    p=[f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480" width="480" height="480"><rect width="480" height="480" fill="{BG}"/><g transform="translate(240 436) scale({k}) translate(-240 -436)">']
    p.append(f'<ellipse cx="{240+shadow_x:.1f}" cy="430" rx="70" ry="7" fill="#151515" opacity="{max(0.25,1-lift/60):.2f}"/>')
    p.append(f'<g transform="translate({shift:.1f} 0)">')
    hipy=290+by
    for side in (-1,1):
        hx=240+side*23
        knee,ank=legs[side]
        for col,wu in ((SKIN_D,35),(SKIN,31)):
            p.append(f'<path d="M{hx} {hipy:.1f} L{knee[0]:.1f} {knee[1]:.1f} L{ank[0]:.1f} {ank[1]:.1f}" stroke="{col}" stroke-width="{wu}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>')
        p.append(f'<rect x="{ank[0]-14:.1f}" y="{ank[1]-6:.1f}" width="28" height="14" rx="3" fill="{SOCK}"/>')
        p.append(FR.shoe(ank[0], ank[1]+34, side))
    p.append(f'<g transform="translate(0 {by:.2f})">')
    p.append(f'<rect x="228" y="96" width="24" height="34" rx="6" fill="{SKIN_D}"/>')
    p.append(f'<path d="M228 116 Q240 120 252 116 Q280 118 292 124 Q302 130 300 146 Q290 190 280 236 L200 236 Q190 190 180 146 Q178 130 188 124 Q200 118 228 116 Z" fill="{SHIRT}"/>')
    p.append(f'<path d="M224 118 Q240 132 256 118" stroke="{SHIRT_D}" stroke-width="5" fill="none" stroke-linecap="round"/>')
    p.append(f'<path d="M199 230 L281 230 L289 300 L246 302 L240 272 L234 302 L191 300 Z" fill="{SHORTS}"/>')
    p.append(f'<path d="M199 233 L192 298" stroke="{STRIPE}" stroke-width="6"/><path d="M281 233 L288 298" stroke="{STRIPE}" stroke-width="6"/>')
    p.append(f'<rect x="199" y="228" width="82" height="7" rx="2" fill="#151417"/>')
    p.append(f'<ellipse cx="213" cy="80" rx="6" ry="9" fill="{SKIN_D}"/><ellipse cx="267" cy="80" rx="6" ry="9" fill="{SKIN_D}"/>')
    p.append(f'<ellipse cx="240" cy="74" rx="27" ry="33" fill="{SKIN}"/>')
    p.append(f'<path d="M214 70 C211 52 219 42 232 39 C238 36 252 36 257 40 C267 44 270 54 266 70 L263 59 L259 62 L256 55 L251 61 L246 55 L241 61 L236 55 L231 61 L226 55 L221 61 L217 58 L214 70 Z" fill="{HAIR}"/>')
    for side,a in ((-1,left),(1,right)):
        p.append(FR.arm(side,240+side*56,132,a['upper'],a['fore']))
    p.append('</g></g></g></svg>')
    return ''.join(p)

def skater_jump(x):
    """Front view. Bounds side to side, landing softly on one leg with the other swept behind it,
    arms swinging across. Six bounds in 6 s."""
    u=(x*3)%1.0
    half=0 if u<0.5 else 1
    h=(u*2)%1.0
    sgn=1 if half==0 else -1                 # +1: travelling from viewer-right to viewer-left
    A=78
    if h<0.30:                                # landed, absorbing: deep on the landing leg
        t=h/0.30; X=A*sgn; air=0; dip=26*math.sin(math.pi*min(1,t*1.2+0.2))
    elif h<0.75:                              # bound across
        t=(h-0.30)/0.45; e=_ease(t); X=A*sgn*(1-2*e); air=46*math.sin(math.pi*t); dip=0
    else:                                     # touch down on the other leg
        t=(h-0.75)/0.25; X=-A*sgn; air=0; dip=26*math.sin(math.pi*t*0.5)
    land=sgn if h<0.75 else -sgn             # the side (viewer) of the leg he is standing on
    hipy=290-air+dip
    legs={}
    for side in (-1,1):
        hx=240+side*23
        if air>0 and h>=0.30 and h<0.75:
            # in the air: legs together, knees a little bent
            ank=(hx+side*2, hipy+92); knee=(hx+side*6, hipy+48)
        elif side==land:
            ank=(hx+side*6, 388); knee=(hx+side*16, (hipy+388)/2)
        else:
            # swept behind and across the standing leg, foot off the floor
            ank=(240+land*30, 360); knee=(hx+land*4, (hipy+360)/2-6)
        legs[side]=(knee,ank)
    # arms swing as a pair with the bound: toward the landing side, the far arm reaching across the body
    sv=max(-1.0,min(1.0,X/A))                 # +1 landed viewer-right, -1 landed viewer-left
    out=dict(upper=62, fore=52); across=dict(upper=-22, fore=-64); hang=dict(upper=14, fore=18)
    def mixa(a,b,t): return dict(upper=a['upper']+(b['upper']-a['upper'])*t, fore=a['fore']+(b['fore']-a['fore'])*t)
    right=mixa(hang,out,sv) if sv>=0 else mixa(hang,across,-sv)
    left=mixa(hang,across,sv) if sv>=0 else mixa(hang,out,-sv)
    return _front_body(shift=X, bob=air-dip, legs=legs, left=left, right=right, shadow_x=X*0.82, lift=air)

def _lunge(front_near=True):
    fx=250
    hip=(fx+42, STAND_HIP+88); sh=sh_from(hip,6)
    back_ball=(fx+176, FL-4); back=foot_ankle(back_ball,68)
    frontank=(fx,ANK)
    near,far=(frontank,back) if front_near else (back,frontank)
    nf,ff=(0,68) if front_near else (68,0)
    # opposite arm forward
    fwd=(sh[0]-46, sh[1]+92); bk=(sh[0]+40, sh[1]+96)
    nh,fh=(bk,fwd) if front_near else (fwd,bk)
    return dict(hip=hip,shoulder=sh,near_ankle=near,far_ankle=far,near_foot=nf,far_foot=ff,near_foot_bend=not front_near,far_foot_bend=front_near,near_hand=nh,far_hand=fh,
                tilt=0,leg_prefer=(-1,0.15),arm_prefer=(0.5,1))
def _lunge_air(h):
    fx=250; hip=(fx+42, STAND_HIP-6-h); sh=sh_from(hip,4)
    a=(hip[0]-10, hip[1]+LEG*0.9); b=(hip[0]+20, hip[1]+LEG*0.86)
    hand=(sh[0]-10, sh[1]+UARM+FARM-10)
    return dict(hip=hip,shoulder=sh,near_ankle=a,far_ankle=b,near_foot=20,far_foot=30,near_hand=hand,far_hand=(hand[0]+8,hand[1]),
                tilt=0,leg_prefer=(-1,0.15),arm_prefer=(0.5,1))
def jumping_lunge(x):
    """Side view. Low lunge, jump, switch legs in the air, land softly in the other lunge. Four switches in 6 s."""
    u=(x*2)%1.0
    A=_lunge(True); B=_lunge(False)
    def seg(a,b,t0,t1): return _mixp(a,b,_ease((u-t0)/(t1-t0)))
    if u<0.12: p=dict(A)
    elif u<0.24: p=seg(A,_lunge_air(30),0.12,0.24)
    elif u<0.36: p=seg(_lunge_air(30),B,0.24,0.36)
    elif u<0.62: p=dict(B) if u<0.50 else seg(B,_lunge_air(30),0.50,0.62)
    elif u<0.74: p=seg(_lunge_air(30),A,0.62,0.74)
    else: p=dict(A)
    return p
for _m in ('skater_jump','jumping_lunge'): MOVES.append(_m)

# ------------------------------------------------------------------ floor fly, seen from the head end, a little raised
FF_YAW=math.radians(145); LEG_ORDER=(-1,1); FF_ELEV=math.radians(24)
def _ff_proj(p, e=None, D=900.0, K=1.0, X0=250, Y0=300):
    e=FF_ELEV if e is None else e
    x0,y0,z=p
    x=x0*math.cos(FF_YAW)-y0*math.sin(FF_YAW); y=x0*math.sin(FF_YAW)+y0*math.cos(FF_YAW)
    depth=y*math.cos(e)-z*math.sin(e); up=y*math.sin(e)+z*math.cos(e)
    s=D/(D+depth)
    return (X0+x*s*K, Y0-up*s*K), s
def floor_fly(x):
    """Lying on his back on a mat, knees bent, feet flat, seen from the head end, a little raised and to one side, so the arc reads.
    Dumbbells together over the chest, arms long with a soft elbow; the arms open wide in an arc until the upper
    arms touch the floor, then squeeze back together over the chest. Two slow reps in 6 s."""
    from figure import SKIN, SKIN_D, HAIR, SHIRT, SHIRT_D, SHORTS, STRIPE, SOCK, SHOE, SOLE, BG, BELL, BELL_L
    d=hold((x*2)%1.0, 0.40)                                  # 0 closed over the chest, 1 open
    P=lambda p: _ff_proj(p)[0]
    def pts(*ps): return ' '.join(f'{P(p)[0]:.1f},{P(p)[1]:.1f}' for p in ps)
    def limb(a,b,w,col): 
        (ax,ay),sa=_ff_proj(a); (bx,by),sb=_ff_proj(b)
        return f'<path d="M{ax:.1f} {ay:.1f} L{bx:.1f} {by:.1f}" stroke="{col}" stroke-width="{w*(sa+sb)/2:.1f}" stroke-linecap="round"/>'
    o=[f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480" width="480" height="480"><rect width="480" height="480" fill="{BG}"/>']
    FLOOR3D.clear()
    # mat on the floor
    o.append(f'<polygon points="{pts((-120,-190,0),(120,-190,0),(120,330,0),(-120,330,0))}" fill="#16161A" stroke="#202026" stroke-width="4" stroke-linejoin="round"/>')
    # legs (furthest away): knees bent up, feet flat on the mat
    for sd in (LEG_ORDER):
        hip=(sd*24,40,18); knee=(sd*30,-34,104); ank=(sd*32,-104,22)
        o.append(limb(hip,knee,36,SKIN_D)); o.append(limb(hip,knee,32,SKIN))
        o.append(limb(knee,ank,32,SKIN_D)); o.append(limb(knee,ank,28,SKIN))
        o.append(limb(hip,(hip[0]+(knee[0]-hip[0])*0.3,hip[1]+(knee[1]-hip[1])*0.3,hip[2]+(knee[2]-hip[2])*0.3+4),38,SHORTS))   # shorts leg
        o.append(limb((sd*32,-102,20),(sd*32,-108,15),22,SOCK)); _f3('sock',15,11); _f3('sole',4,3)
        # shoe flat on the mat, toe toward the camera
        (tx,ty),ts=_ff_proj((sd*32,-136,4)); (bx,by),_=_ff_proj((sd*32,-110,4))
        o.append(f'<path d="M{tx-16*ts:.1f} {ty+6*ts:.1f} Q{tx-17*ts:.1f} {by-4:.1f} {bx:.1f} {by-8:.1f} Q{tx+17*ts:.1f} {by-4:.1f} {tx+16*ts:.1f} {ty+6*ts:.1f} Z" fill="{SHOE}"/>')
        o.append(f'<path d="M{tx-17*ts:.1f} {ty+4*ts:.1f} Q{tx:.1f} {ty+12*ts:.1f} {tx+17*ts:.1f} {ty+4*ts:.1f}" stroke="{SOLE}" stroke-width="{6*ts:.1f}" fill="none" stroke-linecap="round"/>')
    o.append(limb((0,240,18),(0,214,18),26,SKIN_D))
    # torso: shirt from the shoulders to the waist
    o.append(f'<polygon points="{pts((-50,214,20),(50,214,20),(54,196,22),(40,70,18),(-40,70,18),(-54,196,22))}" fill="{SHIRT}" stroke="{SHIRT}" stroke-width="10" stroke-linejoin="round"/>')
    o.append(f'<path d="M{P((-14,214,22))[0]:.1f} {P((-14,214,22))[1]:.1f} Q{P((0,200,22))[0]:.1f} {P((0,200,22))[1]:.1f} {P((14,214,22))[0]:.1f} {P((14,214,22))[1]:.1f}" stroke="{SHIRT_D}" stroke-width="4" fill="none"/>')
    # shorts
    o.append(f'<polygon points="{pts((-42,76,18),(42,76,18),(46,30,20),(4,22,24),(-4,22,24),(-46,30,20))}" fill="{SHORTS}" stroke="{SHORTS}" stroke-width="8" stroke-linejoin="round"/>')
    # head (nearest the camera), canonical head lying face up: nose to the ceiling, crown toward the camera end
    from figure import head_art
    C=(0,262,22)
    (hx,hy),hs=_ff_proj(C); (cx,cy),_=_ff_proj((0,272,22)); (zx,zy),_=_ff_proj((0,262,32))
    U=_n((cx-hx,cy-hy,0)); V=_n((zx-hx,zy-hy,0))
    o.append(f'<g transform="matrix({V[0]:.4f} {V[1]:.4f} {-U[0]:.4f} {-U[1]:.4f} {hx:.1f} {hy:.1f})">'+head_art(hs*0.95)+'</g>')
    # arms: the arc. theta 0 is straight up from the shoulder; open is out to the side, upper arm on the floor.
    th=math.radians(-11+(97)*d)
    L1,L2=80,74; soft=math.radians(14)
    for sd in (-1,1):
        sh=(sd*50,200,24)
        el=(sh[0]+sd*L1*math.sin(th), sh[1]-4, sh[2]+L1*math.cos(th))
        fa=th-soft                                        # soft bend: the forearm a little higher than the upper arm
        wr=(el[0]+sd*L2*math.sin(fa), el[1]-2, el[2]+L2*math.cos(fa))
        wr=(wr[0], wr[1], max(wr[2],15)); _f3('dumbbell',wr[2],14)   # dumbbells rest on the mat, never through it
        o.append(limb(sh,el,24,SKIN_D)); o.append(limb(sh,el,20,SKIN))
        o.append(limb(el,wr,22,SKIN_D)); o.append(limb(el,wr,18,SKIN))
        # sleeve
        sl=(sh[0]+(el[0]-sh[0])*0.38, sh[1]+(el[1]-sh[1])*0.38, sh[2]+(el[2]-sh[2])*0.38)
        o.append(limb(sh,sl,32,SHIRT))
        # hand and a dumbbell, bar along the body (palms facing in)
        (wx,wy),ws=_ff_proj(wr)
        a,_=_ff_proj((wr[0],wr[1]+17,wr[2])); b,_=_ff_proj((wr[0],wr[1]-17,wr[2]))
        o.append(f'<path d="M{a[0]:.1f} {a[1]:.1f} L{b[0]:.1f} {b[1]:.1f}" stroke="#151416" stroke-width="{7*ws:.1f}" stroke-linecap="round"/>')
        for c in (a,b):
            o.append(f'<ellipse cx="{c[0]:.1f}" cy="{c[1]:.1f}" rx="{14*ws:.1f}" ry="{11*ws:.1f}" fill="{BELL}" stroke="{BELL_L}" stroke-width="2"/>')
        o.append(f'<circle cx="{wx:.1f}" cy="{wy:.1f}" r="{11*ws:.1f}" fill="{SKIN}" stroke="{SKIN_D}" stroke-width="2"/>')
    o.append('</svg>')
    return ''.join(o)

# ------------------------------------------------------------------ front-view dumbbell moves with a level dumbbell (no rolling)
def _palm(side, upper, fore, sy=132):
    sx=240+side*56
    a1=math.radians(upper)*side; ex,ey=sx+78*math.sin(a1), sy+78*math.cos(a1)
    a2=math.radians(fore)*side; wx,wy=ex+70*math.sin(a2), ey+70*math.cos(a2)
    return (wx+11*math.sin(a2), wy+11*math.cos(a2))
def _with_bells(svg, bells):
    k=svg.rindex('</g></g></svg>')
    return svg[:k]+''.join(bells)+svg[k:]
def overhead_press(x):
    """Front view. Dumbbells start at shoulder height beside the ears, forearms vertical, palms forward.
    Press straight up until the arms are straight overhead with the dumbbells close together, then lower the same path.
    The dumbbells stay level: handles horizontal, never rotating. Two reps in 6 s."""
    d=hold(x,0.3)
    up=60+128*d; fo=180+16*d
    L=dict(upper=up, fore=fo)
    s=FR.front(L,L,k=0.8)
    # fingers wrap over the handle: draw the dumbbell over the hand, level
    return _with_bells(s,[dumbbell(_palm(side,up,fo),0) for side in (-1,1)])
def lateral_raise(x):
    """Front view. Dumbbells by the sides, palms in; raise the arms out to shoulder height with soft elbows,
    palms down, then lower. Dumbbells seen end-on (bar pointing at the camera), so they never roll. Two reps in 6 s."""
    d=hold((x*2)%1.0,0.32)
    up=8+80*d; fo=up-8
    L=dict(upper=up, fore=fo)
    s=FR.front(L,L,k=0.8)
    return _with_bells(s,[_end_bell(*_palm(side,up,fo)) for side in (-1,1)])
MOVES.append('lateral_raise')

# ------------------------------------------------------------------ flat-bench dumbbell press and fly, three-quarter view
BN_YAW=math.radians(38); BN_ELEV=math.radians(20); BN_H=100      # bench top height
def _bn_proj(p, D=1000.0, X0=260, Y0=360):
    x0,y0,z=p
    x=x0*math.cos(BN_YAW)-y0*math.sin(BN_YAW); y=x0*math.sin(BN_YAW)+y0*math.cos(BN_YAW)
    depth=y*math.cos(BN_ELEV)-z*math.sin(BN_ELEV); up=y*math.sin(BN_ELEV)+z*math.cos(BN_ELEV)
    s=D/(D+depth)
    return (X0+x*s, Y0-up*s), s
def _v(a,b): return (b[0]-a[0],b[1]-a[1],b[2]-a[2])
def _n(a): l=math.sqrt(sum(c*c for c in a)) or 1; return tuple(c/l for c in a)
def _ik3(S,W,L1,L2,pole):
    d=_v(S,W); dl=math.sqrt(sum(c*c for c in d)); dl=min(dl,L1+L2-0.5); u=_n(d)
    W=(S[0]+u[0]*dl,S[1]+u[1]*dl,S[2]+u[2]*dl)
    a=(L1*L1-L2*L2+dl*dl)/(2*dl); h=math.sqrt(max(0,L1*L1-a*a))
    pu=sum(p*q for p,q in zip(pole,u)); v=_n(tuple(p-pu*q for p,q in zip(pole,u)))
    return tuple(S[i]+u[i]*a+v[i]*h for i in range(3)), W
def _bell3(wr, ax):
    """A real dumbbell in the bench scene's 3D: a short handle gripped in the fist with a round plate (a disc with
    thickness) at each end, in the same proportions as the side-view dumbbell (handle 26, plates 28 across, 12 thick).
    The far plate is drawn first, then the handle, then the near plate."""
    from figure import BELL, BELL_L
    ax=_n(ax)
    ref=(0,0,1) if abs(ax[2])<0.9 else (1,0,0)
    e1=_n((ax[1]*ref[2]-ax[2]*ref[1], ax[2]*ref[0]-ax[0]*ref[2], ax[0]*ref[1]-ax[1]*ref[0]))
    e2=(ax[1]*e1[2]-ax[2]*e1[1], ax[2]*e1[0]-ax[0]*e1[2], ax[0]*e1[1]-ax[1]*e1[0])
    def disc(c,t,r=14):
        pts=[]
        for q in range(20):
            a=2*math.pi*q/20
            p=tuple(c[i]+ax[i]*t+r*(e1[i]*math.cos(a)+e2[i]*math.sin(a)) for i in range(3))
            pts.append(_bn_proj(p)[0])
        return ' '.join(f'{x:.1f},{y:.1f}' for x,y in pts)
    ends=[]
    for u in (-17,17):
        c=tuple(wr[i]+ax[i]*u for i in range(3)); ends.append((_bn_proj(c)[1],u,c))
    ends.sort(key=lambda t:t[0])           # smaller scale = further away: drawn first
    o=[]
    def plate(c):
        for t in (-6,-3,0,3):
            o.append(f'<polygon points="{disc(c,t)}" fill="{BELL}"/>')
        o.append(f'<polygon points="{disc(c,6)}" fill="{BELL}" stroke="{BELL_L}" stroke-width="2"/>')
    plate(ends[0][2])
    a=_bn_proj(tuple(wr[i]-ax[i]*13 for i in range(3)))[0]; b=_bn_proj(tuple(wr[i]+ax[i]*13 for i in range(3)))[0]
    o.append(f'<path d="M{a[0]:.1f} {a[1]:.1f} L{b[0]:.1f} {b[1]:.1f}" stroke="#151416" stroke-width="7" stroke-linecap="round"/>')
    plate(ends[1][2])
    return ''.join(o)
FLOOR3D=[]   # (what, lowest z) of every floor-touching 3D element drawn in the last 3D frame; z=0 is the floor plane
def _f3(what, z, r): FLOOR3D.append((what, z-r))
def _bench_scene(arm_fn, bar_axis, head_c=None, arms_over_head=False):
    """Lying on a flat bench, feet flat on the floor either side. arm_fn(side) -> (shoulder, elbow, wrist)."""
    from figure import SKIN, SKIN_D, HAIR, SHIRT, SHIRT_D, SHORTS, SOCK, SHOE, SOLE, BG, BELL, BELL_L
    H=BN_H
    P=lambda p: _bn_proj(p)[0]
    def pts(*ps): return ' '.join(f'{P(p)[0]:.1f},{P(p)[1]:.1f}' for p in ps)
    def limb(a,b,w,col):
        (ax,ay),sa=_bn_proj(a); (bx,by),sb=_bn_proj(b)
        return f'<path d="M{ax:.1f} {ay:.1f} L{bx:.1f} {by:.1f}" stroke="{col}" stroke-width="{w*(sa+sb)/2:.1f}" stroke-linecap="round"/>'
    def arm(side):
        sh,el,wr=arm_fn(side); s=[]
        s.append(limb(sh,el,24,SKIN_D)); s.append(limb(sh,el,20,SKIN))
        s.append(limb(el,wr,22,SKIN_D)); s.append(limb(el,wr,18,SKIN))
        sl=tuple(sh[i]+(el[i]-sh[i])*0.38 for i in range(3)); s.append(limb(sh,sl,32,SHIRT))
        (wx,wy),ws=_bn_proj(wr)
        s.append(_bell3(wr,bar_axis))
        s.append(f'<circle cx="{wx:.1f}" cy="{wy:.1f}" r="{11*ws:.1f}" fill="{SKIN}" stroke="{SKIN_D}" stroke-width="2"/>')
        return ''.join(s)
    near = 1 if _bn_proj((60,200,H))[1] > _bn_proj((-60,200,H))[1] else -1
    FLOOR3D.clear()
    for sd in (-1,1):
        _,_,wr=arm_fn(sd); _f3('dumbbell',wr[2],14)
    _f3('bench foot',4,5)
    o=[f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480" width="480" height="480"><rect width="480" height="480" fill="{BG}"/>']
    o.append(f'<polygon points="{pts((-170,-170,0),(170,-170,0),(170,330,0),(-170,330,0))}" fill="#121214"/>')   # floor patch
    o.append(arm(-near))
    # bench: frame, uprights and pad
    for yy in (10,250):
        o.append(limb((0,yy,H-14),(0,yy,6),12,'#2E2E32'))
        o.append(limb((-30,yy,4),(30,yy,4),10,'#2E2E32'))
    o.append(limb((0,10,H-16),(0,250,H-16),10,'#2E2E32'))
    W=30
    o.append(f'<polygon points="{pts((near*W,-10,H-16),(near*W,305,H-16),(near*W,305,H),(near*W,-10,H))}" fill="#1E1E22"/>')
    o.append(f'<polygon points="{pts((0-W,305,H-16),(W,305,H-16),(W,305,H),(-W,305,H))}" fill="#26262B"/>')
    o.append(f'<polygon points="{pts((-W,-10,H),(W,-10,H),(W,305,H),(-W,305,H))}" fill="#2C2C31" stroke="#38383E" stroke-width="2"/>')
    # legs: thighs along the bench, knees bent, shins down, feet flat on the floor either side
    for sd in (-near, near):
        hip=(sd*22,40,H+16); knee=(sd*44,-44,H+8); ank=(sd*52,-60,24)
        o.append(limb(hip,knee,36,SKIN_D)); o.append(limb(hip,knee,32,SKIN))
        o.append(limb(knee,ank,32,SKIN_D)); o.append(limb(knee,ank,28,SKIN))
        o.append(limb(hip,tuple(hip[i]+(knee[i]-hip[i])*0.32 for i in range(3)),38,SHORTS))
        o.append(limb((ank[0],ank[1],ank[2]+2),(ank[0],ank[1],ank[2]-4),24,SOCK)); _f3('sock',ank[2]-4,12)
        heel=(sd*52,-58,14); toe=(sd*52,-96,14)       # feet flat ON the floor: the sole's underside sits at z=0
        o.append(limb(heel,toe,26,SHOE)); o.append(limb((heel[0],heel[1],5),(toe[0],toe[1],5),10,SOLE))
        _f3('shoe',14,13); _f3('sole',5,5)
    hc=head_c or (0,252,H+30)
    o.append(limb((hc[0]*0.8,240,H+18),(0,214,H+18),26,SKIN_D))
    o.append(f'<polygon points="{pts((-50,214,H+20),(50,214,H+20),(54,196,H+22),(40,70,H+18),(-40,70,H+18),(-54,196,H+22))}" fill="{SHIRT}" stroke="{SHIRT}" stroke-width="10" stroke-linejoin="round"/>')
    o.append(f'<polygon points="{pts((-42,76,H+18),(42,76,H+18),(46,30,H+20),(4,22,H+24),(-4,22,H+24),(-46,30,H+20))}" fill="{SHORTS}" stroke="{SHORTS}" stroke-width="8" stroke-linejoin="round"/>')
    if not arms_over_head: o.append(arm(near))
    # head last, so it always shows resting on the far end of the bench. He lies face up: the camera sees the head
    # roughly in profile, crown toward the far end of the bench, nose up to the ceiling, chin toward the chest.
    C=hc
    (hx,hy),hs=_bn_proj(C)
    (cx,cy),_=_bn_proj((C[0],C[1]+10,C[2]))       # toward the crown
    (zx,zy),_=_bn_proj((C[0],C[1],C[2]+10))       # toward the ceiling
    U=_n((cx-hx,cy-hy,0)); V=_n((zx-hx,zy-hy,0))
    from figure import head_art
    k=hs*0.95
    # canonical head: local +x (face) -> up toward the ceiling, local +y (chin side) -> away from the crown
    o.append(f'<g transform="matrix({V[0]:.4f} {V[1]:.4f} {-U[0]:.4f} {-U[1]:.4f} {hx:.1f} {hy:.1f})">'+head_art(k)+'</g>')
    if arms_over_head: o.append(arm(near))   # the near arm passes in front of the head
    o.append('</svg>')
    return ''.join(o)

def bench_press(x):
    """Flat-bench dumbbell press, three-quarter view. Lower the dumbbells to just outside the chest, elbows below
    the bench at about 45 degrees from the body; press up until the arms are straight over the chest. Two reps in 6 s."""
    d=1-hold((x*2)%1.0,0.36)      # 1 at the top (start), 0 at the bottom
    def arm(sd):
        sh=(sd*50,198,BN_H+24)
        lo=(sd*84,176,BN_H+58); hi=(sd*30,192,BN_H+24+148)
        w=tuple(lo[i]+(hi[i]-lo[i])*_ease(d) for i in range(3))
        el,w=_ik3(sh,w,80,74,(sd*1.0,-0.8,-0.9))
        return sh,el,w
    return _bench_scene(arm,(1,0,0))
def bench_fly(x):
    """Flat-bench dumbbell fly, three-quarter view. Dumbbells together over the chest, soft elbows; open wide in an arc
    down to about chest level for a full stretch, then squeeze back together over the chest. Two slow reps in 6 s."""
    d=hold((x*2)%1.0,0.40)
    th=math.radians(-11+105*d); soft=math.radians(16)
    def arm(sd):
        sh=(sd*50,200,BN_H+24)
        el=(sh[0]+sd*80*math.sin(th), sh[1]-4, sh[2]+80*math.cos(th))
        fa=th-soft
        wr=(el[0]+sd*74*math.sin(fa), el[1]-2, el[2]+74*math.cos(fa))
        return sh,el,wr
    return _bench_scene(arm,(0,1,0))
MOVES.extend(['bench_press','bench_fly'])

# keep the tipped-up rear foot on the floor surface (toe touching, not through it)
_reverse_lunge_raw=reverse_lunge
def reverse_lunge(x): return _lift_feet(_reverse_lunge_raw(x))
_jumping_lunge_raw=jumping_lunge
def jumping_lunge(x): return _lift_feet(_jumping_lunge_raw(x))

# ------------------------------------------------------------------ Arms: side-on push-ups (diamond, on dumbbells)
def _pushup_side(d, hand_y, bell=False, diamond=False, bottom=38, hand_dx=0):
    """Side view like the other floor moves. d: 0 up (arms straight, plank line), 1 down. Hands under the shoulder joint
    (hand_dx moves them back toward the chest); elbows go back along the ribs.
    bell: hands grip dumbbells lying parallel on the floor, so the chest can go below hand level."""
    ball=(430,FL-4); ank=foot_ankle(ball,64)
    reach=(UARM+FARM)*0.995
    jx=176
    hx=jx+hand_dx
    jy_top=hand_y-math.sqrt(reach**2-hand_dx**2); jy_bot=FL-bottom+6
    def place(jx,jy):
        sh=(jx,jy)
        for _ in range(4):                   # the arm joint sits 8*S behind the shoulder point along the torso axis
            ax=unit(sub(sh,ank)); sh=(jx+ax[0]*8*S, jy+ax[1]*8*S)
        return sh
    sh_top=place(jx,jy_top); R=dist(sh_top,ank)
    # the body is one rigid plank pivoting on the toes: the shoulders travel on an arc round the ankles, so the legs
    # stay straight (no knee buckling down through the floor) and the shoulders drift a little ahead of the hands
    jy=jy_top+(jy_bot-jy_top)*d
    sh=place(jx,jy)
    for _ in range(6):
        v=sub(sh,ank); sy_=sh[1]; sx_=ank[0]-math.sqrt(max(1,R*R-(ank[1]-sy_)**2)); sh=(sx_,sy_)
    hip=add(sh, mul(unit(sub(ank,sh)),TORSO))
    # hands set between where the shoulders are at the top and at the bottom, so they stay under the chest throughout
    shb=place(jx,jy_bot)
    for _ in range(6): shb=(ank[0]-math.sqrt(max(1,R*R-(ank[1]-shb[1])**2)), shb[1])
    hand=(hx+(shb[0]-sh_top[0])*0.5, hand_y)
    hold=(lambda h,e: f'<g transform="translate({h[0]:.1f} {h[1]:.1f}) scale(1.3) translate({-h[0]:.1f} {-h[1]:.1f})">'+dumbbell(h,0)+'</g>') if bell else None
    pose=dict(hip=hip,shoulder=sh,sign=1,near_ankle=ank,near_foot=64,far_ankle=(ank[0]+8,ank[1]),far_foot=64,near_foot_bend=True,far_foot_bend=True,
              near_hand=hand,far_hand=(hand[0]+3,hand[1]),tilt=34,leg_prefer=(-0.6,0.8),arm_prefer=(1,-0.35),
              near_hold=hold,far_hold=hold,_ground=(60,FL,380))
    return pose
def diamond_push_up(x):
    """Side-on like the regular push-up. Hands together under the chest (the near hand hides the far one), elbows tuck
    back along the ribs as the chest lowers to the hands. A small diamond on the mat shows the hand shape. Two reps in 6 s."""
    d=sm(2*x)
    p=_pushup_side(d, FL-12, diamond=True, hand_dx=12)
    hx=188
    p['_front']=(f'<path d="M{hx-22} {FL-1} L{hx} {FL-7} L{hx+22} {FL-1} L{hx} {FL+5} Z" fill="#26262B" stroke="#B9794A" stroke-width="2" stroke-linejoin="round"/>') if False else ''
    p['_back']=f'<path d="M{hx-26} {FL-4} L{hx} {FL-9} L{hx+26} {FL-4} L{hx} {FL} Z" fill="#0A0A0A" stroke="#C88550" stroke-width="2.5" stroke-linejoin="round"/>'
    return p
def dumbbell_push_up(x):
    """Side-on. Hands grip dumbbells lying on the floor, handles parallel (pointing forward). The chest goes below hand
    level for a deeper range, then presses back up. Two reps in 6 s."""
    d=sm(2*x)
    return _pushup_side(d, FL-30, bell=True, bottom=40, hand_dx=6)
MOVES.append('dumbbell_push_up')

# ------------------------------------------------------------------ Arms on the flat bench
SK_HEAD=(16,244,BN_H+30)   # head nudged toward the far side so the camera sees it between the upper arms
def skull_crusher(x):
    """Flat bench, three-quarter view like the bench press. Upper arms stay upright; only the elbows bend, lowering the
    dumbbells (palms facing in) to either side of the head, then straightening again. Two reps in 6 s."""
    d=hold((x*2)%1.0,0.36)                     # 1 = lowered
    a=math.radians(8+98*d)                     # forearm angle from vertical toward the head
    def arm(sd):
        sh=(sd*50,198,BN_H+24)
        el=(sh[0]-sd*4, sh[1]+14, sh[2]+76)
        wr=(el[0]-sd*6*(1-d)-sd*0, el[1]+72*math.sin(a), el[2]+72*math.cos(a))
        return sh,el,wr
    return _bench_scene(arm,(0.6,-0.8,0),head_c=SK_HEAD,arms_over_head=True)
def close_grip_press(x):
    """Flat bench, three-quarter view. Dumbbells held together over the chest, palms facing in. Lower them to the chest
    with the elbows tucked in along the ribs, then press back up. Two reps in 6 s."""
    d=1-hold((x*2)%1.0,0.36)                   # 1 = top
    def arm(sd):
        sh=(sd*50,198,BN_H+24)
        lo=(sd*30,178,BN_H+60); hi=(sd*14,196,BN_H+24+150)
        w=tuple(lo[i]+(hi[i]-lo[i])*_ease(d) for i in range(3))
        el,w=_ik3(sh,w,80,74,(sd*0.35,-0.9,-0.7))
        return sh,el,w
    return _bench_scene(arm,(0.6,-0.8,0))
MOVES.extend(['skull_crusher','close_grip_press'])

def concentration_curl(x):
    """Side view, seated on the end of a flat bench, leaning forward, working elbow braced on the inner thigh.
    The forearm swings from hanging to fully curled; the dumbbell is seen end-on (palm up). Two reps in 6 s."""
    d=sm(2*x)
    hip=(318,312); lean=46
    sh=sh_from(hip,lean)
    kn=(hip[0]-86, hip[1]+16)
    ank=(kn[0]-4,ANK)
    el=(kn[0]+34, kn[1]-34)                    # on the inner thigh, just above the knee
    fang=4+132*d                               # forearm: 4 hanging, 136 curled up
    hand=polar(el,fang,FARM)
    rest=(kn[0]+26,kn[1]-30)                   # other hand resting on the thigh
    bell=lambda h,e: _end_bell(h[0],h[1])
    seat_y=hip[1]+26
    back=(f'<rect x="{hip[0]-62}" y="{seat_y}" width="150" height="16" rx="6" fill="#2A2A2D"/>'
          f'<rect x="{hip[0]-42}" y="{seat_y+14}" width="10" height="{FL-seat_y-14}" fill="#202022"/><rect x="{hip[0]+60}" y="{seat_y+14}" width="10" height="{FL-seat_y-14}" fill="#202022"/>')
    return dict(hip=hip,shoulder=sh,near_ankle=ank,near_foot=0,far_ankle=(ank[0]+26,ank[1]),far_foot=0,
                near_hand=hand,near_elbow=el,far_hand=rest,far_elbow=(rest[0]+22,rest[1]-26),near_hold=bell,tilt=30,
                arm_prefer=(1,0.2),leg_prefer=(-1,0.1),_back=back)
MOVES.append('concentration_curl')

# ------------------------------------------------------------------ incline push-up on a flat bench
INC_BENCH_TOP=FL-84
def incline_push_up(x):
    """Side view. Hands on the long edge of a flat workout bench (seen end-on, running across his body), shoulder width.
    The body stays in one straight line pivoting on the toes; the chest lowers to the bench edge and the head passes
    clear in front of the bench. Hands and feet stay planted. Two reps in 6 s."""
    from figure import SKIN_D
    d=sm(2*x)
    top=INC_BENCH_TOP
    hand=(150, top-10)
    reach=(UARM+FARM)*0.995
    R=TORSO+LEG*0.99                      # shoulder to ankle, straight body
    th=52                                 # toes on the floor
    ball0=(0,FL-4); a0=foot_ankle(ball0,th); off=(a0[0]-ball0[0],a0[1]-ball0[1])
    ank_y=a0[1]
    off8=8*S
    def joint(sh,ank):                    # the arm joint sits 8*S behind the shoulder point along the torso axis
        ax=unit(sub(sh,ank)); return (sh[0]-ax[0]*off8, sh[1]-ax[1]*off8)
    # top: arms straight and square to the body line (shoulders a little behind the hands); solve the body angle
    # so the straight body lands its toes on the floor
    def top_pose(phi):
        jt=(hand[0]+reach*math.sin(0.55*phi), hand[1]-reach*math.cos(0.55*phi))
        sh=(jt[0]-math.cos(phi)*off8, jt[1]-math.sin(phi)*off8)
        return sh,(sh[0]+R*math.cos(phi), sh[1]+R*math.sin(phi))
    lo_p,hi_p=0.05,1.2
    for _ in range(60):
        m=(lo_p+hi_p)/2; _,a=top_pose(m)
        if a[1]<ank_y: lo_p=m
        else: hi_p=m
    phi_top=(lo_p+hi_p)/2
    sh_top,ank=top_pose(phi_top); ank=(ank[0],ank_y)
    def sh_at(phi): return (ank[0]-R*math.cos(phi), ank[1]-R*math.sin(phi))
    # bottom: chest down to the bench edge (shoulder point about 34 px above the pad)
    lo=top-34
    phi_bot=math.asin((ank[1]-lo)/R)
    phi=phi_top+(phi_bot-phi_top)*d
    sh=sh_at(phi)
    hip=add(sh, mul(unit(sub(ank,sh)),TORSO))
    bx0=hand[0]-34; bw=68; dx,dy=34,-20          # the bench runs away from the camera: far end up and to the right
    back=(f'<rect x="{bx0+bw/2-6+dx}" y="{top+14+dy}" width="12" height="{FL-top-18-dy*0.2}" fill="#232326"/>'
          f'<rect x="{bx0+6+dx}" y="{FL-8+dy*0.4}" width="{bw-12}" height="7" rx="3" fill="#232326"/>'
          f'<path d="M{bx0} {top} L{bx0+dx} {top+dy} L{bx0+bw+dx} {top+dy} L{bx0+bw} {top} Z" fill="#34343A" stroke="#3C3C42" stroke-width="2" stroke-linejoin="round"/>'
          f'<path d="M{bx0+bw} {top} L{bx0+bw+dx} {top+dy} L{bx0+bw+dx} {top+dy+16} L{bx0+bw} {top+16} Z" fill="#202024"/>'
          f'<rect x="{bx0+bw/2-6}" y="{top+14}" width="12" height="{FL-top-18}" fill="#2E2E32"/>'
          f'<rect x="{bx0+6}" y="{FL-8}" width="{bw-12}" height="8" rx="3" fill="#2E2E32"/>'
          f'<rect x="{bx0}" y="{top}" width="{bw}" height="16" rx="4" fill="#2C2C31" stroke="#38383E" stroke-width="2"/>')
    return dict(hip=hip,shoulder=sh,sign=1,near_ankle=ank,near_foot=th,far_ankle=(ank[0]+8,ank[1]),far_foot=th,near_foot_bend=True,far_foot_bend=True,
                near_hand=hand,far_hand=(hand[0]+6,hand[1]),tilt=30,leg_prefer=(-0.6,0.8),arm_prefer=(1,-0.35),
                _back=back,_ground=(40,FL,440))
MOVES.append('incline_push_up')

def _render_twist(p):
    """compose() with both arms and the dumbbell drawn either in front of the torso or behind it."""
    from figure import Side, svg
    c=p.pop('_bell'); behind=p.pop('_behind'); ground=p.pop('_ground')
    B=Side(p['hip'],p['shoulder'],1)
    bell=_end_bell(c[0],c[1])
    def arms():
        fa,_=B.arm(p['far_hand'],True,p['arm_prefer']); na,_=B.arm(p['near_hand'],False,p['arm_prefer'])
        return fa+bell+na
    out=[]
    if behind: out.append(arms())
    fl,fk=B.leg(p['far_ankle'],p['far_foot'],True,p['leg_prefer']); out+= [fl,B.shorts(fk,True)]
    nl,nk=B.leg(p['near_ankle'],p['near_foot'],False,p['leg_prefer']); out+= [nl,B.shorts(nk,False)]
    out.append(B.torso()); out.append(B.neck_head(p.get('tilt',0)))
    if not behind: out.append(arms())
    return svg(''.join(out),ground)


# ------------------------------------------------------------------ head-on prone figures (diamond push-up, plank shoulder taps)
import headon as HO
def diamond_push_up(x): return HO.diamond(x)
MOVES.append('plank_shoulder_tap')

# ------------------------------------------------------------------ plank shoulder taps (side view, cross-body taps)
def plank_shoulder_tap(x):
    """High plank seen from the side: arms straight under the shoulders, body one straight line head to heels, feet a
    little apart, hips level, head in line looking just ahead of the hands. Taps alternate, always to the OPPOSITE
    shoulder: (a) the FAR hand lifts and reaches across in front of the chest to the NEAR shoulder (its dark forearm
    crosses under the chest and the hand lands on top of the near shoulder); (b) the NEAR hand lifts and reaches across
    under the chest to the FAR shoulder (the near arm passes behind the chest and the fingertips show over the far side
    of the back). The supporting arm stays planted and straight; only a slight hip shift. Two taps each side in 6 s."""
    base=_pushup_side(0, FL-12)
    sh=base['shoulder']; hip0=base['hip']; hand0=base['near_hand']; ank=base['near_ankle']
    u=(x*2)%1.0; side='far' if u<0.5 else 'near'
    w=(u*2)%1.0
    e=0.0 if w<0.12 or w>0.88 else (0.5-0.5*math.cos(math.pi*min(1,(w-0.12)/0.26)) if w<0.5 else 0.5-0.5*math.cos(math.pi*min(1,(0.88-w)/0.26)))
    hip=(hip0[0], hip0[1]-2.0*e)                    # slight hip shift only, no rocking
    B=Side(hip, sh, 1); B.aw=1.0
    out=[]
    ground=(40,FL,420)
    sj=add(B.shoulder, mul(B.axis,-8*S))          # near arm joint (same as Side.arm)
    fj=add(sj,(3*S,0))                             # far arm joint
    def lift(joint, target_hand, target_elbow):
        planted_h=(hand0[0]+(3 if joint is fj else 0), hand0[1])
        planted_e=lerp(joint, planted_h, UARM/(UARM+FARM)); planted_e=(planted_e[0]+1.5, planted_e[1])
        h=lerp(planted_h, target_hand, e); h=(h[0]-6*math.sin(math.pi*e), h[1]-10*math.sin(math.pi*e))
        el=lerp(planted_e, target_elbow, e)
        return h, el
    def arm_parts(joint, hand, elbow, far):
        skin=SKIN_F if far else SKIN; od='#9A6540' if far else SKIN_D; shirt=SHIRT_F if far else SHIRT
        limb=cap(elbow, hand, 14*S, 11*S, skin, od, 2.2)+cap(joint, elbow, 18*S, 14.5*S, skin, od, 2.2)
        e2=lerp(joint, elbow, 0.55); sleeve=cap(joint, e2, 21*S, 19*S, shirt, None)
        hnd=f'<circle cx="{f(hand[0])}" cy="{f(hand[1])}" r="{f(12*S)}" fill="{skin}" stroke="{od}" stroke-width="2"/>'
        return limb+sleeve, hnd
    planted_far=(hand0[0]+3, hand0[1]); planted_near=hand0
    if side=='far':
        # FAR hand -> NEAR shoulder: elbow drops forward under the chest, forearm comes back up across the chest
        fh,fe=lift(fj, (sj[0]+3, sj[1]+6), (sj[0]-36, sj[1]+42))
        far_limb,far_hand=arm_parts(fj, fh, fe, True)
        near_limb,near_hand=arm_parts(sj, planted_near, lerp(sj,planted_near,UARM/(UARM+FARM)), False)
        far_behind=e<0.02
    else:
        # NEAR hand -> FAR shoulder: the near arm passes behind the chest; fingertips show over the far side of the back
        nh,ne=lift(sj, (sj[0]+30, sj[1]-19), (sj[0]-22, sj[1]+46))
        near_limb,near_hand=arm_parts(sj, nh, ne, False)
        far_limb,far_hand=arm_parts(fj, planted_far, lerp(fj,planted_far,UARM/(UARM+FARM)), True)
        far_behind=True
    # legs (feet a little apart)
    fl,fk=B.leg(base['far_ankle'],base['far_foot'],True,(-0.6,0.8),True); nl,nk=B.leg(ank,base['near_foot'],False,(-0.6,0.8),True)
    if side=='far':
        out+=[far_limb+far_hand if far_behind else '', fl, B.shorts(fk,True), nl, B.shorts(nk,False), B.torso(), B.neck_head(base['tilt'])]
        if not far_behind: out.append(far_limb)        # dark far forearm crossing in front of the chest
        out.append(near_limb+near_hand)                # supporting near arm, planted and straight
        if not far_behind:                             # far forearm and hand cross OVER the near arm onto the near shoulder
            out.append(cap(fe, fh, 14*S, 11*S, SKIN_F, '#9A6540', 2.2)); out.append(far_hand)
    else:
        tapping=e>0.02
        out+=[far_limb+far_hand]
        if tapping: out.append(near_limb+near_hand)    # near arm behind the chest while it reaches to the far shoulder
        out+=[fl, B.shorts(fk,True), nl, B.shorts(nk,False), B.torso(), B.neck_head(base['tilt'])]
        if not tapping: out.append(near_limb+near_hand)
        else:
            # the part of the near forearm below the chest stays in front so the crossing reads clearly
            out.append(f'<g clip-path="url(#below)">{near_limb}</g>')
    lowest=max(getattr(B,'lowest',-1e9),0)
    body=''.join(out)
    clip=''
    if side=='near':
        # clip region: everything below the underside line of the torso (shoulder joint to hip, pushed down a little)
        a=add(sj,(0,10*S)); b=add(hip,(0,12*S))
        clip=f'<defs><clipPath id="below"><path d="M0 {f(a[1])} L{f(a[0])} {f(a[1])} L{f(b[0])} {f(b[1])} L480 {f(b[1])} L480 480 L0 480 Z"/></clipPath></defs>'
    return svg(clip+body, ground)
