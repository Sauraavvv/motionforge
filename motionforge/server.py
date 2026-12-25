"""Launch over stdio with python -m motionforge.server."""
from io import BytesIO
from typing import Literal
from mcp.server.fastmcp import FastMCP, Image
from . import assets,blender,browser,engines,export,jobs,looks,motion,quality,score
from .core import CANVAS,Project,Scene,Size,example,guide,save,read
from .edit import Operations,history,migrate,patch,projects,restore
from .render import frame
from .export import movie

def capabilities():
    ready={}
    for name,check in (('blender',blender.backend),('chrome',browser.version),('ffmpeg',export.ffmpeg)):
        try:
            check()
            ready[name]='ready'
        except (RuntimeError,OSError) as error:
            ready[name]=str(error)
    return {
        'canvas':'1280 x 720 units with a top-left origin, or 720 x 1280 in portrait, for Reels and Shorts. set_output changes the shape and the resolution, 720p or 1080p.',
        'title_safe':{shape:dict(zip(('left','top','right','bottom'),map(round,quality.safe_area(Size.make(shape,720))))) for shape in CANVAS},
        'layers':{
            'sky, backdrop':'Fill the canvas and hide everything below. No tracks.',
            'ridge, forest, ground':'Scenery. Tracks x and y shift it from its own place. ground starts at y 540, or 820 in portrait.',
            'disc, birds, balloon':'Tracks x, y and scale. balloon also has yaw.',
            'title':'One line of Latin or Devanagari text. Tracks x, y, scale and opacity.',
            'graphic':'An imported SVG or PNG. Tracks x, y, scale, yaw and opacity.',
            'puppet':'The drawn character pip. x and y are the ground under its feet. scale 1 is 360 units tall. Takes actions and speech.',
            'model':'A 3D subject: lens, pip or an imported GLB or VRM. Tracks x, y, orbit, elevation, distance and light. pip and imported characters take actions and speech.',
            'look':'A ready-made animated scene in a style of its own, 2D or 3D, drawn by Chrome without Blender. It fills the frame. Takes look, props and the tracks time and opacity. list_looks shows them all.'},
        'looks':{item['look']:f'{item["space"]}, {item["seconds"]:g} s. {item["about"]}' for item in looks.catalog()},
        'shots':'They run back to back. set_crossfade blends a shot in over the end of the one before it. A sound stops with its shot, '
                'fading along with a crossfade, unless runs_on lets it play under the shots that follow, as music does.',
        'styles':{'studio':'EEVEE. About 3 s per 1080p frame on an M2','toon':'EEVEE with flat tones and ink lines. About 2.5 s','real':'Cycles, 32 samples. About 20 s'},
        'clips':{name:{'channel':clip['channel'],'shortest_frames':motion.shortest(name,1.0),
                       'takes':{'walk':'distance in body heights, negative to the left','turn':'to, from -90 to 90 degrees'}.get(name)}
                 for name,clip in motion.CLIPS.items()},
        'rigs':sorted(motion.RIGS),'characters':'An imported GLB or VRM with a skeleton of two arms and two legs performs every clip in its own proportions. '
            'Mixamo, VRM, Unreal, Rigify and similar bone names are recognized. import_asset and list_assets say whether it is ready, and inspect_rig shows the bones.',
        'speech':'Set speech on pip or a character to the ID of an audio cue in the same shot. '
            'The lips form every word when the words are known, which speak does by itself, and import_asset and match_lips do for a recording. '
            'They know English, Hindi, and Hindi in Latin letters. Without words the mouth only follows how loud the sound is. '
            'An imported model needs a shape that opens its mouth, and a set of mouth shapes for words. import_asset reports that set as lips.',
        'imports':sorted(assets.SUFFIX),**ready}

