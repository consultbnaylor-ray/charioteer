# Routine figures

Python (cairosvg, PIL, ffmpeg) renderer for every move clip in assets/routines. Same figure as the rest clip:
peach skin, charcoal shirt, black shorts with the orange stripe. 480×480, 24 fps, 144 frames, H.264 Main, yuv420p, silent, seamless loop.
`moves.py` has one pose function per move. `buildall.py` renders the clips. `sheets.py` and `overview.py` make the contact sheets.

## Floor rule and checks
- No shoe (heel, sole or toe) may go below the floor line. `compose()` enforces it per foot: an ankle is raised just
  enough that its shoe's lowest painted point sits on the floor (`shoe_drop`, `FLOOR_TOL` = 1 px into the 5 px bar).
- Feet on their toes (push-ups, planks, lunge back foot) use `*_foot_bend=True`: heel-to-ball tilts, toes flat on the floor.
- `python3 check_floor.py [move,...]` renders every frame of every move and fails (exit 1) listing any clip with any
  pixel of the figure or its kit below the floor bar; 3D bench / floor-fly scenes check shoes, socks and dumbbells against z=0.
- `python3 programme_sheets.py` writes labelled contact sheets of the shipped clips: one per programme plus full-audit pages.
- Heads: every figure uses the canonical `head_art()` (face, brow, eye, nose, mouth, ear, hair). `sign=1` for prone and
  upright figures, `sign=-1` for figures lying face up. `head_over_arm=True` keeps the face readable with arms overhead.
