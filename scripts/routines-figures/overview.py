import glob,os,subprocess,json
from PIL import Image,ImageDraw,ImageFont
A='/workspace/routines-zagan/assets/routines'
redrawn={'arm-circle','bulgarian-split-squat','calf-raise','dumbbell-floor-fly','dumbbell-overhead-press','dumbbell-rdl','dumbbell-russian-twist','dumbbell-squat','glute-bridge','hanging-leg-raise','high-knees','hollow-rock','jump-squat','jumping-jack','long-lever-plank','march','mountain-climber','overhead-triceps-extension','reverse-lunge','side-plank-hip-dip','single-leg-calf-raise','squat','wall-sit','weighted-sit-up','rear-delt-fly','hammer-curl','diamond-push-up'}
newmoves={'bulgarian-split-squat','dumbbell-rdl','dumbbell-russian-twist','hanging-leg-raise','hollow-rock','jump-squat','jumping-jack','long-lever-plank','side-plank-hip-dip','single-leg-calf-raise','weighted-sit-up'}
names=sorted(f.replace('.small.mp4','') for f in os.listdir(A) if f.endswith('.small.mp4'))
cell=300; cols=6; rows=(len(names)+cols-1)//cols
W=Image.new('RGB',(cols*cell,rows*(cell+50)),'#0b0b0b'); d=ImageDraw.Draw(W)
try: f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',15)
except: f=None
for i,n in enumerate(names):
    subprocess.run(['ffmpeg','-v','error','-y','-i',f'{A}/{n}.small.mp4','-vf','select=eq(n\\,30)','-vframes','1','/tmp/_o.png'],check=True)
    im=Image.open('/tmp/_o.png').convert('RGB').resize((cell,cell))
    x=(i%cols)*cell; y=(i//cols)*(cell+50)
    W.paste(im,(x,y+50))
    tag='REDRAWN' if n in redrawn else ('REST FIGURE' if n=='rest-shake' else 'KEPT')
    if n in newmoves: tag='REDRAWN (new move)'
    col={'KEPT':'#9ad','REST FIGURE':'#aaa'}.get(tag,'#fa6')
    d.text((x+6,y+8),f'{n}',fill='white',font=f); d.text((x+6,y+28),tag,fill=col,font=f)
W.save('/workspace/routine-figures-v2/overview.png'); print(W.size,len(names))
