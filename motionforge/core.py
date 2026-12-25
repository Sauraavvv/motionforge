"""Scene and project schemas, plus the local store. A track samples at an integer frame, never from a wall clock."""
from contextlib import contextmanager
import hashlib
import re
import os
import sqlite3
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, model_validator
from . import looks, motion, system

PACKAGE = Path(__file__).resolve().parent
ROOT = PACKAGE.parent
# An installed copy carries its own examples and guide. It keeps projects in the home folder, because the place it runs from
# belongs to the installer and disappears with the next version.
INSTALLED = (PACKAGE/'examples').is_dir()
EXAMPLES = (PACKAGE if INSTALLED else ROOT)/'examples'
STORE = Path(os.environ.get('MOTIONFORGE_WORKSPACE') or (Path.home()/'MotionForge' if INSTALLED else ROOT/'studio')).resolve()

Name = Annotated[str,Field(pattern=r'^[a-z][a-z0-9_]{0,31}$')]
Revision = Annotated[str,Field(pattern=r'^[a-f0-9]{24}$')]

class Record(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True, allow_inf_nan=False)

class Key(Record):
    frame: int = Field(ge=0, le=360)
    value: float = Field(ge=-3600, le=3600)
    ease: Literal['linear','smooth'] = 'smooth'

RIGGED = tuple(motion.RIGS)
# Limbs that an imported skeleton maps to its own bone names.
ROLES = ('head',*(f'{part}_{side}' for part in ('upper_arm','forearm','hand','thigh','shin','foot','toe') for side in 'lr'))
LIMITS = {'scale':(.01,3),'opacity':(0,1),'elevation':(-5,85),'distance':(1.5,40),'time':(0,60)}

class Node(Record):
    id: Name

    @model_validator(mode='after')
    def check_tracks(self):
        for name,keys in self.tracks.items():
            frames = [k.frame for k in keys]
            if not frames or frames != sorted(set(frames)):
                raise ValueError('Keys must use unique frames in ascending order')
            low,high = LIMITS.get(name,(-3600,3600))
            if any(not low <= k.value <= high for k in keys):
                raise ValueError(f'{name.capitalize()} must be {low} to {high}')
        return self

    def at(self,name,frame,default):
        keys = self.tracks.get(name)
        if not keys:
            return default
        if frame <= keys[0].frame:
            return keys[0].value
        for a,b in zip(keys,keys[1:]):
            if frame <= b.frame:
                u = (frame-a.frame)/(b.frame-a.frame)
                if a.ease == 'smooth':
                    u = u*u*(3-2*u)
                return a.value+(b.value-a.value)*u
        return keys[-1].value

Color = Annotated[str,Field(pattern=r'^#[0-9a-fA-F]{6}$')]

class Art(Node):
    """A procedural preset drawn in 2D."""
    kind: Literal['sky','ridge','forest','birds','balloon','disc','backdrop','ground']
    color: Color
    tracks: dict[Literal['x','y','scale','yaw'],list[Key]]

    @model_validator(mode='after')
    def check_kind(self):
        allowed = {'sky':set(), 'ridge':{'x','y'},'forest':{'x','y'}, 'birds':{'x','y','scale'},
                   'disc':{'x','y','scale'}, 'balloon':{'x','y','scale','yaw'},'backdrop':set(),'ground':{'x','y'}}
        for name in self.tracks:
            if name not in allowed[self.kind]:
                raise ValueError(f'{self.id} does not support {name}')
        return self

class Title(Node):
    """One line of text, rendered as SVG with the bundled fonts. x follows align and y is the middle of a capital."""
    kind: Literal['title']
    text: str = Field(min_length=1,max_length=120)
    size: float = Field(72,ge=8,le=400,description='Font size in canvas units')
    weight: Literal['regular','bold'] = 'bold'
    align: Literal['left','center','right'] = 'center'
    color: Color
    tracks: dict[Literal['x','y','scale','opacity'],list[Key]] = {}

    @model_validator(mode='after')
    def check_text(self):
        from .vector import unsupported
        missing = unsupported(self.text)
        if missing:
            raise ValueError(f'The bundled fonts have no glyph for {" ".join(map(repr,missing))}. They cover Latin and Devanagari')
        return self

