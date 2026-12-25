"""Local asset library. A layer names a file by its content digest, so a revision always finds the same bytes."""
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
import wave
import xml.etree.ElementTree as XML
from PIL import Image
from . import align,rigs
from .core import RIGGED,ROLES,Graphic,Model,database,folder,publish
from .vector import raster

LIMIT=200*1024*1024
SUFFIX={'.svg':'svg','.png':'png','.glb':'glb','.vrm':'glb',**dict.fromkeys(['.wav','.mp3','.m4a','.aac','.aif','.aiff','.flac','.ogg'],'wav')}
RATE=48000
MATCH=3.65  # Right texts gave at most 3.6 in tests, even over music. Wrong ones gave 3.7 or more, but less in a noisy recording.
LONGEST=6000

def check_svg(path):
    """Accept drawings only. Reject anything that could run or load another file."""
    text=path.read_text(encoding='utf-8')
    if re.search(r'<!(DOCTYPE|ENTITY)',text,re.I):
        raise ValueError('Remove the DOCTYPE from this SVG before importing it')
    try:
        root=XML.fromstring(text)
    except XML.ParseError as error:
        raise ValueError(f'This is not a readable SVG: {error}')
    for item in root.iter():
        name=str(item.tag).rsplit('}',1)[-1].lower()
        if name in ('script','foreignobject'):
            raise ValueError(f'SVG files with a {name} element are not accepted')
        for key,value in item.attrib.items():
            key=key.rsplit('}',1)[-1].lower()
            if key.startswith('on') or key=='href' and not value.startswith(('#','data:image/')):
                raise ValueError(f'SVG files may not use {key}="{value[:40]}"')
            check_css(value)
        check_css(item.text or '')
    if not str(root.tag).endswith('svg'):
        raise ValueError('The outer element must be svg')
    box=(root.get('viewBox') or '').replace(',',' ').split()
    try:
        width,height=(float(v) for v in box[2:4]) if len(box)==4 else (float(re.sub('px$','',root.get(k,''))) for k in ('width','height'))
    except ValueError:
        raise ValueError('The SVG needs a viewBox, or a width and height in pixels')
    if not (0<width<=8192 and 0<height<=8192):
        raise ValueError('The SVG must be 1 to 8192 units on each side')
    raster(text,64,max(1,round(64*height/width)))
    return {'width':width,'height':height}

def check_css(text):
    if re.search(r'@import|url\(\s*[\'"]?(?!#|data:image/)',text,re.I):
        raise ValueError('SVG styles may not load outside files')

def check_png(path):
    try:
        with Image.open(path) as image:
            if image.format!='PNG' or max(image.size)>8192:
                raise ValueError('Expected a PNG of at most 8192 pixels on each side')
            image.load()
            return {'width':image.width,'height':image.height}
    except (OSError,SyntaxError) as error:
        raise ValueError(f'This is not a readable PNG: {error}')

def check_glb(path):
    """One self-contained binary glTF. Blender opens it later in a process that runs no embedded scripts."""
    data=path.read_bytes()
    if data[:4]!=b'glTF' or int.from_bytes(data[4:8],'little')!=2 or data[16:20]!=b'JSON':
        raise ValueError('Expected a binary glTF 2.0 file')
    try:
        body=json.loads(data[20:20+int.from_bytes(data[12:16],'little')])
    except ValueError:
        raise ValueError('This glTF file is damaged')
    for item in [*body.get('buffers',[]),*body.get('images',[])]:
        if not item.get('uri','data:').startswith('data:'):
            raise ValueError(f'The model links to {item["uri"][:60]}. Export it with everything embedded')
    if not body.get('meshes'):
        raise ValueError('The model has no meshes')
    return {'meshes':len(body['meshes']),'materials':len(body.get('materials',[])),'skins':len(body.get('skins',[]))}

def convert_sound(source,target):
    """Store all sound as 48 kHz 16-bit WAV, so frame to sample conversion happens once."""
    from .export import ffmpeg
    done=subprocess.run([ffmpeg(),'-v','error','-nostdin','-protocol_whitelist','file','-i',str(source),'-vn','-ac','2' if channels(source)>1 else '1',
                         '-ar',str(RATE),'-c:a','pcm_s16le','-map_metadata','-1','-fflags','+bitexact','-flags:a','+bitexact','-y',str(target)],
                        capture_output=True,text=True)
    if done.returncode:
        raise ValueError(f'FFmpeg cannot read this sound: {done.stderr.strip()[-300:]}')
    with wave.open(str(target)) as sound:
        if not sound.getnframes():
            raise ValueError('This sound is empty')
        return {'samples':sound.getnframes(),'channels':sound.getnchannels(),'seconds':round(sound.getnframes()/RATE,3)}

