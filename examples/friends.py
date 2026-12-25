"""An imported character meets Pip. Both perform the same clips, each with its own legs, arms and step length.

.venv/bin/python examples/friends.py
.venv/bin/python examples/friends.py my_friends path/to/character.glb
The robot is free to use, see examples/models. Any GLB or VRM with two arms and two legs can take its place."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from pydantic import TypeAdapter
from hello_pip import at,fade,footstep
from reel import music
from motionforge import assets,edit,motion,quality,rigs
from motionforge.core import Scene,save

ROBOT=Path(__file__).parent/'models'/'RobotExpressive.glb'

def main(project='friends',model=ROBOT):
    guest=assets.bring(model,allowed='CC0 1.0' if model==ROBOT else 'unspecified')
    if not guest.get('character','').startswith('ready'): raise SystemExit(f'{guest["name"]} {guest.get("character","has no skeleton")}')
    frames,step=144,footstep()
    def actor(name,asset,facing,x,height,actions):
        """The size on screen is 3024 units divided by the camera distance, and everyone stands on the same line."""
        far=3024/height
        return {'id':name,'kind':'model','asset':asset,'style':'toon','color':'#E8553A','facing':facing,'actions':actions,
                'tracks':{'x':at(x),'y':at(640-height/2),'distance':at(round(far,3)),'elevation':at(10),'light':at(-25)}}
    robot=actor('guest',guest['asset'],80,150,490,[{'clip':'walk','start':2,'end':62,'distance':.6},{'clip':'turn','start':64,'end':78,'to':22},
        {'clip':'wave','start':80,'end':122},{'clip':'nod','start':118,'end':142}])
    pip=actor('pip','pip',-80,1130,410,[{'clip':'walk','start':10,'end':66,'distance':-.72},{'clip':'turn','start':68,'end':82,'to':-20},
        {'clip':'nod','start':84,'end':106},{'clip':'wave','start':98,'end':140}])
    doc=Scene.model_validate({'version':1,'fps':24,'frames':frames,'layers':[
        {'id':'paper','kind':'backdrop','color':'#8CC3CF','tracks':{}},
        {'id':'words','kind':'title','text':'Made elsewhere. Moves here.','size':60,'color':'#17323B','tracks':{'x':at(640),'y':at(84),'opacity':fade(76,92)}},
        robot,pip]})
    # Every footstep sounds on the frame where that foot lands.
    lands=[]
    for layer in doc.layers[2:]:
        build,_=rigs.figure(layer)
        lands+=[a for marks in motion.contacts(layer.performance(),layer.facing,frames,build).values() for a,_ in marks if a]
    cues=[{'id':f'step_{i}','asset':step,'at':frame,'gain':-10} for i,frame in enumerate(sorted(set(lands))[:15])]
    doc=Scene.model_validate({**doc.model_dump(),'audio':[{'id':'music','asset':music(7),'fade_in':6,'fade_out':30},*cues]})
    rev=edit.migrate(save(doc),project)
    rev=edit.patch(rev,TypeAdapter(edit.Operations).validate_python([{'op':'set_output','resolution':1080}]))['revision']
    print(f'Project {project} is at revision {rev}')
    for item in quality.inspect(rev)['findings']: print(f'{item["time"]} {item["text"]}')
    print(f'Render it with: .venv/bin/python -m motionforge submit {rev}')
    return rev

if __name__=='__main__':
    main(*sys.argv[1:2],*map(Path,sys.argv[2:3]))
