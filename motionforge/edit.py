"""Typed edits to version 2 projects. A patch is one transaction against the project head."""
import hashlib
import json
from math import ceil
import time
from typing import Annotated, Literal
from PIL import Image
from pydantic import Field,model_validator
from .core import CANVAS,Action,Cue,Key,Layer,Name,Project,Rate,Record,Revision,Scene,Shot,Size,database,read,revision,store
from .assets import verify
from .render import DEFAULTS,SCENERY,frame

class Conflict(ValueError):
    """The head moved. Carries what a client needs to reapply its edit or keep a branch."""
    def __init__(self,project,latest,changed):
        self.latest,self.changed=latest,changed
        super().__init__(f'Conflict. {project} is now at {latest}. Changed since your base: {", ".join(changed) or "nothing"}. '
                         'Nothing was saved. Reapply your operations with the latest revision as base_revision, '
                         'or pass a new branch ID to keep both versions.')

def find_shot(draft,name):
    for shot in draft['shots']:
        if shot['id']==name:
            return shot
    raise ValueError(f'No shot {name}. Shots are {", ".join(shot["id"] for shot in draft["shots"])}')

def find_node(draft,name,shot):
    """Shots may reuse a node ID, so the shot is required only when the ID alone is ambiguous."""
    shots=[find_shot(draft,shot)] if shot else draft['shots']
    hits=[(s,node) for s in shots for node in s['layers'] if node['id']==name]
    if not hits:
        raise ValueError(f'No node {name} in {", ".join(s["id"] for s in shots)}')
    if len(hits)>1:
        raise ValueError(f'{name} is in {", ".join(s["id"] for s,_ in hits)}. Name the shot')
    return hits[0]

def index_of(items,name):
    for i,item in enumerate(items):
        if item['id']==name:
            return i
    raise ValueError(f'{name} is not in {", ".join(item["id"] for item in items)}')

def close_gaps(draft):
    """Place every shot after the one before it, less the crossfade they share. A new first shot has nothing to blend with."""
    clock=0
    for i,shot in enumerate(draft['shots']):
        if not i: shot.pop('crossfade',None)
        length=shot['end']-shot['start']
        shot['start']=clock-shot.get('crossfade',0)
        clock=shot['end']=shot['start']+length

def recenter(layers,old,new):
    """Keep every layer at its distance from the middle when the canvas changes shape. Scenery finds its own place."""
    for layer in layers:
        if layer['kind'] in (*SCENERY,'sky','backdrop'): continue
        for name,a,b in zip('xy',CANVAS[old],CANVAS[new]):
            keys=layer['tracks'].get(name)
            if keys:
                layer['tracks'][name]=[{**key,'value':key['value']+(b-a)/2} for key in keys]
            elif layer['kind'] not in DEFAULTS:  # A preset without a track rests in the corner, not in the middle.
                layer['tracks'][name]=[{'frame':0,'value':(b-a)/2}]
    return layers

# Each operation edits a plain draft and returns the shot it touched. Project validates the final draft.

FIELDS={'color','text','size','weight','align','asset','style','facing','speech'}
LOOK={'look','props'}
OPTIONAL={'bones','still'}  # Fields of a model that are left out of the file while they are empty.

