import sys, os, cairosvg, subprocess, shutil, numpy as np, io
from PIL import Image
import moves
N=144
OUT='/workspace/routine-figures-v2'
NAMES={ # move fn -> clip id
 'squat':'squat','dumbbell_squat':'dumbbell-squat','reverse_lunge':'reverse-lunge','calf_raise':'calf-raise','wall_sit':'wall-sit',
 'high_knees':'high-knees','march':'march','thigh_stretch':'thigh-stretch','jump_squat':'jump-squat','single_leg_calf_raise':'single-leg-calf-raise',
 'bulgarian':'bulgarian-split-squat','rdl':'dumbbell-rdl','glute_bridge':'glute-bridge','floor_fly':'dumbbell-floor-fly',
 'mountain_climber':'mountain-climber','long_lever_plank':'long-lever-plank','hollow_rock':'hollow-rock','russian_twist':'dumbbell-russian-twist',
 'hanging_leg_raise':'hanging-leg-raise','side_plank_hip_dip':'side-plank-hip-dip','side_plank':'side-plank','lateral_raise':'lateral-raise','bench_press':'dumbbell-bench-press','dumbbell_push_up':'dumbbell-push-up','plank_shoulder_tap':'plank-shoulder-tap','incline_push_up':'incline-push-up','skull_crusher':'skull-crusher','close_grip_press':'close-grip-dumbbell-press','concentration_curl':'concentration-curl','bench_fly':'dumbbell-bench-fly','weighted_sit_up':'weighted-sit-up',
 'ovh_triceps_ext':'overhead-triceps-extension','arm_circle':'arm-circle','shoulder_roll':'shoulder-roll','jumping_jack':'jumping-jack',
 'overhead_press':'dumbbell-overhead-press','rear_delt_fly':'rear-delt-fly','hammer_curl':'hammer-curl','diamond_push_up':'diamond-push-up','spin_bike':'spin-bike','spin_bike_easy':'spin-bike-easy','rower':'rower','rower_easy':'rower-easy','burpee':'burpee','skater_jump':'skater-jump','jumping_lunge':'jumping-lunge'}
M=34
# The bike scene is busy, so it needs a higher CRF to stay under the 150 KB clip limit.
CRF={'spin-bike':28,'spin-bike-easy':26}
# Always bent over, so drawn a little bigger to read at the same size as the standing moves.
KCAP={'diamond_push_up':1.6,'plank_shoulder_tap':1.6,'concentration_curl':1.4,'dumbbell_push_up':1.3,'rear_delt_fly':1.15,'spin_bike':1.25,'spin_bike_easy':1.25}
def frame_svg(fn,i,tf=''):
    s=moves.render(getattr(moves,fn)(i/N))
    if tf:
        k=s.index('<rect width="480" height="480"'); e=s.index('/>',k)+2
        s=s[:e]+f'<g transform="{tf}">'+s[e:]
        s=s.replace('</svg>','</g></svg>')
    return s
def frame_png(fn,i,tf=''):
    return cairosvg.svg2png(bytestring=frame_svg(fn,i,tf).encode(),output_width=480,output_height=480)
def big_png(fn,i):
    s=frame_svg(fn,i).replace('viewBox="0 0 480 480" width="480" height="480"','viewBox="-240 -240 960 960" width="960" height="960"',1)
    s=s.replace('<rect width="480" height="480" fill="#0A0A0A"/>','<rect x="-240" y="-240" width="960" height="960" fill="#0A0A0A"/>',1)
    return cairosvg.svg2png(bytestring=s.encode(),output_width=960,output_height=960)
def bbox_union(fn):
    x0=y0=1e9; x1=y1=-1
    for i in range(0,N,4):
        a=np.array(Image.open(io.BytesIO(big_png(fn,i))).convert('L'))
        m=a>62
        ys=np.where(m.any(1))[0]; xs=np.where(m.any(0))[0]
        x0=min(x0,xs[0]-240); x1=max(x1,xs[-1]-240); y0=min(y0,ys[0]-240); y1=max(y1,ys[-1]-240)
    return x0,y0,x1,y1
def fit(fn):
    x0,y0,x1,y1=bbox_union(fn)
    w=x1-x0; h=y1-y0
    k=min(KCAP.get(fn,1.0),(480-2*M)/w,(480-2*M)/h)
    cx=(x0+x1)/2; cy=(y0+y1)/2
    # keep standing figures standing low in the frame like the rest figure (bottom margin about 44)
    ty=240
    return k,cx,cy,ty,(x0,y0,x1,y1)
def build(fn, center=True):
    cid=NAMES[fn]
    d=f'{OUT}/frames/{cid}'; shutil.rmtree(d,ignore_errors=True); os.makedirs(d)
    k,cx,cy,ty,bb=fit(fn)
    tf=f'translate(240 {ty}) scale({k:.4f}) translate({-cx:.1f} {-cy:.1f})'
    for i in range(N):
        open(f'{d}/f{i:03d}.png','wb').write(frame_png(fn,i,tf))
    mp4=f'{OUT}/clips/{cid}.small.mp4'; os.makedirs(f'{OUT}/clips',exist_ok=True)
    subprocess.run(['ffmpeg','-v','error','-y','-framerate','24','-i',f'{d}/f%03d.png','-c:v','libx264','-profile:v','main','-level','3.1','-pix_fmt','yuv420p','-crf',str(CRF.get(cid,24)),'-an','-movflags','+faststart',mp4],check=True)
    return cid,round(k,3),bb
if __name__=='__main__':
    for fn in (sys.argv[1].split(',') if len(sys.argv)>1 else moves.MOVES):
        print(build(fn),flush=True)
