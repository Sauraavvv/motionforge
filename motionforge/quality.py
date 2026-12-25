"""Checks a machine can do. People still judge acting, style and story, and leave their remarks as notes."""
import json
import shutil
import subprocess
import tempfile
from pathlib import Path
import time
from . import audio,looks,motion,vector
from .core import Look,Model,Project,Puppet,Title,database,read
from .render import SCENERY,rest

# Shares of the canvas that titles keep clear at the left, top, right and bottom. In portrait the apps draw their own
# name, caption and buttons there. The values follow Meta's guidance for Reels and suit YouTube Shorts too.
SAFE={'landscape':(.05,.05,.05,.05),'portrait':(.06,.15,.06,.35)}

def safe_area(size):
    """Left, top, right and bottom of the area for titles, in canvas units."""
    (width,height),(a,b,c,d)=size.canvas,SAFE[size.shape]
    return width*a,height*b,width*(1-c),height*(1-d)

def clock(doc,frame):
    """Timecode as minutes, seconds and frames."""
    rate=doc.rate.num/doc.rate.den
    whole=int(frame/rate)
    return f'{whole//60:02}:{whole%60:02}:{round(frame-whole*rate):02}'

def check_file(doc,start,end,path,heard):
    """Decode a finished movie and compare it with the timeline. A mismatch stops it from being published."""
    if not shutil.which('ffprobe'):
        return
    done=subprocess.run(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(path)],capture_output=True,text=True)
    if done.returncode or done.stderr.strip():
        raise RuntimeError(f'The finished movie does not decode cleanly. {done.stderr.strip()[-300:]}')
    streams={item['codec_type']:item for item in json.loads(done.stdout)['streams']}
    video=streams['video']
    seconds=(end-start)*doc.rate.den/doc.rate.num
    found=(int(video['nb_read_frames']),video['width'],video['height'])
    wanted=(end-start,doc.size.width,doc.size.height)
    if found!=wanted:
        raise RuntimeError(f'The finished movie has {found[0]} frames at {found[1]} x {found[2]}, not {wanted[0]} at {wanted[1]} x {wanted[2]}')
    if heard!=('audio' in streams):
        raise RuntimeError('The finished movie lost its sound' if heard else 'The finished movie has unexpected sound')
    if heard and abs(float(streams['audio']['duration'])-seconds)>1/24:
        raise RuntimeError(f'Sound lasts {streams["audio"]["duration"]} s and picture {seconds:.3f} s')

def inspect(rev):
    """Look for problems in a revision without rendering it. Each finding names a frame and a timecode."""
    doc,found=read(rev),[]
    def report(kind,frame,text): found.append({'kind':kind,'frame':frame,'time':clock(doc,frame),'text':text})
    for shot,first,last in doc.spans():
        faded=any(start<last for _,start,_ in doc.spans() if start>first)
        for layer in shot.layers:
            if isinstance(layer,Title): check_title(doc.size,layer,shot,first,report)
            elif isinstance(layer,Look): check_look(doc,layer,shot,first,report)
            else: check_place(doc,layer,shot,first,report)
            if isinstance(layer,Puppet): check_feet(doc,layer,shot,first,report)
        for cue in shot.audio:
            finish=audio.sample(doc,first+cue.at)+min(audio.find_samples(cue.asset)-cue.skip,cue.samples or 10**12)
            stop=doc.frames if cue.runs_on else last
            late=finish-audio.sample(doc,stop)
            if late>audio.RATE//50 and not cue.fade_out:  # A fade out means that the end was chosen.
                how='fades out with the crossfade' if faded and not cue.runs_on else f'is cut by the end of the {"shot" if stop<doc.frames else "project"}'
                report('sound_cut',stop-1,f'{cue.id} {how}, {late/audio.RATE:.2f} s before its own end.'
                       +(' Set runs_on to let it play into the next shot' if stop<doc.frames else ' Give it a fade_out if that is intended'))
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/'mix.wav'
        if audio.mix(doc,0,doc.frames,path) and audio.peak(path)>=.999:
            report('sound_clips',0,'The mix reaches full scale and will distort. Lower the gain of a cue')
    return {'revision':rev,'frames':doc.frames,'findings':found}