class Graphic(Node):
    """An imported SVG or PNG. x and y place its center. scale 1 is its own size in canvas units."""
    kind: Literal['graphic']
    asset: Revision
    tracks: dict[Literal['x','y','scale','yaw','opacity'],list[Key]] = {}

class Action(Record):
    """A clip from the shared library on frames [start, end). Walks and turns move the feet, so they cannot overlap."""
    clip: Literal['walk','turn','wave','nod']
    start: int = Field(ge=0,le=360)
    end: int = Field(ge=1,le=360)
    distance: float|None = Field(None,ge=-12,le=12,description='Walk only. Body heights, negative to the left')
    to: float|None = Field(None,ge=-90,le=90,description='Turn only. 0 faces the viewer, 90 faces right')

    @model_validator(mode='after')
    def check(self):
        if (self.distance is not None) != (self.clip == 'walk') or (self.to is not None) != (self.clip == 'turn'):
            raise ValueError('walk needs distance, turn needs to, and the other clips take neither')
        if self.clip == 'walk' and abs(self.distance) < .1:
            raise ValueError('A walk covers at least 0.1 body heights')
        if self.end <= self.start:
            raise ValueError(f'This {self.clip} ends before it starts')
        return self

    def check_length(self,build):
        need = motion.shortest(self.clip,self.distance,build)
        if self.end-self.start < need:
            raise ValueError(f'This {self.clip} needs at least {need} frames, or the feet would slide')

class Actor(Node):
    """Fields shared by every layer that can perform."""
    facing: float = Field(25,ge=-90,le=90,description='Direction before the first walk or turn')
    actions: list[Action] = Field([],max_length=32)
    speech: Name|None = Field(None,description='Audio cue in this shot that drives the mouth')

    def performance(self):
        return tuple((a.clip,a.start,a.end,a.distance,a.to) for a in sorted(self.actions,key=lambda a:a.start))

    def check_actions(self,rig):
        """rig is None for an imported character, whose limbs and size are only known from its file."""
        last = {}
        for action in sorted(self.actions,key=lambda a:a.start):
            clip = motion.CLIPS[action.clip]
            if rig:
                missing = clip['joints']-motion.RIGS[rig]
                if missing:
                    raise ValueError(f'{rig} cannot {action.clip}. It has no {", ".join(sorted(missing))}')
                action.check_length(motion.PIP)
            before = last.get(clip['channel'])
            if before and before.end > action.start:
                raise ValueError(f'{self.id}: {action.clip} at {action.start} overlaps {before.clip}, which ends at {before.end}')
            last[clip['channel']] = action

class Puppet(Actor):
    """A drawn cutout character. x and y place the ground under its feet. scale 1 is 360 units tall."""
    kind: Literal['puppet']
    rig: Literal['pip'] = 'pip'
    color: Color
    tracks: dict[Literal['x','y','scale'],list[Key]] = {}

    @model_validator(mode='after')
    def check_rig(self):
        self.check_actions(self.rig)
        return self

class Model(Actor):
    """A 3D subject rendered by Blender. The camera orbits it in degrees at a distance counted in subject heights.
    An imported character with two arms and two legs stands, breathes and performs like pip, in its own proportions."""
    kind: Literal['model']
    asset: Literal['lens','pip']|Revision
    style: Literal['studio','toon','real'] = Field('studio',description='studio and toon use EEVEE. real uses Cycles, about 4 times slower')
    color: Color
    bones: dict[Literal[ROLES],Annotated[str,Field(min_length=1,max_length=200)]] = Field({},exclude_if=lambda bones:not bones,
        description='Imported characters only. Bone names in the file for limbs that were not recognized, such as {"thigh_l": "Bone.012"}')
    still: bool = Field(False,exclude_if=lambda on:not on,description='Keep an imported character in the pose stored in its file')
    tracks: dict[Literal['x','y','orbit','elevation','distance','light'],list[Key]] = {}

    @model_validator(mode='after')
    def check_rig(self):
        own = self.asset not in ('lens',*RIGGED)
        if (self.bones or self.still) and not own:
            raise ValueError(f'{self.id} is not an imported model, so it takes neither bones nor still')
        if self.actions or self.speech:
            if self.asset == 'lens':
                raise ValueError(f'{self.id} has no rig, so it cannot perform actions or speech')
            if self.still:
                raise ValueError(f'{self.id} is set to stay still, so it cannot perform actions or speech')
        # The skeleton of an imported file is checked with the other assets, when a revision is saved.
        self.check_actions(None if own else 'pip')
        return self