class SetProperty(Record):
    """Set one property. A number replaces the whole track with a constant. A key list replaces its animation."""
    op: Literal['set']
    node: Name
    shot: Name|None = Field(None,description='Needed only when several shots contain the node')
    property: Literal['color','x','y','scale','yaw','opacity','orbit','elevation','distance','light',
                      'text','size','weight','align','asset','style','facing','speech','bones','still','look','props','time']
    value: bool|str|float|list[Key]|dict[str,bool|int|float|str|list[str]|list[float]|None]|None = Field(
        description='For props, only the ones to change. null puts one back to its default, and also removes a track. A new look starts from its own defaults')

    def apply(self,draft):
        shot,node=find_node(draft,self.node,self.shot)
        if self.property in FIELDS:
            if self.property not in node:
                raise ValueError(f'{self.node} is a {node["kind"]} and has no {self.property}')
            node[self.property]=self.value
        elif self.property in OPTIONAL:
            if node['kind']!='model':
                raise ValueError(f'{self.node} is a {node["kind"]} and has no {self.property}')
            node[self.property]=self.value or ({} if self.property=='bones' else False)
        elif self.property in LOOK:
            if node['kind']!='look':
                raise ValueError(f'{self.node} is a {node["kind"]} and has no {self.property}')
            if self.property=='look': node.update(look=self.value,props={})
            elif not isinstance(self.value,dict): raise ValueError('props takes names with values')
            else: node['props']={name:value for name,value in {**node['props'],**self.value}.items() if value is not None}
        elif self.value is None:
            node['tracks'].pop(self.property,None)  # Back to where the layer rests, or to the own speed of a look.
        elif not isinstance(self.value,(int,float,list)) or isinstance(self.value,bool):
            raise ValueError(f'{self.property} takes a number or a list of keys')
        elif isinstance(self.value,list):
            node['tracks'][self.property]=[key.model_dump() for key in self.value]
        else:
            node['tracks'][self.property]=[{'frame':0,'value':self.value}]
        return shot['id']

class SetActions(Record):
    """Replace everything a puppet or a rigged model performs."""
    op: Literal['set_actions']
    node: Name
    shot: Name|None = Field(None,description='Needed only when several shots contain the node')
    actions: list[Action] = Field(max_length=32)

    def apply(self,draft):
        shot,node=find_node(draft,self.node,self.shot)
        if 'actions' not in node:
            raise ValueError(f'{self.node} is a {node["kind"]} and cannot perform')
        node['actions']=[action.model_dump() for action in self.actions]
        return shot['id']

class SetAudio(Record):
    """Add a sound to a shot, or replace the one with the same ID."""
    op: Literal['set_audio']
    shot: Name
    cue: Cue

    def apply(self,draft):
        cues=find_shot(draft,self.shot).setdefault('audio',[])
        cues[:]=[cue for cue in cues if cue['id']!=self.cue.id]+[self.cue.model_dump()]
        return self.shot

class RemoveAudio(Record):
    op: Literal['remove_audio']
    shot: Name
    cue: Name

    def apply(self,draft):
        cues=find_shot(draft,self.shot).get('audio',[])
        cues.pop(index_of(cues,self.cue))
        return self.shot

class SetOutput(Record):
    """Change the resolution, the shape or both. A new resolution moves nothing. A new shape changes the canvas to
    720 x 1280 units for portrait or 1280 x 720 for landscape. Every layer then keeps its distance from the middle,
    so set x, y and scale again for whatever falls outside."""
    op: Literal['set_output']
    resolution: Literal[720,1080]|None = Field(None,description='The shorter side in pixels')
    shape: Literal['landscape','portrait']|None = None

    @model_validator(mode='after')
    def check(self):
        if not self.resolution and not self.shape:
            raise ValueError('set_output needs a resolution, a shape or both')
        return self

    def apply(self,draft):
        old=Size(**draft['size'])
        new=Size.make(self.shape or old.shape,self.resolution or old.short)
        draft['size']=new.model_dump()
        if new.shape!=old.shape:
            for shot in draft['shots']: recenter(shot['layers'],old.shape,new.shape)

class AddNode(Record):
    """Add a layer to a shot, on top unless below names the layer it should sit under."""
    op: Literal['add_node']
    shot: Name
    node: Layer
    below: Name|None = None

    def apply(self,draft):
        layers=find_shot(draft,self.shot)['layers']
        layers.insert(index_of(layers,self.below) if self.below else len(layers),self.node.model_dump())
        return self.shot

class RemoveNode(Record):
    op: Literal['remove_node']
    node: Name
    shot: Name|None = Field(None,description='Needed only when several shots contain the node')

    def apply(self,draft):
        shot,node=find_node(draft,self.node,self.shot)
        shot['layers'].remove(node)
        return shot['id']