def channels(source):
    probe=subprocess.run(['ffprobe','-v','error','-select_streams','a:0','-show_entries','stream=channels','-of','csv=p=0',str(source)],
                         capture_output=True,text=True)
    return int(re.sub(r'\D','',probe.stdout.split('\n')[0]) or 1)

def bring(path,name=None,allowed='unspecified',source=None,words=None):
    """Copy a file into the library after checking it. The same bytes always give the same ID.
    words is the text spoken in a sound, which lets a mouth follow it."""
    path=Path(path).expanduser()
    if not path.is_file():
        raise ValueError(f'No file at {path}')
    kind=SUFFIX.get(path.suffix.lower())
    if not kind:
        raise ValueError(f'Cannot import {path.suffix or "a file without a suffix"}. Use {", ".join(sorted(SUFFIX))}')
    if words and kind!='wav': raise ValueError('Only a sound has words')
    if path.stat().st_size>LIMIT:
        raise ValueError(f'The file is over {LIMIT//1024**2} MB')
    with tempfile.TemporaryDirectory() as tmp:
        ready=path
        if kind=='wav':
            ready=Path(tmp)/'sound.wav'
            detail=convert_sound(path,ready)
        else:
            detail={'svg':check_svg,'png':check_png,'glb':check_glb}[kind](path)
        data=ready.read_bytes()
        if words: data,detail=timed(ready,words,detail)
    return keep(data,kind,name or path.stem,source or str(path),allowed,detail)

def timed(path,text,detail):
    """The bytes of a sound with the time of every word in it. fit above MATCH means the text is probably not what is said."""
    times=align.align(path,text.strip())
    return align.engrave(Path(path).read_bytes(),times),{**detail,'words':times['text'],'fit':times['fit']}

def keep(data,kind,name,source,allowed,detail):
    key=hashlib.sha256(data).hexdigest()[:24]
    target=folder('assets')/f'{key}.{kind}'
    if not target.is_file():
        publish(target,data)
    with database() as db:
        db.execute('INSERT INTO assets VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,allowed=excluded.allowed',
                   (key,name[:80],kind,source,allowed[:200],json.dumps(detail),time.time()))
    return find(key)

def speak(text,voice='Samantha',name=None):
    """Record a line with a voice installed on this Mac. Nothing leaves the machine."""
    if sys.platform!='darwin' or not shutil.which('say'):
        raise ValueError('Speech needs the macOS say command. Import a recording instead')
    if not text.strip() or len(text)>1000:
        raise ValueError('Speech takes 1 to 1000 characters')
    listed=subprocess.run(['say','-v','?'],capture_output=True,text=True).stdout
    voices={re.split(r'\s{2,}|\s+[a-z]{2,3}_',line)[0].strip() for line in listed.splitlines() if line.strip()}
    if voice not in voices and not any(v.startswith(f'{voice} (') for v in voices):
        raise ValueError(f'No voice {voice}. Installed voices include {", ".join(sorted(voices)[:40])}')
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/'speech.wav'
        # The text goes through stdin, so a leading dash cannot become an option.
        done=subprocess.run(['say','-v',voice,'-o',str(path),'--file-format=WAVE',f'--data-format=LEI16@{RATE}','-f','-'],
                            input=text,capture_output=True,text=True)
        if done.returncode or not path.is_file():
            raise ValueError(f'Speech failed: {done.stderr.strip()[-200:]}')
        note=(name or text[:40],'macOS system voice. Apple licenses these for personal, non-commercial use',f'say: {voice}')
        try: item=bring(path,*note,words=text)
        except ValueError: return bring(path,*note)  # In other languages the mouth follows the loudness.
        return item if item['match']=='good' else bring(path,*note)

