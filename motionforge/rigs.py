"""Skeletons in imported GLB files. Finds which bone is which limb and measures the figure, so the clip library can
plan steps that fit it. Reads the file directly, because checks and the timeline must not wait for Blender."""
import base64
from functools import lru_cache
import json
from math import acos,atan2,degrees,hypot,isfinite
import re
import struct
from . import lips
from .core import ROLES,folder
from .motion import PIP,Build

# Names for one limb in common rigs, best first. Mixamo calls the shin Leg and the upper arm Arm, and Maya names joints.
WORDS={'thigh':('thigh','upleg','upperleg','legupper','hip'),'shin':('shin','calf','lowerleg','lowleg','leglower','leg','knee'),
       'foot':('foot','ankle'),'toe':('toe','toebase','toes','ball'),
       'upper_arm':('upperarm','uparm','armupper','arm','shldr','shoulder'),'forearm':('forearm','lowerarm','lowarm','armlower','elbow'),
       'hand':('hand','wrist')}
SIDES={**dict.fromkeys(('left','l','lft','lf'),'l'),**dict.fromkeys(('right','r','rgt','rt'),'r')}
# Prefixes that say which program made the bone, not what it is.
NOISE={'mixamorig','j','bip','biped','valve','b','c','def','bone','joint','jnt','jt','skeleton','skel','sk','cc','base','bind','armature','character','bend'}
VRM={'thigh':'UpperLeg','shin':'LowerLeg','foot':'Foot','toe':'Toes','upper_arm':'UpperArm','forearm':'LowerArm','hand':'Hand'}
NEEDED=('thigh','shin','foot','upper_arm','forearm')
# Face shapes by the end of their name: ARKit, Ready Player Me, VRoid and plain names.
SHAPES={'open':('jawopen','mouthopen','visemeaa','fclmtha','moutha','vrcvaa','aa'),
        'blink':('fcleyeclose','eyesclosed','eyeclosed','eyesclose','blink','eyeblinkleft','eyeblinkright','eyeblinkl','eyeblinkr','blinkleft','blinkright','blinkl','blinkr')}

class Unfit(ValueError):
    """A reason why a model cannot perform, worded to follow 'The model'."""

def product(a,b): return tuple(tuple(sum(a[i][k]*b[k][j] for k in range(4)) for j in range(4)) for i in range(4))
def apply(m,v): return tuple(m[i][0]*v[0]+m[i][1]*v[1]+m[i][2]*v[2]+m[i][3] for i in range(3))
def columns(values): return tuple(tuple(values[j*4+i] for j in range(4)) for i in range(4))
UNIT=columns([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])

def inverse(m):
    (a,b,c,x),(d,e,f,y),(g,h,i,z)=m[:3]
    det=a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g)
    if abs(det)<1e-30: raise Unfit('has a damaged skeleton')
    r=[[(e*i-f*h)/det,(c*h-b*i)/det,(b*f-c*e)/det],[(f*g-d*i)/det,(a*i-c*g)/det,(c*d-a*f)/det],[(d*h-e*g)/det,(b*g-a*h)/det,(a*e-b*d)/det]]
    return (*(tuple(row+[-(row[0]*x+row[1]*y+row[2]*z)]) for row in r),(0,0,0,1))

def rigid(m):
    """Drop the scale, as Blender does for the rest pose of a bone."""
    size=[hypot(*(m[i][j] for i in range(3))) or 1 for j in range(3)]
    return (*(tuple([m[i][j]/size[j] for j in range(3)]+[m[i][3]]) for i in range(3)),(0,0,0,1))

def local(node):
    if 'matrix' in node: return columns(node['matrix'])
    x,y,z,w=node.get('rotation',(0,0,0,1))
    s,t=node.get('scale',(1,1,1)),node.get('translation',(0,0,0))
    r=((1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)),(2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)),(2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)))
    return (*(tuple([r[i][j]*s[j] for j in range(3)]+[t[i]]) for i in range(3)),(0,0,0,1))

def parts(data):
    """The JSON and the binary block of a GLB file."""
    size=int.from_bytes(data[12:16],'little')
    return json.loads(data[20:20+size]),data[28+size:]

