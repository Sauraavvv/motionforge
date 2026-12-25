"""Titles and imported artwork as SVG, rasterized by resvg. It runs no scripts and loads no outside files."""
from functools import lru_cache
from io import BytesIO
import json
from pathlib import Path
from xml.sax.saxutils import escape
from PIL import Image
import resvg_py

FONTS=sorted(str(path) for path in (Path(__file__).parent/'fonts').glob('*.ttf'))
FAMILY="Inter, 'Noto Sans Devanagari'"
CAPITAL=.727  # Inter's cap height. Centering on it keeps descenders from shifting a title.

@lru_cache(maxsize=1)
def coverage():
    """Characters the bundled fonts can draw, from a list written when the fonts were added."""
    ranges=json.loads((Path(__file__).parent/'fonts'/'coverage.json').read_text(encoding='utf-8'))
    return {code for first,last in ranges for code in range(first,last+1)}

def unsupported(text):
    return sorted({ch for ch in text if ord(ch) not in coverage()})

def raster(svg,width,height):
    data=bytes(resvg_py.svg_to_bytes(svg_string=svg,width=width,height=height,font_files=FONTS,skip_system_fonts=True))
    return Image.open(BytesIO(data)).convert('RGBA')

@lru_cache(maxsize=16)
def title(text,size,weight,align,color,x,y,width,height):
    """The whole canvas with one line of text on it, at output size."""
    anchor={'left':'start','center':'middle','right':'end'}[align]
    canvas='720 1280' if height>width else '1280 720'
    return raster(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {canvas}"><text x="{x}" y="{y+size*CAPITAL/2}" '
                  f'font-family="{FAMILY}" font-size="{size}" font-weight="{700 if weight=="bold" else 400}" '
                  f'text-anchor="{anchor}" fill="{color}" xml:space="preserve">{escape(text)}</text></svg>',width,height)

@lru_cache(maxsize=8)
def artwork(path,kind,width,height):
    if kind=='png':
        return Image.open(path).convert('RGBA').resize((width,height),Image.Resampling.LANCZOS)
    return raster(Path(path).read_text(encoding='utf-8'),width,height)

def fade(sheet,opacity):
    if opacity>=1: return sheet
    sheet=sheet.copy()
    sheet.putalpha(sheet.getchannel('A').point(lambda a:round(a*opacity)))
    return sheet

def graphic(path,kind,natural,scale,yaw,x,y,width,height):
    """Artwork centered on a canvas point, at output size."""
    unit=min(width,height)/720
    w,h=(max(1,min(4096,round(side*scale*unit))) for side in natural)
    art=artwork(path,kind,w,h)
    if yaw%360:
        art=art.rotate(-yaw,Image.Resampling.BICUBIC,expand=True)
    # The affine transform keeps slow moves smooth. Pasting would snap them to whole pixels.
    left,top=x*unit-art.width/2,y*unit-art.height/2
    return art.transform((width,height),Image.Transform.AFFINE,(1,0,-left,0,1,-top),Image.Resampling.BILINEAR)