app=FastMCP('MotionForge',instructions="""MotionForge makes finished MP4 videos on the user's own computer: 33 ready-made 2D and 3D styles, titles, cartoon
characters that speak, and 3D products. Nothing is uploaded. Use it when the user asks for a video, a reel, an animation or a style.

Call get_guide once before the first video. It holds the working rules.
The short way for one style: list_looks, then list_looks with the name to see its settings. save_scene with one layer of kind look and
the user's own words in its props. For a reel, migrate_scene and patch_scene with set_output portrait 1080. make_music with the same
look and props, then set_audio. preview_frame at two or three moments and look at them. check_revision, submit_render, job_status until it
succeeds. Give the user the path of the MP4.
list_capabilities tells whether Chrome, FFmpeg and Blender are ready. Only the model layer needs Blender. If something is missing, tell
the user what to install.""")

@app.tool()
def get_guide() -> str:
    """How to work with MotionForge: layers, styles, characters, sound, projects, portrait and review. Read it before the first video."""
    return guide()

@app.tool()
def get_example() -> dict:
    """Get editable scene JSON. 1280 x 720 units, x right, y down, yaw in degrees. Layers draw in order.
    Scenes are landscape. For portrait, migrate one to a project and patch it with set_output shape portrait.
    list_capabilities describes every layer kind, including titles, characters and 3D."""
    return example().model_dump()

@app.tool()
def get_schema(version:Literal[1,2]=1) -> dict:
    """Return the schema for a version 1 scene or a version 2 project. Tracks use frame numbers and outgoing easing.
    list_capabilities explains what each layer kind can do."""
    return (Scene if version==1 else Project).model_json_schema()

@app.tool()
def save_scene(scene:Scene) -> str:
    """Validate a full scene, save an immutable snapshot, and return its revision ID.
    Keys must ascend, starting at frame zero or later. The end boundary is allowed as a key."""
    return save(scene)

@app.tool()
def migrate_scene(revision:str,project:str,shot:str='main') -> str:
    """Start a version 2 project from a saved scene. Returns the first project revision.
    A project holds several shots, takes typed edits through patch_scene and detects stale ones.
    project and shot are new IDs in lowercase letters, digits and underscores. The original scene stays readable."""
    return migrate(revision,project,shot)

@app.tool()
def list_projects() -> dict:
    """List every project with its current revision and shots. Use it to continue work from another session."""
    return {'projects':projects()}

@app.tool()
def read_scene(revision:str) -> dict:
    """Read a stored scene or project by revision. Edit a scene by saving a new snapshot, a project with patch_scene."""
    return read(revision).model_dump()

@app.tool()
def patch_scene(base_revision:str,operations:Operations,branch:str|None=None) -> dict:
    """Edit a project. All operations apply or none do. Returns the new revision and the shots touched.
    base_revision must be the project's current revision. If another client moved it, the error names the latest
    revision and every changed field. Reapply independent edits there. Pass branch, a new project ID, to keep both."""
    return patch(base_revision,operations,branch)

@app.tool()
def restore_revision(base_revision:str,target_revision:str) -> dict:
    """Undo or redo. Makes a new revision with the content of an earlier one. base_revision must be the current one."""
    return restore(base_revision,target_revision)

@app.tool()
def revision_history(revision:str,limit:int=20) -> dict:
    """List this revision and its ancestors, newest first, with the fields each one changed."""
    return {'history':history(revision,max(1,min(limit,200)))}

@app.tool()
def list_capabilities() -> dict:
    """What this workspace can draw, perform and render. Read it before planning a shot."""
    return capabilities()

@app.tool()
def list_looks(look:str|None=None) -> dict:
    """List the ready-made scenes for a layer of kind look, such as kinetic type, whiteboard, paper map, isometric 3D or neon.
    With a name, return every prop it takes with its default and limits. Choose one, then set only the props that change."""
    return looks.catalog(look) if look else {'looks':looks.catalog()}

@app.tool()
def import_asset(path:str,name:str|None=None,allowed_use:str='unspecified',words:str|None=None) -> dict:
    """Copy a local SVG, PNG, GLB, VRM or sound file into the library and return its asset ID for a layer or an audio cue.
    Record in allowed_use what the license permits. For a voice recording, pass exactly what is said in words,
    so that lips can form them."""
    return assets.bring(path,name,allowed_use,words=words)

