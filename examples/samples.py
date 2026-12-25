"""Make one short movie of every style, to show to other people. They land in the samples folder with clear names.

.venv/bin/python examples/samples.py
.venv/bin/python examples/samples.py portrait
.venv/bin/python examples/samples.py portrait ball_escape press_crush
The last line makes only the movies of the styles that are named.
Every style is a shot of one project, so its words and colors can be changed with patch, or by an agent, before running this again.
Each has music and sounds of its own from motionforge/score.py, in step with the picture. No recorded voice is used, so nothing here
needs a license from anyone else.
The three Blender styles take their pictures from the media folder, because drawing them again would take an hour."""
from math import ceil
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
from pydantic import TypeAdapter
from hello_pip import at,fade,footstep,put
from motionforge.score import Band
from motionforge import core,edit,export,jobs,looks,motion,templates

FPS=24
PROPS={'bold_words':{'beat':.625}}  # One word on every beat of the music.
BLENDER={'Blender-3D-product':'Lens','Blender-3D-cartoon-character':'Walk','Blender-3D-realistic':'Lens-real'}
PIECE={'Lens':'Lens','Walk':'Walk','Lens-real':'Lens'}

def sound(band,name,frames): return {'id':'music','asset':band.play(name,frames/FPS)}

def scene(frames,layers,audio): return core.save(core.Scene.model_validate({'version':1,'fps':FPS,'frames':frames,'layers':layers,'audio':audio}))

def ready_made(name,band):
    """All of a style, and a moment longer. One that never stands still goes on for a little more."""
    seconds=looks.duration(name,PROPS.get(name,{}))+(1.6 if looks.look(name).get('endless') else .8)
    frames=min(360,ceil(seconds*FPS))
    return scene(frames,[{'id':'look','kind':'look','look':name,'props':PROPS.get(name,{})}],[sound(band,name,frames)])

def dawn(band):
    doc=core.Document.validate_json((core.ROOT/'examples'/'dawn.json').read_bytes()).model_dump()
    return scene(doc['frames'],doc['layers'],[sound(band,'dawn',doc['frames'])])

def cartoon(band,gap):
    """Pip walks in, turns to us and waves."""
    frames,walk=132,[{'clip':'walk','start':0,'end':63,'distance':gap},{'clip':'turn','start':63,'end':77,'to':14},{'clip':'wave','start':78,'end':114}]
    acting=tuple((a['clip'],a['start'],a['end'],a.get('distance'),a.get('to')) for a in walk)
    lands=sorted(a for marks in motion.contacts(acting,80,frames).values() for a,_ in marks if a)
    step=footstep()
    return scene(frames,[{'id':'sky','kind':'sky','color':'#5AB8C0','tracks':{}},{'id':'hills','kind':'ridge','color':'#639499','tracks':{}},{'id':'meadow','kind':'ground','color':'#8CC084','tracks':{}},
        {'id':'pip','kind':'puppet','color':'#F0643C','facing':80,'actions':walk,'tracks':{'x':at(96),'y':at(634),'scale':at(1.12)}},
        {'id':'name','kind':'title','text':'नमस्ते!','size':110,'color':'#17303A','tracks':{'x':at(930),'y':at(140),'opacity':fade(76,88)}}],
        [sound(band,'cartoon',frames),*({'id':f'step_{i}','asset':step,'at':frame,'gain':-6} for i,frame in enumerate(lands))])

def upright(gap):
    """The two older 2D styles arranged on a 720 x 1280 canvas. Looks arrange themselves."""
    return [*({**change,'shot':'dawn'} for change in templates.upright('dawn')),
            *put('cartoon','pip',x=360-gap*360*1.35,y=990,scale=1.35),*put('cartoon','name',x=360,y=290,size=150)]

def build(project,shape,band):
    """One project with a shot for every movie."""
    gap=1.44 if shape=='landscape' else 1.0  # A narrow picture is crossed in fewer steps.
    scenes={'dawn':dawn(band),'cartoon':cartoon(band,gap),**{name:ready_made(name,band) for name in looks.names()}}
    first,*rest=scenes
    rev=edit.migrate(scenes[first],project,first)
    return edit.patch(rev,TypeAdapter(edit.Operations).validate_python([{'op':'set_output','shape':shape,'resolution':1080},
        *({'op':'add_shot','shot':name,'scene':scenes[name]} for name in rest),*(upright(gap) if shape=='portrait' else [])]))['revision']

def title(shot):
    """The file name of a movie. A shot added later keeps its own name."""
    if shot in looks.names(): return f'{looks.look(shot)["space"]}-{shot.replace("_","-")}'
    return {'dawn':'2D-illustrated-scene','cartoon':'2D-cartoon-character'}.get(shot,shot)

def missing(rev,band):
    """Styles that came after the project was made."""
    known={shot.id for shot in core.read(rev).shots}
    fresh=[{'op':'add_shot','shot':name,'scene':ready_made(name,band)} for name in looks.names() if name not in known]
    return edit.patch(rev,TypeAdapter(edit.Operations).validate_python(fresh))['revision'] if fresh else rev

def with_music(name,source,piece,band,folder):
    """Put the music under a finished movie without touching its pictures."""
    seconds=float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(source)],capture_output=True,text=True,check=True).stdout)
    with tempfile.TemporaryDirectory() as tmp:
        band.write(piece,seconds,Path(tmp)/'music.wav')
        subprocess.run([export.ffmpeg(),'-v','error','-y','-i',str(source),'-i',f'{tmp}/music.wav','-map','0:v','-map','1:a','-c:v','copy',
                        '-c:a','aac','-b:a','192k','-movflags','+faststart',str(folder/f'{name}.mp4')],check=True)

def main(shape='landscape',*only):
    project='showcase' if shape=='landscape' else 'showcase_portrait'
    folder=core.ROOT/'samples'/shape
    folder.mkdir(parents=True,exist_ok=True)
    with Band() as band:
        found=next((item for item in edit.projects() if item['project']==project),None)
        rev=missing(found['revision'],band) if found else build(project,shape,band)
        print(f'Project {project} is at revision {rev}',flush=True)
        for name,source in BLENDER.items():
            if only: break
            movie=core.ROOT/'media'/f'{source}{"" if shape=="landscape" else "-portrait"}.mp4'
            if movie.exists(): with_music(name,movie,PIECE[source],band,folder)
            else: print(f'{name} is left out, because {movie.name} is not in the media folder',flush=True)
    waiting={jobs.submit(rev,first,last)['job']:title(shot.id) for shot,first,last in core.read(rev).spans() if not only or shot.id in only}
    while waiting:
        for job,name in list(waiting.items()):
            state=jobs.status(job)
            if state['status'] in ('queued','running'): continue
            del waiting[job]
            if state['output']: shutil.copyfile(state['output'],folder/f'{name}.mp4')
            print(name,state['status'],state['error'] or '',flush=True)
        time.sleep(2)

if __name__=='__main__':
    main(*sys.argv[1:])
