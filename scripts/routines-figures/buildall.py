import sys
from multiprocessing import Pool
import build, moves
if __name__=='__main__':
    names=sys.argv[1].split(',') if len(sys.argv)>1 else moves.MOVES
    with Pool(8) as p:
        for r in p.imap_unordered(build.build,names): print(r,flush=True)
