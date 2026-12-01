#!/usr/bin/env python3
"""IronFire stacked lockup and wordmark.

Helmet shape is assets/brand/helmet.svg, unchanged. The word is Montserrat
Regular (OFL), outlines converted to paths. Word width matches the helmet.
Gap is 0.22 of the helmet height (about one fifth), matching the approved
generator. Dark backgrounds use a cyan top bar on the F with a soft glow.

Writes:
  assets/brand/ironfire-lockup-{dark,light,transparent-white,transparent-charcoal}.svg
  assets/brand/ironfire-wordmark-{dark,light,transparent-white,transparent-charcoal}.svg
  assets/brand/lockup-dark.svg and lockup-light.svg (the old CHARIOTEER files)
  assets/brand/splash-icon.png (tight dark lockup, transparent around the art)
  src/ui/ironfireWordmark.ts (paths for the header)
"""

from __future__ import annotations

import io
import re
from pathlib import Path

import cairosvg
import numpy as np
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
HELMET_SVG = ROOT / 'assets/brand' / 'helmet.svg'
FONT = ROOT / 'assets/brand' / 'fonts' / 'Montserrat-Regular.ttf'
BRAND = ROOT / 'assets' / 'brand'
WORDMARK_TS = ROOT / 'src' / 'ui' / 'ironfireWordmark.ts'

# Art bounds of the helmet path inside its 724x435 viewBox.
HX0, HX1, HY0, HY1 = 8, 716, 7.6, 427.3
HW = HX1 - HX0
HH = HY1 - HY0
WORD = 'IronFire'
# About one fifth of the helmet height. 0.22 is the approved generator.
GAP_RATIO = 0.22

HELM_D = '#F3F3EE'
HELM_L = '#111111'
BG_DARK = '#0E0E10'
BG_LIGHT = '#F7F5F2'
WORD_DARK = '#FFFFFF'
WORD_LIGHT = '#1C1C1E'
BAR_DARK = '#2FF3E0'
BAR_LIGHT = '#009C8A'


def helmet_path() -> str:
    text = HELMET_SVG.read_text()
    return re.search(r' d="([^"]+)"', text).group(1)


def word_parts():
    font = TTFont(FONT)
    glyphs = font.getGlyphSet()
    cmap = font.getBestCmap()
    metrics = font['hmtx']
    x = 0.0
    parts = []
    for char in WORD:
        name = cmap[ord(char)]
        path_pen = SVGPathPen(glyphs)
        glyphs[name].draw(path_pen)
        bounds_pen = BoundsPen(glyphs)
        glyphs[name].draw(bounds_pen)
        parts.append((char, x, path_pen.getCommands(), bounds_pen.bounds))
        x += metrics[name][0]
    xmin = parts[0][3][0]
    xmax = parts[-1][1] + parts[-1][3][2]
    ymax = max(part[3][3] for part in parts)
    char, _gx, commands, (left, _bottom, right, top) = next(part for part in parts if part[0] == 'F')
    preview = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{left} {-top} {right - left} {top - _bottom}" '
        f'width="{int(right - left)}" height="{int(top - _bottom)}">'
        f'<g transform="scale(1,-1)"><path d="{commands}"/></g></svg>'
    )
    image = np.array(Image.open(io.BytesIO(cairosvg.svg2png(bytestring=preview.encode()))).convert('RGBA'))[..., 3]
    # The middle bar of this F is almost as long as the top bar, so a column
    # at 85% counts both. Use the right-hand end, where only the top bar remains.
    arm = None
    for fraction in (0.96, 0.93, 0.9):
        column = image[:, min(image.shape[1] - 1, int(image.shape[1] * fraction))]
        ink = column > 128
        if ink.any() and int(ink.sum()) < int(image.shape[0] * 0.4):
            arm = int(ink.sum())
            break
    if arm is None:
        raise SystemExit('could not measure the top bar of F')
    return parts, xmin, xmax, ymax, arm


def glow_defs(std_wide: float, std_tight: float) -> str:
    # The filter sits inside the word's scale, so these values are in that
    # user space. On the 1600 lockup they come out to a few pixels of cyan.
    return (
        '<defs><filter id="neon" x="-80%" y="-400%" width="260%" height="900%" color-interpolation-filters="sRGB">'
        f'<feGaussianBlur in="SourceGraphic" stdDeviation="{std_wide}" result="b1"/>'
        f'<feGaussianBlur in="SourceGraphic" stdDeviation="{std_tight}" result="b2"/>'
        '<feMerge><feMergeNode in="b1"/><feMergeNode in="b2"/><feMergeNode in="SourceGraphic"/></feMerge>'
        '</filter></defs>'
    )


