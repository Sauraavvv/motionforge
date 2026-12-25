"""Build a two-shot cartoon with dialogue: Pip walks in, says hello, then greets us in Hindi in a close-up.

.venv/bin/python examples/hello_pip.py
.venv/bin/python examples/hello_pip.py hello_pip_portrait portrait
It records both lines with voices installed on this Mac. Apple licenses those for personal, non-commercial use."""
from array import array
from math import exp
from pathlib import Path
from random import Random
import sys
import tempfile
import wave
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from pydantic import TypeAdapter
from motionforge import assets,edit,motion,quality
from motionforge.core import Scene,save

def footstep():
    """An original soft step: 90 ms of filtered noise."""
    rng,low,data=Random(5),0,array('h')
    for i in range(4320):
        low+=(rng.uniform(-1,1)-low)*.09
        data.append(round(26000*low*exp(-i/700)*min(1,i/40)))
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/'step.wav'
        with wave.open(str(path),'wb') as sound:
            sound.setparams((1,2,48000,0,'NONE',''))
            sound.writeframes(data.tobytes())
        return assets.bring(path,'footstep','original',source='examples/hello_pip.py')['asset']

def at(value): return [{'frame':0,'value':value}]

def fade(start,end): return [{'frame':start,'value':0},{'frame':end,'value':1}]

def put(shot,node,**values): return [{'op':'set','shot':shot,'node':node,'property':name,'value':value} for name,value in values.items()]

def upright(gap):
    """The same two shots arranged on a 720 x 1280 canvas. Titles stay above the captions that Reels and Shorts add."""
    return [{'op':'set_output','shape':'portrait','resolution':1080},
            *put('arrive','pip',x=360-gap*360*1.35,y=915,scale=1.35),*put('arrive','name',x=360,y=265,size=104),
            *put('namaste','pip',x=360,y=1480,scale=2.5),*put('namaste','caption',x=360,y=310,size=180)]

def main(project='hello_pip',shape='landscape'):
    fps=24
    hello=assets.speak('Hello! I walked all the way here to say hi.','Samantha','Pip hello')
    hindi=assets.speak('नमस्ते! मेरा नाम पिप है।','Lekha','Pip namaste')
    step=footstep()
    gap=1.44 if shape=='landscape' else 1.0  # A narrow picture is crossed in fewer steps.
    walk=[{'clip':'walk','start':0,'end':63,'distance':gap},{'clip':'turn','start':63,'end':77,'to':14}]
    talk=80
    first=talk+round(hello['seconds']*fps)+14
    actions=[*walk,{'clip':'wave','start':talk-2,'end':talk+34}]
    acting=tuple((a['clip'],a['start'],a['end'],a.get('distance'),a.get('to')) for a in actions)
    lands=sorted(a for marks in motion.contacts(acting,80,first).values() for a,_ in marks if a)
    arrive=save(Scene.model_validate({'version':1,'fps':fps,'frames':first,
        'audio':[{'id':'hello','asset':hello['asset'],'at':talk},*({'id':f'step_{i}','asset':step,'at':frame,'gain':-9} for i,frame in enumerate(lands))],
        'layers':[{'id':'sky','kind':'sky','color':'#5AB8C0','tracks':{}},{'id':'hills','kind':'ridge','color':'#639499','tracks':{}},
                  {'id':'meadow','kind':'ground','color':'#8CC084','tracks':{}},
                  {'id':'pip','kind':'puppet','color':'#F0643C','facing':80,'actions':actions,'speech':'hello',
                   'tracks':{'x':at(96),'y':at(634),'scale':at(1.12)}},
                  {'id':'name','kind':'title','text':'Pip says hi','size':70,'color':'#17303A','tracks':{'x':at(930),'y':at(120),'opacity':fade(66,80)}}]}))
    second=round(hindi['seconds']*fps)+26
    greet=save(Scene.model_validate({'version':1,'fps':fps,'frames':second,'audio':[{'id':'namaste','asset':hindi['asset'],'at':8}],
        'layers':[{'id':'paper','kind':'backdrop','color':'#F2B872','tracks':{}},
                  {'id':'pip','kind':'puppet','color':'#F0643C','facing':14,'speech':'namaste','actions':[{'clip':'nod','start':8,'end':34}],
                   'tracks':{'x':at(420),'y':at(985),'scale':at(2.3)}},
                  {'id':'caption','kind':'title','text':'नमस्ते!','size':150,'color':'#2A3350','tracks':{'x':at(930),'y':at(330),'opacity':fade(6,14)}}]}))
    rev=edit.migrate(arrive,project,'arrive')
    more=TypeAdapter(edit.Operations).validate_python([{'op':'add_shot','shot':'namaste','scene':greet},*(upright(gap) if shape=='portrait' else [])])
    rev=edit.patch(rev,more)['revision']
    print(f'Project {project} is at revision {rev}')
    for item in quality.inspect(rev)['findings']: print(f'{item["time"]} {item["text"]}')
    print(f'Render it with: .venv/bin/python -m motionforge submit {rev}')
    return rev

if __name__=='__main__':
    main(*sys.argv[1:3])
