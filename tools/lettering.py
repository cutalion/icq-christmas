"""Recreate the four non-English captions with FontTools and uharfbuzz.
Pass the path to google/fonts/ofl/lobster/Lobster-Regular.ttf.
Only paths for the four captions are needed at runtime.
"""
from pathlib import Path
import sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen
import uharfbuzz as hb

typeface = Path(sys.argv[1])
font = TTFont(typeface)
hbfont = hb.Font(hb.Face(typeface.read_bytes()))
glyphs = font.getGlyphSet()
shapes = []
for key, text in [('ru16','Нажми на оленя!'), ('ru29','С Рождеством!'),
                  ('es16','¡Toca un reno!'), ('es29','¡Feliz Navidad!')]:
    buffer = hb.Buffer()
    buffer.add_str(text)
    buffer.guess_segment_properties()
    hb.shape(hbfont, buffer)
    pen = SVGPathPen(glyphs)
    bounds = BoundsPen(glyphs)
    x = 0
    for info, pos in zip(buffer.glyph_infos, buffer.glyph_positions):
        assert info.codepoint > 0
        glyph = glyphs[font.getGlyphName(info.codepoint)]
        tr = (1,0,0,-1, x+pos.x_offset, -pos.y_offset)
        glyph.draw(TransformPen(pen,tr))
        glyph.draw(TransformPen(bounds,tr))
        x += pos.x_advance
    xmin,ymin,xmax,ymax = bounds.bounds
    scale = min(265/(xmax-xmin),37/(ymax-ymin))
    dx = -(xmin+xmax)*scale/2
    dy = -(ymin+ymax)*scale/2
    shapes.append(f'<path id="letters-{key}" d="{pen.getCommands()}" transform="translate({dx:.4f} {dy:.4f}) scale({scale:.9f})" fill-rule="nonzero"/>')
    shapes.append(f'<g id="{key}" aria-label="{text}" stroke-linejoin="round"><use href="#letters-{key}" transform="translate(2.8 4.5)" fill="#101c3f" stroke="#101c3f" stroke-width="{4.5/scale:.2f}" opacity=".53"/><use href="#letters-{key}" fill="white" stroke="white" stroke-width="{4.4/scale:.2f}"/><use href="#letters-{key}" fill="#c00"/></g>')
    print(key,text, round((xmax-xmin)*scale,2))
out = Path(__file__).resolve().parent.parent/'assets/lettering.svg'
out.write_text('<defs>\n'+'\n'.join(shapes)+'\n</defs>\n',encoding='utf8')