def blur_for(word_width: float) -> tuple[float, float]:
    """Match a 4px blur on the lockup, where the word is 1000 units wide."""
    wide = word_width * (4 / 1000)
    return wide, wide * (1.5 / 4)


def word_group(parts, xmin, arm, fill, bar, glow: bool) -> str:
    lines = ['<g>']
    for char, gx, commands, bounds in parts:
        lines.append(f'<path transform="translate({gx},0)" d="{commands}" fill="{fill}"/>')
        if char == 'F':
            left, _bottom, right, top = bounds
            # The top bar of this Regular F is a rectangle. Drawing that
            # rectangle (not a clip of a taller box) lets the glow sit
            # outside the letter instead of being clipped to the outline.
            bar_y = top - arm
            lines.append(
                f'<rect x="{gx + left}" y="{bar_y}" width="{right - left}" height="{arm}" fill="{bar}"/>'
            )
    lines.append('</g>')
    return '\n'.join(lines)


def lockup_svg(parts, xmin, xmax, ymax, arm, background, helmet_fill, word_fill, bar, glow: bool) -> str:
    width = 1600
    height = 1600
    word_width = xmax - xmin
    helmet_scale = 1000 / HW
    word_scale = (HW * helmet_scale) / word_width
    helmet_height = HH * helmet_scale
    word_height = ymax * word_scale
    gap = helmet_height * GAP_RATIO
    top = (height - (helmet_height + gap + word_height)) / 2
    hx = (width - HW * helmet_scale) / 2
    base = top + helmet_height + gap + word_height
    path = helmet_path()
    chunks = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" role="img" aria-label="IronFire">',
    ]
    if glow:
        # Canvas pixels on the 1600 viewBox. A filter inside the flipped word
        # scale does not leave the bar, so the halo is its own rect out here.
        chunks.append(glow_defs(4, 1.5))
    if background:
        chunks.append(f'<rect width="100%" height="100%" fill="{background}"/>')
    chunks.append(
        f'<g fill="{helmet_fill}" transform="translate({hx - HX0 * helmet_scale} {top - HY0 * helmet_scale}) scale({helmet_scale})">'
        f'<path d="{path}"/></g>'
    )
    if glow:
        bar_part = next(part for part in parts if part[0] == 'F')
        _char, gx, _commands, bounds = bar_part
        left, _bottom, right, top_edge = bounds
        cx = (hx - xmin * word_scale) + (gx + left) * word_scale
        cy = base - top_edge * word_scale
        cw = (right - left) * word_scale
        ch = arm * word_scale
        chunks.append(f'<rect filter="url(#neon)" x="{cx}" y="{cy}" width="{cw}" height="{ch}" fill="{bar}"/>')
    chunks.append(
        f'<g transform="translate({hx - xmin * word_scale} {base}) scale({word_scale} {-word_scale})">'
    )
    chunks.append(word_group(parts, xmin, arm, word_fill, bar, False))
    chunks.append('</g></svg>')
    return '\n'.join(chunks)


def wordmark_svg(parts, xmin, xmax, ymax, arm, background, word_fill, bar, glow: bool) -> str:
    word_width = xmax - xmin
    ymin = min(part[3][1] for part in parts)
    wide, tight = blur_for(word_width)
    pad = max(8, int(wide))
    box_w = word_width + pad * 2
    box_h = (ymax - ymin) + pad * 2
    chunks = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-pad} {-pad} {box_w} {box_h}" '
        f'width="{box_w}" height="{box_h}" role="img" aria-label="IronFire">',
    ]
    if glow:
        chunks.append(glow_defs(wide, tight))
    if background:
        chunks.append(f'<rect x="{-pad}" y="{-pad}" width="{box_w}" height="{box_h}" fill="{background}"/>')
    if glow:
        bar_part = next(part for part in parts if part[0] == 'F')
        _char, gx, _commands, bounds = bar_part
        left, _bottom, right, top_edge = bounds
        chunks.append(
            f'<rect filter="url(#neon)" x="{gx + left - xmin}" y="{ymax - top_edge}" '
            f'width="{right - left}" height="{arm}" fill="{bar}"/>'
        )
    chunks.append(f'<g transform="translate({-xmin} {ymax}) scale(1 -1)">')
    chunks.append(word_group(parts, xmin, arm, word_fill, bar, False))
    chunks.append('</g></svg>')
    return '\n'.join(chunks)


