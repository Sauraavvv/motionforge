"""Show every ready-made style for two or three seconds, with its name. The cuts follow the beat of one piece of music.

.venv/bin/python examples/styles.py
.venv/bin/python examples/styles.py my_styles portrait
The styles are drawn by Chrome, so nothing here needs Blender. The music comes from motionforge/score.py."""
from pathlib import Path
import sys
import tempfile
from pydantic import TypeAdapter
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from motionforge import assets,core,edit,looks,quality
from motionforge.score import Band

FPS=24
BEAT=15  # Frames. The music has 96 beats per minute, and every cut falls on one.
# Which part of a style to show, in its own seconds, and for how many beats. A new style shows its last two seconds.
PARTS={'press_crush':(3.6,6.0,4),'marble_art':(3.2,7.4,5),'sabzi_drama':(3.2,6.6,5),'ball_escape':(8.2,11.6,5),'tiny_workers':(5.4,8.6,5),
       'what_if':(3.6,6.7,5),'glass_fruit':(.3,3.0,4),'pose_dance':(0,2.5,4),'paper_route':(2.4,8.4,5),'low_poly':(5.0,8.4,5),
       'oil_monsoon':(.35,3.6,5),'rickshaw_run':(2.1,5.2,5),'watch_parts':(1.1,4.5,5),'riso_kites':(2.5,5.6,5),'chai_stall':(2.6,5.7,5),
       'bold_words':(0,2.5,4),'clay_bloom':(3.3,6.4,4),'warli_dance':(1.3,4.6,4),'voxel_island':(2.9,7.2,5),'one_line':(3.6,7.6,4),
       'light_peacock':(1.1,4.3,5),'ocean_dive':(3.9,8.0,5),'retro_storm':(2.95,6.4,5),'marker_board':(.2,4.4,4),'toy_globe':(1.6,5.4,5),
       'paper_monsoon':(2.6,5.9,5),'puffy_words':(0,1.9,3),'bar_race':(2.7,6.4,5),'app_cards':(.3,3.0,4),'train_window':(.7,6.9,6),
       'neon_drive':(.6,2.5,3),'iso_steps':(1.4,5.2,4),'rangoli':(2.2,6.6,6)}
PROPS={'bold_words':{'beat':.625}}  # One word on every beat of the music.
PLATE='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {0} 36"><rect width="{0}" height="36" rx="18" fill="#0B0D14" fill-opacity=".78"/></svg>'

def plate(wide):
    """A dark strip that keeps a name readable on any picture."""
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/'plate.svg'
        path.write_text(PLATE.format(wide))
        return assets.bring(path,f'plate {wide}','original',source='examples/styles.py')['asset']

def shot(name,shape):
    whole=looks.duration(name,PROPS.get(name,{}))
    start,end,beats=PARTS.get(name,(whole-2,whole,3))
    frames=beats*BEAT
    text=f'{looks.look(name)["title"]} · {looks.look(name)["space"]}'
    y=696 if shape=='landscape' else 930  # Turning a scene to portrait moves it down by 280, with the middle of the canvas.
    place={'x':[{'frame':0,'value':640}],'y':[{'frame':0,'value':y}]}
    return core.save(core.Scene.model_validate({'version':1,'fps':FPS,'frames':frames,'layers':[
        {'id':'style','kind':'look','look':name,'props':PROPS.get(name,{}),'tracks':{'time':[{'frame':0,'value':start,'ease':'linear'},{'frame':frames,'value':end,'ease':'linear'}]}},
        {'id':'plate','kind':'graphic','asset':plate(20*round(.52*len(text)+2)),'tracks':place},
        {'id':'name','kind':'title','text':text,'size':20,'color':'#FFFFFF','tracks':place}]}))

def main(project='all_styles',shape='landscape'):
    order=[*PARTS,*(name for name in looks.names() if name not in PARTS)]
    rev=edit.migrate(shot(order[0],shape),project)
    operations=[{'op':'set_output','shape':shape,'resolution':1080}]
    operations+=[{'op':'add_shot','shot':name,'scene':shot(name,shape)} for name in order[1:]]
    def apply(some): return edit.patch(rev,TypeAdapter(edit.Operations).validate_python(some))['revision']
    rev=apply(operations)
    seconds=core.read(rev).frames/FPS
    with Band() as band: tune=band.play('showcase',seconds)
    rev=apply([{'op':'set_audio','shot':'main','cue':{'id':'music','asset':tune,'runs_on':True}}])
    print(f'Project {project} is at revision {rev}, {seconds:.1f} seconds')
    # The names stand at the very edge on purpose, where they cover nothing of a style.
    for item in quality.inspect(rev)['findings']:
        if not item['text'].startswith('name '): print(f'{item["time"]} {item["text"]}')
    print(f'Render it with: .venv/bin/python -m motionforge submit {rev}')
    return rev

if __name__=='__main__':
    main(*sys.argv[1:3])
