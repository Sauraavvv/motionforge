"""Build a portrait reel from three templates: balloon, product, character. They crossfade under one piece of music.

.venv/bin/python examples/reel.py
.venv/bin/python examples/reel.py my_reel
The music is written by this script, so it is free to use. The product and the character need Blender."""
from array import array
from math import exp,pi,sin
from operator import add
from pathlib import Path
import sys
import tempfile
import wave
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from pydantic import TypeAdapter
from motionforge import assets,edit,quality,templates

RATE=48000
BEAT=round(RATE*.625)  # 96 beats per minute.
CHORDS=[(48,64,67,72),(45,60,64,69),(41,60,65,69),(43,59,62,67)]  # C, A minor, F, G as MIDI notes. The first is the bass.

def note(midi,seconds,warmth):
    """A soft struck tone: a few harmonics that die away, the high ones first."""
    pitch=440*2**((midi-69)/12)
    return [min(1,i/240)*sum(exp(-i/RATE*(1.6+1.5*k))/k**warmth*sin(2*pi*pitch*k*i/RATE) for k in (1,2,3)) for i in range(round(seconds*RATE))]

def music(seconds):
    """Four bars that repeat: a bass note on every bar and a rising figure of eighth notes over it."""
    total=round(seconds*RATE)
    data,known=array('d',bytes(8*(total+4*RATE))),{}
    def play(midi,at,length,level,warmth):
        tone=known.get((midi,length)) or known.setdefault((midi,length),note(midi,length,warmth))
        data[at:at+len(tone)]=array('d',map(add,data[at:at+len(tone)],(level*v for v in tone)))
    for bar in range(total//(4*BEAT)+1):
        bass,*upper=CHORDS[bar%4]
        play(bass,bar*4*BEAT,2.4,.30,1.2)
        for step,midi in enumerate((*upper,upper[1]+12,upper[2],upper[1],upper[2],upper[0])):
            at=bar*4*BEAT+step*BEAT//2
            if at<total: play(midi,at,1.4,.17 if step%2 else .21,1.9)
    top=max(map(abs,data[:total]))
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/'music.wav'
        with wave.open(str(path),'wb') as sound:
            sound.setparams((1,2,RATE,0,'NONE',''))
            sound.writeframes(array('h',(round(23000*v/top) for v in data[:total])).tobytes())
        return assets.bring(path,'reel music','original',source='examples/reel.py')['asset']

def main(project='reel'):
    rev=templates.create('dawn',project,'portrait')
    operations=[{'op':'set_output','resolution':1080}]
    for name in ('lens','walk'):
        operations+=[{'op':'add_shot','shot':name,'scene':templates.scene(name)},*({**op,'shot':name} for op in templates.upright(name)),
                     {'op':'set_crossfade','shot':name,'frames':18}]
    # It starts in the first shot and runs on to the end of the project, where it fades.
    operations+=[{'op':'set_audio','shot':'main','cue':{'id':'music','asset':music(18),'gain':3,'fade_in':6,'fade_out':36,'runs_on':True}}]
    rev=edit.patch(rev,TypeAdapter(edit.Operations).validate_python(operations))['revision']
    print(f'Project {project} is at revision {rev}')
    for item in quality.inspect(rev)['findings']: print(f'{item["time"]} {item["text"]}')
    print(f'Render it with: .venv/bin/python -m motionforge submit {rev}')
    return rev

if __name__=='__main__':
    main(*sys.argv[1:2])
