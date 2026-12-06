import glob,os,subprocess
from PIL import Image,ImageDraw
OUT='/workspace/routine-figures-v2'
os.makedirs(OUT+'/sheets',exist_ok=True)
P={'high-knees':24,'march':48,'jump-squat':48,'mountain-climber':48,'hollow-rock':48,'dumbbell-russian-twist':72,'side-plank-hip-dip':48,
   'overhead-triceps-extension':72,'arm-circle':36,'shoulder-roll':36,'jumping-jack':36,'rear-delt-fly':72,'hammer-curl':72,'diamond-push-up':72,'spin-bike':18,'spin-bike-easy':24,'rower-easy':72,'rower':48,'burpee':48,'skater-jump':12,'jumping-lunge':36,'dumbbell-floor-fly':72,'side-plank':72,'lateral-raise':36,'dumbbell-overhead-press':72,'dumbbell-bench-press':72,'dumbbell-bench-fly':72}
def frame(path,n):
    subprocess.run(['ffmpeg','-v','error','-y','-i',path,'-vf',f'select=eq(n\\,{n})','-vframes','1','/tmp/_f.png'],check=True)
    return Image.open('/tmp/_f.png').convert('RGB')
import sys
only=sys.argv[1:]
for c in sorted(glob.glob(OUT+'/clips/*.mp4')):
    if only and os.path.basename(c).replace('.small.mp4','') not in only: continue
    b=os.path.basename(c).replace('.small.mp4','')
    p=P.get(b,144); fr=(0,p//2,p-max(2,p//12))
    W=Image.new('RGB',(3*480,480+30),'#111'); d=ImageDraw.Draw(W)
    for i,n in enumerate(fr): W.paste(frame(c,n),(i*480,30))
    d.text((8,8),f'{b}: start / middle / end of one repetition (frames {fr[0]}, {fr[1]}, {fr[2]} of 144, 24 fps, 6 s loop)',fill='white')
    W.save(f'{OUT}/sheets/{b}.png')