class Look(Node):
    """A ready-made animated scene in a style of its own, drawn by Chrome. It fills the frame and hides what is below it."""
    kind: Literal['look']
    look: Name = Field(description='A name from list_looks')
    props: dict[Name,bool|int|float|str|list[str]|list[float]] = Field({},description='Only what differs from the defaults that list_looks shows')
    tracks: dict[Literal['time','opacity'],list[Key]] = Field({},description='time is the second of the scene to show. Without it the scene plays at its own speed and then holds')

    @model_validator(mode='after')
    def check_look(self):
        looks.check(self.look,self.props)
        return self

    def second(self,frame,rate):
        """The moment of the scene that a frame shows. A scene that has ended stays on its last picture."""
        return round(min(max(self.at('time',frame,frame/rate),0),looks.limit(self.look,self.props)),4)

Layer = Annotated[Art|Title|Graphic|Puppet|Model|Look,Field(discriminator='kind')]

class Cue(Record):
    """A sound in a shot. It moves with the shot and stops at the shot's end, unless runs_on is set.
    In a crossfade, a sound that the end of its shot cuts off fades out with the picture, and one that starts on
    frame 0 fades in with it. Its own fade_in or fade_out replaces that."""
    id: Name
    asset: Revision
    at: int = Field(0,ge=0,lt=360,description='Frame in the shot where it starts')
    skip: int = Field(0,ge=0,description='Samples to skip at the start of the file, at 48 kHz')
    samples: int|None = Field(None,ge=1,description='Length to play at 48 kHz. Omit to play to the end')
    gain: float = Field(0,ge=-60,le=12,description='Decibels')
    fade_in: int = Field(0,ge=0,le=360,description='Frames')
    fade_out: int = Field(0,ge=0,le=360,description='Frames')
    runs_on: bool = Field(False,description='Keep playing after the shot ends, under the shots that follow',exclude_if=lambda on:not on)

# Left out of the JSON when empty, so revisions saved before audio existed keep their IDs.
Sound = Annotated[list[Cue],Field(max_length=16,exclude_if=lambda cues:not cues)]

def check_layers(layers,frames,audio=()):
    if len({layer.id for layer in layers}) != len(layers):
        raise ValueError('Duplicate layer ID')
    cues = {cue.id for cue in audio}
    if len(cues) != len(audio):
        raise ValueError('Duplicate audio ID')
    for cue in audio:
        if cue.at >= frames:
            raise ValueError(f'{cue.id} starts at {cue.at}, beyond the end boundary {frames}')
    for layer in layers:
        for name,keys in layer.tracks.items():
            if keys[-1].frame > frames:
                raise ValueError(f'{layer.id}.{name} has a key at {keys[-1].frame}, beyond the end boundary {frames}')
        if isinstance(layer,Actor):
            for action in layer.actions:
                if action.end > frames:
                    raise ValueError(f'{layer.id} has a {action.clip} ending at {action.end}, beyond the end boundary {frames}')
            if layer.speech and layer.speech not in cues:
                raise ValueError(f'{layer.id} speaks {layer.speech}, but the shot has no such audio')

