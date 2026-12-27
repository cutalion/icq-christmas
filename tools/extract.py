"""Convert the supplied ICQ card to SVG, keyframes and tightly trimmed PCM clips.

Run once with FFDec 26.6.0 and ffmpeg. No ActionScript or SWF parser is shipped
to the browser. The checked-in assets can also be used without these tools.
"""
import argparse
import json
from pathlib import Path
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'assets'
IDENTITY = (1, 0, 0, 1, 0, 0)
CHANNELS = ('red', 'green', 'blue')
DYNAMIC = {66, 70, 72, 107, 139, 179, 180, 212, 265, 303, 312, 347, 461}
# Stop at Merry Christmas, before both historical promotions. Drop the unused
# stretches after the last playable frame of each character's animation.
LAST = {66:67, 107:92, 139:94, 180:89, 212:111, 265:97, 347:98, 461:122}
# Buttons with hit areas only. Their art comes from the surrounding timeline.
HITS = {74,108,140,181,213,266,313,348}


def number(value):
    value = round(value, 7)
    return int(value) if int(value) == value else value


def matrix(item, field='matrix'):
    node = item.find(field)
    if node is None:
        return IDENTITY
    return tuple(number(float(node.get(key, default))) for key, default in
                 [('scaleX',1),('rotateSkew0',0),('rotateSkew1',0),('scaleY',1)]) + (
        number(int(node.get('translateX',0))/20), number(int(node.get('translateY',0))/20))


def transform(m):
    if m == IDENTITY:
        return ''
    op = (f'translate({m[4]} {m[5]})' if m[:4] == IDENTITY[:4]
          else 'matrix(' + ' '.join(map(str, m)) + ')')
    return f' transform="{op}"'


def rgb(item):
    return '#' + ''.join(f'{int(item.get(c)):02x}' for c in CHANNELS)


def glyph_path(record):
    # SWF font glyphs use a 1024-unit em. Preserve their quadratic curves.
    parts = []
    for entry in record.find('shapeRecords'):
        kind = entry.get('type')
        if kind == 'StyleChangeRecord' and entry.get('stateMoveTo') == 'true':
            parts.append('M' + entry.get('moveDeltaX') + ' ' + entry.get('moveDeltaY'))
        elif kind == 'StraightEdgeRecord':
            parts.append('l' + entry.get('deltaX','0') + ' ' + entry.get('deltaY','0'))
        elif kind == 'CurvedEdgeRecord':
            x, y = int(entry.get('controlDeltaX')), int(entry.get('controlDeltaY'))
            ex, ey = x + int(entry.get('anchorDeltaX')), y + int(entry.get('anchorDeltaY'))
            parts.append(f'q{x} {y} {ex} {ey}')
        elif kind == 'EndShapeRecord':
            break
    return ''.join(parts)


def text_svg(item, fonts, used):
    chunks = []
    x = y = 0
    for record in item.find('textRecords'):
        if 'fontId' in record.attrib:
            font = record.get('fontId')
            scale = number(int(record.get('textHeight')) / (20 * 1024))
        if record.find('textColor') is not None:
            color = rgb(record.find('textColor'))
        x = int(record.get('xOffset', x))
        y = int(record.get('yOffset', y))
        for glyph in record.find('glyphEntries'):
            index = int(glyph.get('glyphIndex'))
            key = f'f{font}-{index}'
            path = fonts[font][index]
            if path:
                used[key] = f'<path id="{key}" d="{path}"/>'
                chunks.append(f'<use href="#{key}" fill="{color}" '
                              f'transform="translate({number(x/20)} {number(y/20)}) scale({scale})"/>')
            x += int(glyph.get('glyphAdvance'))
    return ''.join(chunks)


def shape_svg(filename):
    chunks = []
    for node in ET.parse(filename).getroot().iter():
        if not node.tag.endswith('}path') or 'fill:url' in node.get('style',''):
            continue
        # Ignore the outer, bounding-box translation FFDec adds to each SVG.
        path = re.sub(r'\.0(?=[ A-Z]|$)', '', node.get('d'))
        path = re.sub(r'(?<=[MLQZ]) | (?=[MLQZ-])', '', path)
        attrs = f'd="{path}"'
        for prop in ('fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity'):
            val = node.get(prop)
            if val is None or (prop, val) in [('stroke', 'none'), ('stroke-width', '1.0')]:
                continue
            attrs += f' {prop}="{val}"'
        chunks.append('<path ' + attrs + '/>')
    return ''.join(chunks)


def static_svg(records):
    layers = {}
    for child in records:
        if child.get('type') == 'PlaceObject2Tag':
            m = matrix(child)
            depth = int(child.get('depth'))
        else:
            continue
        shape = int(child.get('characterId'))
        assert shape not in DYNAMIC
        layers[depth] = f'<use href="#s{shape}"{transform(m)}/>'
    return ''.join(layers[d] for d in sorted(layers))


def color_adjust(node):
    if node is None:
        return None
    mult = [int(node.get(c+'MultTerm', 256)) for c in CHANNELS]
    add = [int(node.get(c+'AddTerm', 0)) for c in CHANNELS]
    opacity = int(node.get('alphaMultTerm', 256))
    assert len(set(mult)) == 1
    if mult[0] == 256 and add == [0,0,0]:
        return 0 if opacity == 256 else [opacity]
    return [opacity, mult[0], *add]


def sound_event(tag):
    info = tag.find('soundInfo')
    event = {'id': int(tag.get('soundId'))}
    for key in ('inPoint','outPoint'):
        if key in info.attrib:
            event[key] = int(info.get(key)) / 44100
    env = info.find('envelopeRecords')
    if env is not None:
        assert len(env) == 1
        event['level'] = (int(env[0].get('leftLevel')) + int(env[0].get('rightLevel'))) / 65536
    return event