NUMBERS={5120:('b',127),5121:('B',255),5122:('h',32767),5123:('H',65535),5126:('f',1)}

def values(body,block,index,size,most=None):
    """Tuples of an accessor, thinned to at most the given number. None when they are compressed."""
    spot=body['accessors'][index]
    view=body['bufferViews'][spot['bufferView']] if 'bufferView' in spot else {'extensions':1}
    if 'extensions' in view or 'sparse' in spot: return None
    uri=body['buffers'][view['buffer']].get('uri')
    data=base64.b64decode(uri.split(',',1)[1]) if uri else block
    kind,full=NUMBERS[spot['componentType']]
    form=struct.Struct(f'<{size}{kind}')
    at,step=view.get('byteOffset',0)+spot.get('byteOffset',0),view.get('byteStride',form.size)
    found=[form.unpack_from(data,at+i*step) for i in range(0,spot['count'],max(1,spot['count']//most) if most else 1)]
    return [tuple(v/full for v in item) for item in found] if spot.get('normalized') else found

def matrices(body,block,index):
    found=values(body,block,index,16)
    if not found: raise Unfit('has a skeleton in a compressed format. Export it without mesh compression')
    return list(map(columns,found))

def rest(body,block,parents):
    """Every node of the scene in the pose the skin was bound in. Follows the same rules as Blender's importer."""
    nodes,inverses,binds=body['nodes'],{None:UNIT},[]
    for skin in body['skins']:
        binds.append(matrices(body,block,skin['inverseBindMatrices']) if 'inverseBindMatrices' in skin else None)
        if not binds[-1]: continue
        top=skin.get('skeleton')
        if top is not None: inverses.setdefault(parents.get(top) if top in skin['joints'] else top,UNIT)
        inverses.update(zip(skin['joints'],binds[-1]))
    joints={j for skin in body['skins'] for j in skin['joints']}
    world={}
    def visit(index,above):
        step=local(nodes[index])
        if index in joints:
            up=parents.get(index)
            if index in inverses and up in inverses: step=product(inverses[up],inverse(inverses[index]))
            step=rigid(step)
        world[index]=product(above,step)
        for child in nodes[index].get('children',[]): visit(child,world[index])
    for index in body['scenes'][body.get('scene',0)].get('nodes',[]): visit(index,UNIT)
    return world,binds,joints

def surface(body,block,world,binds):
    """Points of every mesh in that pose. A compressed mesh gives only the corners of the box that glTF stores with it."""
    found=[]
    for index,place in world.items():
        node=body['nodes'][index]
        if 'mesh' not in node: continue
        if 'skin' in node and binds[node['skin']]:
            place=product(world[body['skins'][node['skin']]['joints'][0]],binds[node['skin']][0])
        for piece in body['meshes'][node['mesh']]['primitives']:
            spot=body['accessors'][piece['attributes']['POSITION']]
            points=None if 'KHR_draco_mesh_compression' in piece.get('extensions',{}) else values(body,block,piece['attributes']['POSITION'],3,20000)
            if not points and 'min' in spot:
                low,high=spot['min'],spot['max']
                points=[(x,y,z) for x in (low[0],high[0]) for y in (low[1],high[1]) for z in (low[2],high[2])]
            found+=[apply(place,point) for point in points or []]
    return found

def words(name):
    """Split a bone name into its side and the words that describe it."""
    side,rest_=None,[]
    for word in re.findall(r'[A-Z]+(?![a-z])|[A-Z]?[a-z]+',name.rsplit(':',1)[-1]):
        word=word.lower()
        if word in SIDES: side=SIDES[word]
        elif word not in NOISE: rest_.append(word)
    whole=''.join(rest_)
    known={word for group in WORDS.values() for word in group}
    for prefix in ('left','right','l','r'):
        if not side and whole.startswith(prefix) and whole[len(prefix):] in known: side,whole=prefix[0],whole[len(prefix):]
    return side,whole,rest_

def humanoid(body):
    """The bone list that VRM avatars carry."""
    kinds=body.get('extensions',{})
    listed=kinds.get('VRMC_vrm',kinds.get('VRM',{})).get('humanoid',{}).get('humanBones',{})
    listed={item['bone']:item for item in listed} if isinstance(listed,list) else listed
    found={f'{role}_{side[0].lower()}':listed[side+name]['node'] for role,name in VRM.items() for side in ('left','right') if side+name in listed}
    if 'head' in listed: found['head']=listed['head']['node']
    return found

def match(body,joints,parents,chosen):
    """Name each limb. A choice by the user wins, then the VRM list, then bone names, then numbered chains."""
    names={i:body['nodes'][i].get('name',f'node {i}') for i in joints}
    def depth(i): return 0 if parents.get(i) is None else 1+depth(parents[i])
    order=sorted(joints,key=lambda i:(depth(i),i))
    read={i:words(names[i]) for i in order}
    found={}
    for role,options in WORDS.items():
        for side in 'lr':
            hits=(i for word in options for i in order if read[i][:2]==(side,word))
            first=next(hits,None)
            if first is not None: found[f'{role}_{side}']=first
    for kinds,line_of in ((('leg','foot','toe'),('thigh','shin','foot','toe')),(('arm','hand'),('upper_arm','forearm','hand'))):
        for side in 'lr':
            if all(f'{role}_{side}' in found for role in line_of[:3]): continue
            line=[i for i in order if read[i][0]==side and set(read[i][2])<=set(kinds) and read[i][2]]
            if line_of[0]=='upper_arm' and len(line)==4: line=line[1:]  # The first one is the collar bone.
            if 3<=len(line)<=len(line_of) and all(parents.get(b)==a for a,b in zip(line,line[1:])):
                found.update({f'{role}_{side}':i for role,i in zip(line_of,line)})
    head=next((i for i in order if read[i][1]=='head'),None) or next((i for i in reversed(order) if read[i][1]=='neck'),None)
    if head is not None: found['head']=head
    found.update({role:i for role,i in humanoid(body).items() if i in joints})
    for role,name in chosen:
        hits=[i for i in order if names[i]==name]
        if not hits: raise Unfit(f'has no bone called {name}')
        found[role]=hits[0]
    return found,[names[i] for i in order]

def trunk(found,parents):
    """The bones that carry the limbs. Taken from the tree, because their names and number differ most between rigs."""
    def line(i): return [i]+(line(parents[i]) if parents.get(i) is not None else [])
    def shared(*items): return next((i for i in line(items[0]) if all(i in line(other) for other in items[1:])),None)
    def between(top,low): return [i for i in reversed(line(low)) if i in line(low)[:line(low).index(top)]]
    chest=shared(found['upper_arm_l'],found['upper_arm_r'])
    pelvis=None if chest is None else shared(found['thigh_l'],found['thigh_r'],chest)
    base=None if pelvis is None else shared(chest,found['head'])
    if base is None: raise Unfit('has limbs that hang on separate skeletons')
    return {'pelvis':pelvis,'spine':between(pelvis,chest),'neck':between(base,found['head'])}

def measure(found,spots,points):
    """Proportions in body heights, and where the figure stands in the file."""
    def at(role,side): return spots[found[f'{role}_{side}']]
    def gap(a,b): return hypot(*(p-q for p,q in zip(a,b)))
    def both(value): return (value('l')+value('r'))/2
    if not points: raise Unfit('has no visible mesh')
    floor,top=min(p[2] for p in points),max(p[2] for p in points)
    left=[p-q for p,q in zip(at('thigh','l'),at('thigh','r'))][:2]
    if 'toe_l' in found and 'toe_r' in found:
        toes=[both(lambda s:at('toe',s)[i]-at('foot',s)[i]) for i in (0,1)]
        if left[1]*toes[0]-left[0]*toes[1]<0:  # The names count from the viewer's side.
            swap={role:role[:-1]+{'l':'r','r':'l'}[role[-1]] if role[-2:] in ('_l','_r') else role for role in found}
            return measure({swap[role]:i for role,i in found.items()},spots,points)
    wide,tall=hypot(*left),top-floor
    middle=[both(lambda s:at('thigh',s)[i]) for i in range(3)]
    head=spots[found['head']]
    if wide<1e-6 or tall<1e-6 or head[2]-middle[2]<.7*gap(head,middle) or middle[2]<=both(lambda s:at('foot',s)[2]):
        raise Unfit('does not stand upright on two legs')
    left=[v/wide for v in left]
    size=lambda a,b:both(lambda s:gap(at(a,s),at(b,s)))/tall
    ankle=(both(lambda s:at('foot',s)[2])-floor)/tall
    legs=size('thigh','shin'),size('shin','foot')
    hip=ankle+sum(legs)*.99  # Straight knees look locked, and a step needs a little spare length.
    stance=abs(sum((p-q)*v for p,q,v in zip(at('foot','l'),at('foot','r'),left)))/2/tall
    half=wide/2/tall
    toe=size('foot','toe') if 'toe_l' in found and 'toe_r' in found else hip*.15
    # The front of the shoes decides how high a tipped foot must rise.
    shoes=[p[0]*left[1]-p[1]*left[0] for p in points if p[2]<floor+tall*.03]
    sole=max(shoes)/tall-both(lambda s:at('foot',s)[0]*left[1]-at('foot',s)[1]*left[0])/tall if len(points)>1000 else toe*1.4
    arms,shoulders=size('upper_arm','forearm'),gap(at('upper_arm','l'),at('upper_arm','r'))/2/tall
    lower=size('forearm','hand') if 'hand_l' in found and 'hand_r' in found else arms*.9
    # The hands of a figure with narrow shoulders or wide legs would sink into its thighs.
    spread=min(max((half+.08-shoulders)/(arms+lower/2),PIP.spread),.6)
    # Long arms, as robots and cartoon animals have them, bend until the fingers clear the ground.
    def fingers(s):
        elbow,wrist=at('forearm',s),at('hand',s) if 'hand_l' in found and 'hand_r' in found else None
        way=[a-b for a,b in zip(wrist,elbow)] if wrist else [a-b for a,b in zip(elbow,at('upper_arm',s))]
        way=[v/(hypot(*way) or 1) for v in way]
        along=[(sum((a-b)*v for a,b,v in zip(p,elbow,way)),p) for p in points]
        return max((t for t,p in along if t>0 and gap(p,elbow)**2-t*t<(tall*.12)**2),default=0)/tall
    height=(both(lambda s:at('upper_arm',s)[2])-floor)/tall
    grip=max(both(fingers),lower)
    fold=acos(min(1,max(.2,(height-arms-.075)/grip)))
    # A waving hand swings toward the head, so a wide head needs a forearm that leans out.
    crown=[abs((p[0]-middle[0])*left[0]+(p[1]-middle[1])*left[1]) for p in points if p[2]>head[2]+(top-head[2])*.25]
    inward=min(.9,(max(crown,default=0)/tall+.05-shoulders-.93*arms)/grip)
    clear=min(max(0,inward/(1-min(inward,.9)**2)**.5+.3),1.2) if inward>-.9 else 0
    build=Build(thigh=legs[0],shin=legs[1],ankle=ankle,hip=hip,hip_width=half,stance=min(max(stance,half*.7),half*1.25),
                shoulder=height,shoulder_width=shoulders,
                upper_arm=arms,forearm=lower,
                neck=(head[2]-floor)/tall,crown=1.0,toe=toe,sole=min(max(sole,toe*.8),.3),stride=PIP.stride*hip/PIP.hip,spread=spread,fold=fold,clear=clear)
    place={'height':tall,'floor':floor,'middle':middle[:2],'yaw':degrees(atan2(left[1],left[0]))}
    return found,build,place

def face(body):
    """Names of the shapes that open the mouth and close the eyes."""
    listed=targets(body)
    found={}
    for part,ends in SHAPES.items():
        for end in ends:
            hits=[name for name in dict.fromkeys(listed) if (key:=re.sub('[^a-z]','',name.lower()))==end or len(end)>3 and key.endswith(end)]
            if not hits: continue
            found[part]=[*dict.fromkeys([*found.get(part,[]),*hits])]
            if not end.endswith(('left','right','kl','kr')): break
    if 'open' not in found and (kit:=mouths(body)): found['open']=kit[1].get('aa') or kit[1]['jawOpen']
    return found

def titles(mesh):
    """The names of the shapes of one mesh. Some VRM exporters keep them one level deeper."""
    return next((names for item in (mesh,*mesh.get('primitives',[])[:1]) if (names:=(item.get('extras') or {}).get('targetNames'))),[])

def targets(body): return [name for mesh in body['meshes'] for name in titles(mesh)]

def mouths(body):
    """The set of mouth shapes of a face. A VRM file says which of its shapes are the five vowels, whatever their names are."""
    found=lips.kit(targets(body))
    if found: return found
    old=body.get('extensions',{}).get('VRM',{}).get('blendShapeMaster',{}).get('blendShapeGroups',[])
    new=body.get('extensions',{}).get('VRMC_vrm',{}).get('expressions',{}).get('preset',{})
    groups={**{item.get('presetName'):[(bind['mesh'],bind['index']) for bind in item.get('binds',[])] for item in old},
            **{name:[(body['nodes'][bind['node']]['mesh'],bind['index']) for bind in item.get('morphTargetBinds',[])] for name,item in new.items()}}
    parts={vowel:[titles(body['meshes'][mesh])[index] for mesh,index in groups[name]] for vowel,names in
           (('aa',('a','aa')),('I',('i','ih')),('U',('u','ou')),('E',('e','ee')),('O',('o','oh'))) for name in names if groups.get(name)}
    return ('vowels',parts) if len(parts)==5 else None

@lru_cache(maxsize=256)
def read(key,chosen=()):
    """Everything known about the skeleton of an asset. ready says whether it can perform, and why explains a no.
    chosen holds pairs of a role and a bone name that replace the automatic match."""
    path=folder('assets')/f'{key}.glb'
    if not path.is_file(): raise ValueError(f'The file for asset {key} is missing from {path.parent}')
    report={'ready':False,'why':None,'bones':{},'missing':[],'names':[]}
    try:
        body,block=parts(path.read_bytes())
        if not body.get('skins'): raise Unfit('has no skeleton')
        parents={child:i for i,node in enumerate(body['nodes']) for child in node.get('children',[])}
        world,binds,joints=rest(body,block,parents)
        found,report['names']=match(body,joints,parents,chosen)
        name=lambda i:body['nodes'][i].get('name',f'node {i}')
        report['bones']={role:name(i) for role,i in found.items()}
        report['missing']=[role for role in ROLES if role not in found and role.rsplit('_',1)[0] in (*NEEDED,'head')]
        if report['missing']: raise Unfit(f'has no bone that could be {", ".join(report["missing"])}')
        # glTF points Y up and Z toward the viewer. The stage points Z up and Y away.
        turn=lambda p:(p[0],-p[2],p[1])
        found,build,place=measure(found,{i:turn([world[i][k][3] for k in range(3)]) for i in joints},[turn(p) for p in surface(body,block,world,binds)])
        body_bones=trunk(found,parents)
        if not all(map(isfinite,(*build,*place['middle'],place['yaw'],place['height'],place['floor']))): raise Unfit('has a damaged skeleton')
    except Unfit as error:
        return {**report,'why':str(error)}
    except (ValueError,LookupError,TypeError,AttributeError,ArithmeticError,RecursionError,struct.error):
        return {**report,'why':'has a damaged skeleton'}  # Files come from anywhere, and one bad file must not hide the library.
    fine=lambda v:round(v,6)
    return {**report,'ready':True,'bones':{role:name(i) for role,i in found.items()},'build':Build(*map(fine,build)),
            'stage':{'bones':{**found,**body_bones},'place':{k:[*map(fine,v)] if isinstance(v,list) else fine(v) for k,v in place.items()},'face':face(body)},'kit':mouths(body)}

def kit(layer):
    """The mouth shapes in the file of an imported character, if it has a set that can follow words."""
    if layer.kind=='puppet' or len(layer.asset)!=24: return None
    return read(layer.asset,tuple(sorted(layer.bones.items()))).get('kit')

def figure(layer):
    """The proportions of a layer that can perform, and what the stage needs to move it if it was imported.
    Both are None for anything without a body."""
    if layer.kind=='puppet' or layer.asset=='pip': return PIP,None
    if layer.asset=='lens' or layer.still: return None,None
    rig=read(layer.asset,tuple(sorted(layer.bones.items())))
    return (rig['build'],rig['stage']) if rig['ready'] else (None,None)