def check_title(size,layer,shot,first,report):
    """Measure the ink on a wider sheet, so text past the edge is noticed too."""
    safe,middle=safe_area(size),rest('title',size.canvas)
    frames=sorted({0,shot.frames-1}|{key.frame for keys in layer.tracks.values() for key in keys if key.frame<shot.frames})
    for local in frames:
        if layer.at('opacity',local,1)<.05: continue
        letters=layer.size*layer.at('scale',local,1)
        # A quarter of the size leaves room for text up to four canvases wide.
        x,y={'left':320,'center':640,'right':960}[layer.align],360
        box=vector.title(layer.text,letters/4,layer.weight,layer.align,layer.color,x,y,1280,720).getchannel('A').getbbox()
        if not box: continue
        left,right=(layer.at('x',local,middle['x'])+(edge-x)*4 for edge in (box[0],box[2]))
        top,bottom=(layer.at('y',local,middle['y'])+(edge-y)*4 for edge in (box[1],box[3]))
        if left<safe[0]-4 or top<safe[1]-4 or right>safe[2]+4 or bottom>safe[3]+4:
            report('title_unsafe',first+local,f'{layer.id} leaves the title-safe area. It spans x {left:.0f} to {right:.0f} and y {top:.0f} to {bottom:.0f}. '
                   f'The area is x {safe[0]:.0f} to {safe[2]:.0f} and y {safe[1]:.0f} to {safe[3]:.0f}')
            return

def check_place(doc,layer,shot,first,report):
    """Notice a layer whose middle never enters the picture, which happens easily after a change of shape."""
    if layer.kind in (*SCENERY,'sky','backdrop') or isinstance(layer,Model) and layer.actions: return
    middle,rate=rest(layer.kind,doc.size.canvas),doc.rate.num/doc.rate.den
    for local in range(shot.frames):
        x=layer.at('x',local,middle['x'])
        if isinstance(layer,Puppet):
            x+=motion.joints(layer.performance(),layer.facing,local,rate)[0]['pelvis'][0]*360*layer.at('scale',local,1)
        if 0<=x<=doc.size.canvas[0]: return
    report('off_screen',first,f'{layer.id} stays beside the picture for the whole shot. x must reach 0 to {doc.size.canvas[0]}')

def check_look(doc,layer,shot,first,report):
    """Compare the length of a ready-made scene with its shot. It may stop before its point, or stand still for long.
    Keys of time choose a part on purpose, so those are left alone."""
    if 'time' in layer.tracks: return
    rate,whole=doc.rate.num/doc.rate.den,looks.duration(layer.look,layer.props)
    seconds=[layer.second(local,rate) for local in range(shot.frames)]
    if max(seconds)<whole-.35:
        report('look_cut',first+shot.frames-1,f'{layer.id} plays {max(seconds):.1f} s of {layer.look}, which needs {whole:g} s to finish. Make the shot '
               f'{round(whole*rate)} frames long, or key time so that it plays faster')
    still=next(local for local in range(shot.frames) if seconds[local]==seconds[-1])
    if shot.frames-still>rate*1.5:
        report('look_holds',first+still,f'{layer.id} has ended and stands still for the last {(shot.frames-still)/rate:.1f} s of the shot')

def check_feet(doc,layer,shot,first,report):
    """A planted foot must stay on one spot of the canvas. A moving x or scale track under a walk makes it slide."""
    rate=doc.rate.num/doc.rate.den
    acting=layer.performance()
    def spot(side,local):
        point=motion.joints(acting,layer.facing,local,rate)[0][f'ankle_{side}']
        return layer.at('x',local,640)+point[0]*360*layer.at('scale',local,1)
    for side,ranges in motion.contacts(acting,layer.facing,shot.frames).items():
        for a,b in ranges:
            for local in range(a+1,b):
                if abs(spot(side,local)-spot(side,local-1))>.5:
                    report('foot_slides',first+local,f'{layer.id} slides on a planted foot. Move it with a walk, not with a track')
                    return

def notes(project,open_only=False):
    with database() as db:
        rows=db.execute(f'SELECT * FROM notes WHERE project=? {"AND resolved=0" if open_only else ""} ORDER BY resolved,frame,id',(project,)).fetchall()
    return [{**dict(row),'resolved':bool(row['resolved'])} for row in rows]

def add_note(rev,frame,text,author):
    """Pin a remark to a frame of a revision."""
    doc=read(rev)
    if not isinstance(doc,Project):
        raise ValueError('Notes belong to projects. Migrate this scene first')
    if not 0<=frame<doc.frames:
        raise ValueError(f'Frame must be 0..{doc.frames-1}')
    if not text.strip() or len(text)>2000 or not author.strip() or len(author)>60:
        raise ValueError('A note needs 1 to 2000 characters and an author')
    with database() as db:
        db.execute('INSERT INTO notes(project,revision,frame,author,text,added) VALUES(?,?,?,?,?,?)',(doc.id,rev,frame,author,text.strip(),time.time()))
    return notes(doc.id)

def resolve_note(note,resolved=True):
    with database() as db:
        row=db.execute('UPDATE notes SET resolved=? WHERE id=? RETURNING project',(resolved,note)).fetchall()
    if not row:
        raise ValueError(f'No note {note}')
    return notes(row[0]['project'])
