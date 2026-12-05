import io,sys,numpy as np
from PIL import Image
import build, moves
def bb(fn, n=36):
    x0=y0=1e9; x1=y1=-1
    for i in range(0,build.N,build.N//n):
        a=np.array(Image.open(io.BytesIO(build.frame_png(fn,i))).convert('L')); m=a>60
        ys=np.where(m.any(1))[0]; xs=np.where(m.any(0))[0]
        x0=min(x0,xs[0]); x1=max(x1,xs[-1]); y0=min(y0,ys[0]); y1=max(y1,ys[-1])
    return x0,y0,x1,y1
if __name__=='__main__':
    for fn in moves.MOVES:
        x0,y0,x1,y1=bb(fn); print(f'{fn:24s} L{x0:4d} T{y0:4d} R{479-x1:4d} B{479-y1:4d}  w{x1-x0} h{y1-y0}')