def match(asset,text=None):
    """Find when each word is spoken, so a mouth can form it. Returns a new asset with the same sound, because an asset never
    changes. Without a text it reports the words that are already known."""
    item=find(asset)
    if item['kind']!='wav': raise ValueError('Only a sound has words')
    if text is not None:
        if not text.strip() or len(text)>LONGEST: raise ValueError(f'The words take 1 to {LONGEST} characters')
        if item['seconds']>300: raise ValueError('This sound is longer than 5 minutes. Split it first')
        data,detail=timed(locate(asset,'wav'),text,{key:item[key] for key in ('samples','channels','seconds')})
        item=keep(data,'wav',item['name'],item['source'],item['allowed'],detail)
    times=align.times(locate(item['asset'],'wav'))
    if not times: raise ValueError('Nobody has told what is said in this sound yet. Pass its text')
    return {**item,'times':times['words']}

def describe(row):
    item={'asset':row['id'],'name':row['name'],'kind':row['kind'],'source':row['source'],'allowed':row['allowed'],**json.loads(row['detail'])}
    if 'fit' in item: item['match']='good' if item['fit']<=MATCH else 'poor. Check that the text is exactly what is said, without music over it'
    if item.get('skins') and (folder('assets')/f'{row["id"]}.glb').is_file():
        rig=rigs.read(row['id'])
        item['character']='ready to perform' if rig['ready'] else f'cannot perform. The model {rig["why"]}'
        if rig['ready']: item['speaks']='open' in rig['stage']['face']
        if rig.get('kit'): item['lips']=rig['kit'][0]
    return item

def find(key):
    with database() as db:
        row=db.execute('SELECT * FROM assets WHERE id=?',(key,)).fetchone()
    if not row:
        raise ValueError(f'No asset {key} in this workspace. Import it first')
    return describe(row)

def skeleton(asset,bones=None):
    """Which bone of an imported character is which limb, and whether it can perform."""
    if find(asset)['kind']!='glb': raise ValueError('Only an imported 3D model can have a skeleton')
    rig=rigs.read(asset,tuple(sorted((bones or {}).items())))
    return {**{key:rig[key] for key in ('ready','why','bones','missing','names')},'roles':ROLES,
            **({'step_in_body_heights':rig['build'].stride,'face':rig['stage']['face'],
               'lips':'every word' if rig['kit'] else 'open and close only' if 'open' in rig['stage']['face'] else 'none'} if rig['ready'] else {})}

def library():
    with database() as db:
        return [describe(row) for row in db.execute('SELECT * FROM assets ORDER BY added DESC').fetchall()]

def locate(key,kind):
    path=folder('assets')/f'{key}.{kind}'
    if not path.is_file():
        raise ValueError(f'The file for asset {key} is missing from {path.parent}')
    return str(path)

def verify(doc):
    """Report a missing or mismatched asset before a revision is saved, not in the middle of a render."""
    wanted=[]
    for shot,_,_ in doc.spans():
        wanted+=[(layer.id,layer.asset,('svg','png')) for layer in shot.layers if isinstance(layer,Graphic)]
        wanted+=[(layer.id,layer.asset,('glb',)) for layer in shot.layers if isinstance(layer,Model) and len(layer.asset)==24]
        wanted+=[(cue.id,cue.asset,('wav',)) for cue in shot.audio]
    for owner,key,kinds in wanted:
        item=find(key)
        if item['kind'] not in kinds:
            raise ValueError(f'{owner} needs {" or ".join(kinds)}, but asset {key} is {item["kind"]}')
        locate(key,item['kind'])
    for shot,_,_ in doc.spans():
        for layer in shot.layers:
            if isinstance(layer,Model) and layer.asset not in ('lens',*RIGGED): check_character(layer)

def check_character(layer):
    """An imported character must have the limbs its actions move."""
    if not (layer.actions or layer.speech or layer.bones): return
    rig=rigs.read(layer.asset,tuple(sorted(layer.bones.items())))
    lost=[name for name in layer.bones.values() if name not in rig['names']]
    if lost: raise ValueError(f'The model of {layer.id} has no bone called {", ".join(lost)}')
    if not (layer.actions or layer.speech): return  # Limbs can be named one at a time.
    if not rig['ready']:
        hint=f'. Name them in bones. The file has {", ".join(rig["names"][:60])}' if rig['missing'] else ''
        raise ValueError(f'{layer.id} cannot perform, because its model {rig["why"]}{hint}')
    if layer.speech and 'open' not in rig['stage']['face']:
        raise ValueError(f'{layer.id} cannot speak, because its model has no shape that opens the mouth')
    for action in layer.actions:
        try: action.check_length(rig['build'])
        except ValueError as error: raise ValueError(f'{layer.id} at frame {action.start}: {error}')