class Scene(Record):
    # Version 1. Its serialized form defines existing revision IDs, so keep the fields as they are.
    version: Literal[1]
    fps: int = Field(ge=12, le=30)
    frames: int = Field(ge=1, le=360)
    layers: list[Layer] = Field(min_length=1,max_length=16)
    audio: Sound = []

    @model_validator(mode='after')
    def check(self):
        check_layers(self.layers,self.frames,self.audio)
        return self

    @property
    def rate(self):
        return Rate(num=self.fps,den=1)

    @property
    def size(self):
        return Size(width=1280,height=720)

    def parts(self,index):
        return [(self,index,1)]

    def spans(self):
        return [(self,0,self.frames)]

CANVAS = {'landscape':(1280,720),'portrait':(720,1280)}

class Rate(Record):
    num: int = Field(ge=1)
    den: int = Field(ge=1)

    @model_validator(mode='after')
    def check(self):
        if not 12*self.den <= self.num <= 30*self.den:
            raise ValueError('Frame rate must be 12 to 30 fps')
        return self

    def __str__(self):
        return f'{self.num}/{self.den}'

class Size(Record):
    """Output pixels. The canvas measures 1280 x 720 units, or 720 x 1280 in portrait, at every resolution."""
    width: Literal[720,1080,1280,1920]
    height: Literal[720,1080,1280,1920]

    @model_validator(mode='after')
    def check(self):
        if (self.short,max(self.width,self.height)) not in ((720,1280),(1080,1920)):
            raise ValueError('Size must be 1280 x 720 or 1920 x 1080, or the same turned upright')
        return self

    @classmethod
    def make(cls,shape,short):
        width,height = (short,short*16//9) if shape == 'portrait' else (short*16//9,short)
        return cls(width=width,height=height)

    @property
    def shape(self):
        return 'portrait' if self.height > self.width else 'landscape'

    @property
    def short(self):
        """The shorter side, which is the number in 720p and 1080p."""
        return min(self.width,self.height)

    @property
    def canvas(self):
        return CANVAS[self.shape]

    def pixels(self,short=None):
        """Width and height at another resolution, or at this one."""
        short = short or self.short
        return self.width*short//self.short,self.height*short//self.short

class Shot(Record):
    id: Name
    start: int
    end: int
    layers: list[Layer] = Field(min_length=1,max_length=16)
    audio: Sound = []
    crossfade: int = Field(0,ge=0,le=359,description='Frames shared with the shot before it, which blends into this one',exclude_if=lambda n:not n)

    @model_validator(mode='after')
    def check(self):
        if not 1 <= self.end-self.start <= 360:
            raise ValueError(f'{self.id} must last 1 to 360 frames')
        check_layers(self.layers,self.end-self.start,self.audio)
        return self

    @property
    def frames(self):
        return self.end-self.start

class Project(Record):
    """Version 2. Shots run back to back, and a crossfade makes two of them overlap.
    Layer keys count from the start of their own shot."""
    version: Literal[2]
    id: Name
    parent: Revision|None
    rate: Rate
    size: Size
    color_space: Literal['srgb']
    shots: list[Shot] = Field(min_length=1,max_length=64)

    @model_validator(mode='after')
    def check(self):
        if len({shot.id for shot in self.shots}) != len(self.shots):
            raise ValueError('Duplicate shot ID')
        if self.shots[0].crossfade:
            raise ValueError(f'{self.shots[0].id} is the first shot, so nothing can crossfade into it')
        clock = 0
        for shot,after in zip(self.shots,[*self.shots[1:],None]):
            shared = shot.crossfade+(after.crossfade if after else 0)
            if shared >= shot.frames:
                raise ValueError(f'{shot.id} lasts {shot.frames} frames, but its crossfades take {shared}. Leave it at least one frame of its own')
            if shot.start != clock-shot.crossfade:
                raise ValueError(f'{shot.id} must start at {clock-shot.crossfade}. Shots run back to back from frame 0, less the crossfade')
            clock = shot.end
        return self

    @property
    def frames(self):
        return self.shots[-1].end

    def parts(self,index):
        """The shots on screen at a timeline frame, in order. Each comes with its own frame number and its share when
        it is blended over the one before it. Every frame of a crossfade shows both shots."""
        return [(shot,index-shot.start,min(1,(index-shot.start+1)/(shot.crossfade+1)))
                for shot in self.shots if shot.start <= index < shot.end]

    def spans(self):
        return [(shot,shot.start,shot.end) for shot in self.shots]

Document = TypeAdapter(Annotated[Scene|Project,Field(discriminator='version')])

def example():
    return Scene.model_validate_json((EXAMPLES/'dawn.json').read_bytes())

def guide():
    """The working instructions for agents, without the lines that only a skill file needs."""
    path = PACKAGE/'guide.md' if INSTALLED else ROOT/'.claude/skills/motionforge/SKILL.md'
    return path.read_text(encoding='utf-8').split('\n---\n',1)[1].strip()

def folder(name):
    path = STORE/name
    path.mkdir(parents=True, exist_ok=True)
    return path

def publish(path,data):
    # Publish the fully written file atomically, even across two agent processes.
    with NamedTemporaryFile(dir=path.parent,delete=False) as tmp:
        tmp.write(data)
    try:
        system.replace(tmp.name,path)
    except OSError:
        os.unlink(tmp.name)
        raise

def revision(doc):
    return hashlib.sha256(doc.model_dump_json().encode()).hexdigest()[:24]

def save(doc):
    from .assets import verify
    verify(doc)
    return store(doc)

def store(doc):
    """Write a snapshot whose assets are already verified. Safe inside a database transaction."""
    rev = revision(doc)
    publish(folder('scenes')/f'{rev}.json',doc.model_dump_json(indent=2).encode())
    return rev

def read(rev):
    if not re.fullmatch('[a-f0-9]{24}',rev):
        raise ValueError('Expected a 24-character scene revision')
    path = STORE/'scenes'/f'{rev}.json'
    if not path.is_file():
        raise ValueError(f'No revision {rev} in this workspace')
    doc = Document.validate_json(path.read_bytes())
    if revision(doc) != rev:
        raise ValueError('Scene changed on disk. Save edits as a new revision.')
    return doc

TABLES = ['''CREATE TABLE IF NOT EXISTS heads(
                 project TEXT PRIMARY KEY, revision TEXT NOT NULL, updated REAL NOT NULL)''',
          '''CREATE TABLE IF NOT EXISTS jobs(
                 id TEXT PRIMARY KEY, key TEXT NOT NULL, revision TEXT NOT NULL,
                 first INTEGER NOT NULL, stop INTEGER NOT NULL, output TEXT NOT NULL,
                 status TEXT NOT NULL DEFAULT 'queued', attempts INTEGER NOT NULL DEFAULT 0,
                 starts INTEGER NOT NULL DEFAULT 0,
                 done INTEGER NOT NULL DEFAULT 0, reused INTEGER NOT NULL DEFAULT 0,
                 started REAL, finished REAL, error TEXT)''',
          '''CREATE TABLE IF NOT EXISTS assets(
                 id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, source TEXT NOT NULL,
                 allowed TEXT NOT NULL, detail TEXT NOT NULL, added REAL NOT NULL)''',
          '''CREATE TABLE IF NOT EXISTS notes(
                 id INTEGER PRIMARY KEY, project TEXT NOT NULL, revision TEXT NOT NULL, frame INTEGER NOT NULL,
                 author TEXT NOT NULL, text TEXT NOT NULL, resolved INTEGER NOT NULL DEFAULT 0, added REAL NOT NULL)''']

@contextmanager
def database():
    """One exclusive transaction for heads and jobs. An exception or a crash inside it rolls everything back.
    The default journal is deliberate. WAL can fail when two clients open a new workspace together."""
    db = sqlite3.connect(folder('')/'motionforge.db',timeout=30,isolation_level=None)
    db.row_factory = sqlite3.Row
    try:
        db.execute('BEGIN IMMEDIATE')
        for table in TABLES:
            db.execute(table)
        if 'passes' not in {row['name'] for row in db.execute('PRAGMA table_info(jobs)')}:
            db.execute('ALTER TABLE jobs ADD COLUMN passes INTEGER NOT NULL DEFAULT 0')
        yield db
        db.execute('COMMIT')
    finally:
        db.close()