def write_ts(parts, xmin, xmax, ymax, arm) -> None:
    """Header paths. Y-down, origin at the tight word bounds, so height is the cap."""
    word_width = xmax - xmin
    ymin = min(part[3][1] for part in parts)
    pad = 8
    letters = []
    bar = None
    for char, gx, commands, bounds in parts:
        letters.append(f"  {{ char: {char!r}, d: {commands!r}, x: {gx} }},")
        if char == 'F':
            left, _bottom, right, top = bounds
            bar = (left, top, right, gx)
    left, top, right, gx = bar
    body = f'''/** Generated by scripts/render-ironfire-lockup.py. Montserrat Regular paths. Do not edit by hand. */

export const IRONFIRE_WORDMARK_VIEWBOX = '{-pad} {-pad} {word_width + pad * 2} {(ymax - ymin) + pad * 2}';
export const IRONFIRE_WORDMARK_ASPECT = {(word_width + pad * 2)} / {(ymax - ymin) + pad * 2};

/** Font space, y-up, then flipped into the viewBox. */
export const IRONFIRE_WORDMARK_TRANSFORM = 'translate({-xmin} {ymax}) scale(1 -1)';

export const IRONFIRE_WORDMARK_LETTERS: readonly {{ char: string; d: string; x: number }}[] = [
{chr(10).join(letters)}
];

/** Top bar of the F, in font space (y-up), inside IRONFIRE_WORDMARK_TRANSFORM. */
export const IRONFIRE_F_BAR = {{
  x: {gx + left},
  y: {top - arm},
  width: {right - left},
  height: {arm},
}};

/** Same bar in the y-down viewBox, so a blur filter is not inside the flip. */
export const IRONFIRE_F_BAR_VIEW = {{
  x: {gx + left - xmin},
  y: {ymax - top},
  width: {right - left},
  height: {arm},
}};
export const IRONFIRE_F_GLOW = {word_width * (4 / 1000)};

export const IRONFIRE_WORDMARK_DARK = {{ word: '{WORD_DARK}', bar: '{BAR_DARK}', glow: true }} as const;
export const IRONFIRE_WORDMARK_LIGHT = {{ word: '{WORD_LIGHT}', bar: '{BAR_LIGHT}', glow: false }} as const;
'''
    WORDMARK_TS.write_text(body)


def tight_png(svg: str, destination: Path) -> None:
    """Rasterise the transparent lockup and crop to the art, glow included.

    resvg draws the F-bar blur. Cairo leaves that filter out.
    """
    import subprocess
    import tempfile

    with tempfile.NamedTemporaryFile(suffix='.svg') as handle:
        handle.write(svg.encode())
        handle.flush()
        script = (
            "const {Resvg}=require('@resvg/resvg-js');"
            "const {readFileSync,writeFileSync}=require('fs');"
            f"const svg=readFileSync({handle.name!r});"
            "const png=new Resvg(svg,{fitTo:{mode:'width',value:1600}}).render().asPng();"
            "writeFileSync('/tmp/ironfire-splash-raw.png', png);"
        )
        subprocess.run(['node', '-e', script], check=True, cwd=ROOT)
    image = Image.open('/tmp/ironfire-splash-raw.png').convert('RGBA')
    alpha = image.getchannel('A')
    bbox = alpha.getbbox()
    if bbox is None:
        raise SystemExit('lockup raster is empty')
    pad = 28
    left = max(0, bbox[0] - pad)
    top = max(0, bbox[1] - pad)
    right = min(image.width, bbox[2] + pad)
    bottom = min(image.height, bbox[3] + pad)
    cropped = image.crop((left, top, right, bottom))
    cropped.save(destination)
    print(f'splash {cropped.size[0]}x{cropped.size[1]}')


def main() -> None:
    parts, xmin, xmax, ymax, arm = word_parts()
    variants = {
        'dark': (BG_DARK, HELM_D, WORD_DARK, BAR_DARK, True),
        'light': (BG_LIGHT, HELM_L, WORD_LIGHT, BAR_LIGHT, False),
        'transparent-white': (None, HELM_D, WORD_DARK, BAR_DARK, True),
        'transparent-charcoal': (None, HELM_L, WORD_LIGHT, BAR_LIGHT, False),
    }
    for name, (background, helmet_fill, word_fill, bar, glow) in variants.items():
        lockup = lockup_svg(parts, xmin, xmax, ymax, arm, background, helmet_fill, word_fill, bar, glow)
        wordmark = wordmark_svg(parts, xmin, xmax, ymax, arm, background, word_fill, bar, glow)
        (BRAND / f'ironfire-lockup-{name}.svg').write_text(lockup)
        (BRAND / f'ironfire-wordmark-{name}.svg').write_text(wordmark)
        if name == 'dark':
            (BRAND / 'lockup-dark.svg').write_text(lockup)
        if name == 'transparent-white':
            tight_png(lockup, BRAND / 'splash-icon.png')
        if name == 'light':
            (BRAND / 'lockup-light.svg').write_text(lockup)
    write_ts(parts, xmin, xmax, ymax, arm)
    print(f'word {xmax - xmin:.1f} x {ymax:.1f}  F arm {arm}')


if __name__ == '__main__':
    main()