@app.tool()
def inspect_rig(asset:str,bones:dict[str,str]|None=None) -> dict:
    """Show which bone of an imported character is which limb, whether it can perform, and if not, why.
    To correct a limb, try bones here, such as {"thigh_l": "Bone.012"}, then set the same value as bones on the layer.
    Sides are the character's own left and right."""
    return assets.skeleton(asset,bones)

@app.tool()
def speak(text:str,voice:str='Samantha',name:str|None=None) -> dict:
    """Record a spoken line with a voice installed on this Mac, offline, and return its asset ID and length. Not available on Windows.
    Lips form its words in English and Hindi. match_lips tells when each word is said.
    Lekha speaks Hindi. Apple licenses system voices for personal, non-commercial use, so import a recording for anything else."""
    return assets.speak(text,voice,name)

@app.tool()
def make_music(look:str,seconds:float|None=None,props:dict|None=None) -> dict:
    """Make the music and sounds of one ready-made style and return their asset ID and length, for set_audio. Everything is made by
    MotionForge, so it is free to use in paid work too. Pass the same props as the layer. seconds is the length of the shot, and
    without it the natural length of the style. Every style has its own piece, timed to its own events from second 0."""
    return score.music(look,seconds,props)

@app.tool()
def match_lips(asset:str,text:str|None=None) -> dict:
    """Find when each word of a voice recording is said, so that lips form the words. Works offline.
    text is exactly what is said, in English, Hindi, or Hindi in Latin letters. Returns a new asset ID with the same sound, so
    put it into the audio cue. times lists each word with its begin and end in milliseconds, which also helps to time gestures
    and titles. A poor match means the text differs from what is said, or something else plays over the voice.
    Without text it lists the times that are already known."""
    return assets.match(asset,text)

@app.tool()
def list_assets() -> dict:
    """List the library, newest first, with sizes, durations and allowed use."""
    return {'assets':assets.library()}

@app.tool()
def preview_frame(revision:str,index:int,draft:bool=False) -> Image:
    """Return a PNG for a frame from 0 to frames minus 1. Projects count from the start of the first shot.
    A new 3D frame takes several seconds. draft renders at half of 720p with fewer samples, for checking motion and framing."""
    data=BytesIO()
    with engines.Session(draft) as passes:
        frame(read(revision),index,passes,360 if draft else None).save(data,'PNG')
    return Image(data=data.getvalue(),format='png')

@app.tool()
def check_revision(revision:str) -> dict:
    """Look for titles outside the safe area, layers beside the picture, sliding feet, cut-off sound and distortion, with timecodes. Renders nothing."""
    return quality.inspect(revision)

@app.tool()
def list_notes(project:str,open_only:bool=True) -> dict:
    """Read review notes people and agents pinned to frames. Fix what they ask, then resolve them."""
    return {'notes':quality.notes(project,open_only)}

@app.tool()
def add_note(revision:str,frame_index:int,text:str,author:str) -> dict:
    """Pin a review note to a frame of a project revision."""
    return {'notes':quality.add_note(revision,frame_index,text,author)}

@app.tool()
def resolve_note(note:int) -> dict:
    """Mark a review note as done."""
    return {'notes':quality.resolve_note(note)}

@app.tool()
def render_video(revision:str) -> str:
    """Render an H.264 MP4 synchronously. Returns a local absolute path. For 2D clips of a few seconds.
    Use submit_render for anything longer and for every shot with a model or a look."""
    doc=read(revision)
    if any(engines.backend(doc)):
        raise ValueError('This has 3D layers or looks and could take many minutes. Use submit_render')
    return movie(doc)

@app.tool()
def submit_render(revision:str,start:int=0,end:int|None=None) -> dict:
    """Queue an MP4 of frames start up to but not including end. Returns at once with a job ID for job_status.
    The job renders this exact revision even if the project moves on. Repeating a request returns the same job."""
    return jobs.submit(revision,start,end)

@app.tool()
def job_status(job:str) -> dict:
    """Report queued, running, succeeded, failed or cancelled, frames done, frames reused, and the MP4 path."""
    return jobs.status(job)

@app.tool()
def cancel_job(job:str) -> dict:
    """Stop a queued or running job. Finished MP4s are never touched."""
    return jobs.cancel(job)

if __name__=='__main__':
    app.run(transport='stdio')