class AddShot(Record):
    """Add a saved version 1 scene as a shot, at the end unless before names a shot. Later shots move.
    Scenes are landscape. In a portrait project the layers keep their distance from the middle."""
    op: Literal['add_shot']
    shot: Name
    scene: Revision
    before: Name|None = None

    def apply(self,draft):
        scene=read(self.scene)
        if not isinstance(scene,Scene):
            raise ValueError('add_shot takes a revision from save_scene')
        rate=Rate(**draft['rate'])
        if scene.fps*rate.den!=rate.num:
            raise ValueError(f'The scene runs at {scene.fps} fps and the project at {rate}')
        shots=draft['shots']
        layers=scene.model_dump()['layers']
        shape=Size(**draft['size']).shape
        if shape!='landscape': recenter(layers,'landscape',shape)
        shots.insert(index_of(shots,self.before) if self.before else len(shots),
                     {'id':self.shot,'start':0,'end':scene.frames,'layers':layers,
                      'audio':[cue.model_dump() for cue in scene.audio]})
        close_gaps(draft)
        return self.shot

class RemoveShot(Record):
    """Remove a shot. Later shots move up."""
    op: Literal['remove_shot']
    shot: Name

    def apply(self,draft):
        draft['shots'].remove(find_shot(draft,self.shot))
        close_gaps(draft)
        return self.shot

class ResizeShot(Record):
    """Change a shot's length. Later shots move. Keys past the new end must be reset in the same patch."""
    op: Literal['resize_shot']
    shot: Name
    frames: int = Field(ge=1,le=360)

    def apply(self,draft):
        shot=find_shot(draft,self.shot)
        shot['end']=shot['start']+self.frames
        close_gaps(draft)
        return self.shot

class SetCrossfade(Record):
    """Blend a shot in over the last frames of the shot before it. Both keep moving meanwhile, so later shots move up
    and the project gets that much shorter. 12 frames is half a second at 24 fps. 0 makes it a cut again."""
    op: Literal['set_crossfade']
    shot: Name = Field(description='The shot that appears')
    frames: int = Field(ge=0,le=359)

    def apply(self,draft):
        shot=find_shot(draft,self.shot)
        if self.frames and shot is draft['shots'][0]:
            raise ValueError(f'{self.shot} is the first shot, so nothing can crossfade into it')
        shot['crossfade']=self.frames
        close_gaps(draft)
        return self.shot

Operation = Annotated[SetProperty|SetActions|SetAudio|RemoveAudio|SetOutput|AddNode|RemoveNode|AddShot|RemoveShot|ResizeShot|SetCrossfade,Field(discriminator='op')]
Operations = Annotated[list[Operation],Field(min_length=1,max_length=64)]

def changes(old,new):
    """Name every difference as shot, shot.property, shot/node or shot/node.property."""
    found=['size'] if old.size!=new.size else []
    if old.size.shape!=new.size.shape: found.append('shape')  # Every x and y now counts on another canvas.
    before,after=({shot['id']:shot for shot in doc.model_dump()['shots']} for doc in (old,new))
    for sid in dict.fromkeys([*before,*after]):
        if sid not in before or sid not in after:
            found.append(sid)
            continue
        a,b=before[sid],after[sid]
        found+=[f'{sid}.{name}' for name in ('start','end','crossfade') if a.get(name,0)!=b.get(name,0)]
        sounds=[{cue['id']:cue for cue in shot.get('audio',[])} for shot in (a,b)]
        found+=[f'{sid}/{cid}' for cid in dict.fromkeys([*sounds[0],*sounds[1]]) if sounds[0].get(cid)!=sounds[1].get(cid)]
        left,right=({node['id']:node for node in shot['layers']} for shot in (a,b))
        if [i for i in left if i in right]!=[i for i in right if i in left]:
            found.append(f'{sid}.order')
        for nid in dict.fromkeys([*left,*right]):
            if nid not in left or nid not in right:
                found.append(f'{sid}/{nid}')
                continue
            x,y=({**{k:v for k,v in n.items() if k not in ('tracks','props')},**n['tracks'],**{f'props.{k}':v for k,v in n.get('props',{}).items()}}
                 for n in (left[nid],right[nid]))
            found+=[f'{sid}/{nid}.{name}' for name in dict.fromkeys([*x,*y]) if x.get(name)!=y.get(name)]
    return found

