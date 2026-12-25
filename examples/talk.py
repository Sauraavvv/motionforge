"""Pip in 3D says a line in Hindi and one in English. Its lips form every word, and each word appears as it is said.

.venv/bin/python examples/talk.py
.venv/bin/python examples/talk.py my_talk Samantha "Type any line of up to 13 words here."
It records the lines with voices installed on this Mac. Apple licenses those for personal, non-commercial use. For a voice
of your own, replace assets.speak with assets.bring(path, words='exactly what is said')."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from pydantic import TypeAdapter
from hello_pip import at
from motionforge import assets,edit,quality
from motionforge.core import Scene,save

LINES=[('Lekha','नमस्ते! अब मेरे होंठ हर शब्द के साथ हिलते हैं।'),('Samantha','Bob, please bring my blue umbrella before five!')]
LOOKS=[('#1F5561','#FFE9C2'),('#F2B872','#2A3350')]
FPS,LEAD,REST=24,8,16  # Frames before the first word and after the sound.

def shot(voice,text,look):
    sound=assets.speak(text,voice,text[:40])
    if 'words' not in sound: raise SystemExit(f'No words were found in what {voice} said. English and Hindi work')
    words=assets.match(sound['asset'])['times']
    if len(words)>13: raise SystemExit('One shot holds up to 13 words')
    frames=LEAD+round(sound['seconds']*FPS)+REST
    begins=[LEAD+round(begin*FPS/1000) for _,begin,_ in words]
    size=min(116,round(540/.58/max(len(word) for word,*_ in words)))  # The longest word still fits beside Pip.
    titles=[]
    for i,((word,*_),begin,end) in enumerate(zip(words,begins,[*begins[1:],frames])):
        shown=[{'frame':f,'value':v,'ease':'linear'} for f,v in dict([(begin-1,0),(begin,1),(max(begin,end-1),1),(end,0)]).items()]
        titles.append({'id':f'word_{i}','kind':'title','text':word,'size':size,'color':look[1],
                       'tracks':{'x':at(945),'y':at(350),'opacity':shown if end<frames else shown[:2],
                                 'scale':[{'frame':begin,'value':.8},{'frame':begin+3,'value':1}]}})
    pip={'id':'pip','kind':'model','asset':'pip','style':'toon','color':'#F0643C','facing':16,'speech':'line',
         'actions':[{'clip':'nod','start':LEAD,'end':LEAD+26}],
         'tracks':{'x':at(330),'y':at(800),'distance':at(2.65),'elevation':at(4),'light':at(-30),'orbit':[{'frame':0,'value':-5},{'frame':frames,'value':7}]}}
    return save(Scene.model_validate({'version':1,'fps':FPS,'frames':frames,'audio':[{'id':'line','asset':sound['asset'],'at':LEAD}],
        'layers':[{'id':'paper','kind':'backdrop','color':look[0],'tracks':{}},pip,*titles]}))

def main(project='talk',voice=None,text=None):
    scenes=[shot(*line,look) for line,look in zip([(voice,text)] if text else LINES,LOOKS)]
    rev=edit.migrate(scenes[0],project,'line_1')
    more=[{'op':'add_shot','shot':f'line_{i}','scene':scene} for i,scene in enumerate(scenes[1:],2)]
    rev=edit.patch(rev,TypeAdapter(edit.Operations).validate_python([*more,{'op':'set_output','resolution':1080}]))['revision']
    print(f'Project {project} is at revision {rev}')
    for item in quality.inspect(rev)['findings']: print(f'{item["time"]} {item["text"]}')
    print(f'Render it with: .venv/bin/python -m motionforge submit {rev}')
    return rev

if __name__=='__main__':
    main(*sys.argv[1:4])