def timeline(item):
    key = int(item.get('spriteId'))
    end = LAST.get(key, int(item.get('frameCount')))
    timeline = {'length': end, 'labels': {}, 'changes': {}, 'sounds': {}}
    frame = 1
    for child in item.find('subTags'):
        if frame > end:
            break
        kind = child.get('type')
        if kind == 'ShowFrameTag':
            frame += 1
        elif kind == 'FrameLabelTag':
            timeline['labels'][child.get('name')] = frame
        elif kind == 'StartSoundTag':
            timeline['sounds'][frame] = sound_event(child)
        elif kind == 'RemoveObject2Tag':
            timeline['changes'].setdefault(frame, []).append([int(child.get('depth'))])
        elif kind == 'PlaceObject2Tag':
            symbol = int(child.get('characterId',0))
            if symbol in HITS:
                timeline['hit'] = matrix(child)
                continue
            change = [int(child.get('depth')), symbol]
            change.append(matrix(child) if child.find('matrix') is not None else None)
            adjust = color_adjust(child.find('colorTransform'))
            if adjust is not None:
                change.append(adjust)
            timeline['changes'].setdefault(frame, []).append(change)
    assert frame == end + 1
    return timeline


def sound_data(tag):
    assert int(tag.get('soundFormat')) == 2 and tag.get('soundType') == 'false'
    data = bytes.fromhex(tag.get('soundData'))
    rate = [5512,11025,22050,44100][int(tag.get('soundRate'))]
    # The signed first two bytes specify the MP3 encoder delay in samples.
    delay = int.from_bytes(data[:2], 'little', signed=True)
    total = int(tag.get('soundSampleCount'))
    result = subprocess.run(['ffmpeg','-v','error','-f','mp3','-i','pipe:0',
                             '-f','s16le','pipe:1'], input=data[2:],
                            stdout=subprocess.PIPE, check=True)
    assert delay >= 0 and len(result.stdout) >= (delay + total) * 2
    return rate, result.stdout[delay*2:(delay+total)*2]


def export_files(ffdec, swf, folder):
    for args in (['-swf2xml',swf,folder/'game.xml'],
                 ['-export','shape',folder/'export'/'shapes',swf]):
        subprocess.run(['java','-Djava.awt.headless=true','-jar',ffdec,*args],
                       check=True, stdout=subprocess.DEVNULL)


def convert(folder):
    script = ET.parse(folder/'game.xml').getroot()
    assert script.get('frameRate') == '24.0'
    ASSETS.mkdir(exist_ok=True)
    art, fonts, used_glyphs = {}, {}, {}
    movie = {'actors': [], 'clips': {}, 'samples': {}}
    samples = bytearray()
    for tag in script.find('tags'):
        kind = tag.get('type')
        # Omit the loader, the two ads and their click targets entirely. The
        # flower is part of the roof. The credit is live text in page.html.
        if kind.startswith('Define') and kind != 'DefineSoundTag':
            key = int(next(tag.get(k) for k in
                       ('shapeId','fontID','characterID','buttonId','spriteId') if k in tag.attrib))
            if key != 48 and (key <= 14 or 30 <= key < 66) and key != 7:
                continue
        if kind in ['DefineShapeTag', 'DefineShape2Tag', 'DefineShape3Tag']:
            key = int(tag.get('shapeId'))
            art[key] = shape_svg(folder / f'export/shapes/{key}.svg')
        elif kind == 'DefineFont2Tag':
            fonts[tag.get('fontID')] = [glyph_path(c) for c in tag.find('glyphShapeTable')]
        elif kind == 'DefineTextTag':
            art[int(tag.get('characterID'))] = text_svg(tag, fonts, used_glyphs)
        elif kind == 'DefineSpriteTag':
            key = int(tag.get('spriteId'))
            if key in DYNAMIC:
                movie['clips'][key] = timeline(tag)
            elif tag.get('frameCount') == '1':
                art[key] = static_svg(tag.find('subTags'))
        elif kind == 'PlaceObject2Tag':
            name = tag.get('name','')
            if name == 'santa' or name.startswith('deer'):
                movie['actors'].append([name, int(tag.get('characterId')),matrix(tag)])
        elif kind == 'DefineSoundTag':
            rate, clip = sound_data(tag)
            movie['samples'][tag.get('soundId')] = [len(samples)//2,len(clip)//2,rate]
            samples.extend(clip)
    assert len(movie['actors']) == 9 and len(movie['samples']) == 12
    assert len(movie['clips']) == len(DYNAMIC)
    svg = ['<defs id="art" fill-rule="evenodd" stroke-linecap="round" stroke-linejoin="round">']
    svg.extend(used_glyphs.values())
    svg.extend(f'<g id="s{key}">{content}</g>' for key, content in art.items()
               if content)
    svg.append('</defs>')
    (ASSETS/'art.svg').write_text('\n'.join(svg) + '\n')
    (ASSETS/'scene.json').write_text(json.dumps(movie, separators=(',',':')) + '\n')
    (ASSETS/'audio.pcm').write_bytes(samples)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--swf', type=Path, default=ROOT/'source/original.swf')
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--ffdec', type=Path, help='Path to ffdec.jar')
    source.add_argument('--export-dir', type=Path, help='Existing XML and shape export')
    args = parser.parse_args()
    if args.export_dir:
        convert(args.export_dir)
    else:
        with tempfile.TemporaryDirectory() as tmp:
            export_files(args.ffdec, args.swf, Path(tmp))
            convert(Path(tmp))
    print('Wrote assets to', ASSETS)