def commit(doc,base=None):
    """Move the project head to doc, but only from base. A new project has no base."""
    rev=revision(doc)
    verify(doc)  # Opens its own transaction, so it has to come first.
    with database() as db:
        row=db.execute('SELECT revision FROM heads WHERE project=?',(doc.id,)).fetchone()
        head=row['revision'] if row else None
        if head==rev:
            return rev  # A client that lost the first reply is retrying the same edit.
        if head!=base:
            if base is None:
                raise ValueError(f'Project {doc.id} already exists at {head}')
            if head is None:
                raise ValueError(f'Project {doc.id} is not in this workspace')
            raise Conflict(doc.id,head,changes(read(base),read(head)))
        store(doc)
        db.execute('INSERT INTO heads VALUES(?,?,?) ON CONFLICT(project) DO UPDATE '
                   'SET revision=excluded.revision,updated=excluded.updated',(doc.id,rev,time.time()))
    return rev

def patch(base,operations,branch=None):
    """Apply every operation or none. Returns the new revision, its project and the shots touched."""
    project=read(base)
    if not isinstance(project,Project):
        raise ValueError('This is a version 1 scene. Migrate it to a project first')
    draft=project.model_dump()
    touched=[op.apply(draft) for op in operations]
    draft.update(parent=base,id=branch or project.id)
    edited=Project.model_validate(draft)
    return {'revision':commit(edited,None if branch else base),'project':edited.id,'shots':[name for name in dict.fromkeys(touched) if name]}

def restore(base,target):
    """Undo or redo. Copies the content of an earlier revision into a new one, so history only grows."""
    now,then=read(base),read(target)
    if not isinstance(now,Project) or not isinstance(then,Project) or now.id!=then.id:
        raise ValueError('Both revisions must belong to the same project')
    return {'revision':commit(then.model_copy(update={'parent':base}),base),'project':now.id,'changed':changes(now,then)}

def history(rev,limit=50):
    """Walk the parents of a revision, newest first, with the fields each one changed."""
    found,doc=[],read(rev)
    while isinstance(doc,Project) and len(found)<limit:
        parent=read(doc.parent) if doc.parent else None
        found.append({'revision':rev,'parent':doc.parent,'changed':changes(parent,doc) if isinstance(parent,Project) else ['created']})
        rev,doc=doc.parent,parent
    return found

def stand_in(pose,size):
    """A flat color that encodes the pose of a model or a look. It shows any drift without opening an engine."""
    code=hashlib.sha256(json.dumps(pose).encode()).digest()
    return Image.new('RGBA',size,(*code[:3],255))

def reference_frames(scene,limit=12):
    """First, last and key poses, thinned when a track has a key on every frame."""
    keys={k.frame for layer in scene.layers for keys in layer.tracks.values() for k in keys}
    frames=sorted({0,scene.frames-1}|{k for k in keys if k<scene.frames})
    return sorted({*frames[::ceil(len(frames)/limit)],frames[-1]})

def migrate(rev,project,shot='main'):
    """Wrap a version 1 scene in a one-shot project. Its head appears only after reference frames match."""
    scene=read(rev)
    if not isinstance(scene,Scene):
        raise ValueError('This revision is already a version 2 project')
    doc=Project(version=2,id=project,parent=rev,rate=scene.rate,size=Size(width=1280,height=720),color_space='srgb',
                shots=[Shot(id=shot,start=0,end=scene.frames,layers=scene.layers,audio=scene.audio)])
    for i in reference_frames(scene):
        if frame(scene,i,stand_in).tobytes()!=frame(doc,i,stand_in).tobytes():
            raise ValueError(f'Frame {i} changed during migration, so {project} was not created')
    return commit(doc)

def projects():
    """List every project with its current head, so a new session can continue without a copied ID."""
    with database() as db:
        rows=db.execute('SELECT * FROM heads ORDER BY updated DESC').fetchall()
    result=[]
    for row in rows:
        doc=read(row['revision'])
        result.append({'project':doc.id,'revision':row['revision'],'rate':str(doc.rate),'frames':doc.frames,
                       'width':doc.size.width,'height':doc.size.height,
                       'shots':[{'id':shot.id,'start':shot.start,'end':shot.end} for shot in doc.shots]})
    return result
