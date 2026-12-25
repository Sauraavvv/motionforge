"""Small rigged GLB files made from boxes, so tests need no downloads."""
import json
import struct

# Role, parent, and position in meters. The figure faces +Z as glTF asks, so its left is on +X. It stands 1.8 m tall.
TRUNK=[('hips',None,(0,1.0,0)),('spine','hips',(0,1.15,0)),('chest','spine',(0,1.3,0)),('neck','chest',(0,1.5,0)),('head','neck',(0,1.58,0))]
LIMBS=[('collar','chest',(.05,1.45,0)),('upper_arm','collar',(.18,1.45,0)),('forearm','upper_arm',(.44,1.45,0)),('hand','forearm',(.68,1.45,0)),
       ('thigh','hips',(.1,.95,0)),('shin','thigh',(.1,.52,.01)),('foot','shin',(.1,.09,0)),('toe','foot',(.1,.03,.13))]
MIXAMO={'hips':'mixamorig:Hips','spine':'mixamorig:Spine','chest':'mixamorig:Spine1','neck':'mixamorig:Neck','head':'mixamorig:Head',
        'collar':'mixamorig:{Left}Shoulder','upper_arm':'mixamorig:{Left}Arm','forearm':'mixamorig:{Left}ForeArm','hand':'mixamorig:{Left}Hand',
        'thigh':'mixamorig:{Left}UpLeg','shin':'mixamorig:{Left}Leg','foot':'mixamorig:{Left}Foot','toe':'mixamorig:{Left}ToeBase'}
UNREAL={'hips':'pelvis','spine':'spine_01','chest':'spine_02','neck':'neck_01','head':'head','collar':'clavicle_{l}','upper_arm':'upperarm_{l}',
        'forearm':'lowerarm_{l}','hand':'hand_{l}','thigh':'thigh_{l}','shin':'calf_{l}','foot':'foot_{l}','toe':'ball_{l}'}
RIGIFY={'hips':'DEF-spine','spine':'DEF-spine.001','chest':'DEF-spine.002','neck':'DEF-neck','head':'DEF-head','collar':'DEF-shoulder.{L}',
        'upper_arm':'DEF-upper_arm.{L}','forearm':'DEF-forearm.{L}','hand':'DEF-hand.{L}','thigh':'DEF-thigh.{L}','shin':'DEF-shin.{L}','foot':'DEF-foot.{L}','toe':'DEF-toe.{L}'}
CHAINS={'hips':'torso_1','spine':'torso_2','chest':'torso_3','neck':'neck_1','head':'neck_2','collar':'arm_joint_{L}_1','upper_arm':'arm_joint_{L}_2',
        'forearm':'arm_joint_{L}_3','hand':'arm_joint_{L}_4','thigh':'leg_joint_{L}_1','shin':'leg_joint_{L}_2','foot':'leg_joint_{L}_3','toe':'leg_joint_{L}_5'}
PLAIN={**{role:f'Bone.{i:03}' for i,role in enumerate(('hips','spine','chest','neck','head'))},
       **{role:f'Bone.{{l}}{i:02}' for i,(role,_,_) in enumerate(LIMBS,10)}}

def title(style,role,side):
    words={'l':{'Left':'Left','L':'L','l':'l'},'r':{'Left':'Right','L':'R','l':'r'}}[side or 'l']
    return style[role].format(**words)

def box(low,high):
    points=[(x,y,z) for x in (low[0],high[0]) for y in (low[1],high[1]) for z in (low[2],high[2])]
    faces=[(0,1,3),(0,3,2),(4,6,7),(4,7,5),(0,4,5),(0,5,1),(2,3,7),(2,7,6),(0,2,6),(0,6,4),(1,5,7),(1,7,3)]
    return points,faces

def figure(style=MIXAMO,size=1.0,skip=(),mirrored=False,crawl=False,turned=False,shapes=(),vrm=False,extra=None,reach=1.0,skull=1.0):
    """Bytes of a boxy character. skip leaves out limbs by role, mirrored swaps the names of left and right, crawl
    lays the trunk down like an animal, turned faces it backward, reach stretches the arms, and skull widens the head.
    shapes names face shapes that move nothing, or says how far each one moves the lower half of the head."""
    bones=[(role,None,parent,None,spot) for role,parent,spot in TRUNK]
    for side,sign in (('l',1),('r',-1)):
        for role,parent,(x,y,z) in LIMBS:
            if role in ('forearm','hand'): x=.18+(x-.18)*reach
            bones.append((role,side,parent,side if any(parent==r for r,_,_ in LIMBS) else None,(x*sign,y,z)))
    bones=[bone for bone in bones if bone[0] not in skip]
    def place(role,spot):
        x,y,z=spot
        if crawl and role in ('spine','chest','neck','head','collar','upper_arm','forearm','hand'):
            y,z=(1.0-(abs(x)-.18)*1.7,.45) if role in ('forearm','hand') else (1.0,(y-1.0)*1.2)
            x=min(max(x,-.18),.18)
        if turned: x,z=-x,-z
        return tuple(v*size for v in (x,y,z))
    spots=[place(role,spot) for role,*_,spot in bones]
    index={(role,side):i for i,(role,side,*_) in enumerate(bones)}
    flip={'l':'r','r':'l',None:None}
    nodes=[{'name':title(style,role,flip[side] if mirrored else side)} for role,side,*_ in bones]
    roots=[]
    for i,(role,side,parent,upper,_) in enumerate(bones):
        above=index.get((parent,upper))
        here=spots[above] if above is not None else (0,0,0)
        nodes[i]['translation']=[a-b for a,b in zip(spots[i],here)]
        if above is None: roots.append(i)
        else: nodes[above].setdefault('children',[]).append(i)
    # One box from each joint to the next. The head gets a skull and the feet get soles.
    points,faces,owners=[],[],[]
    def solid(owner,low,high):
        corners,sides=box([min(a,b) for a,b in zip(low,high)],[max(a,b) for a,b in zip(low,high)])
        faces.extend(tuple(len(points)+k for k in side) for side in sides)
        points.extend(corners); owners.extend([owner]*8)
    for i,(role,side,parent,upper,_) in enumerate(bones):
        above=index.get((parent,upper))
        if above is not None: solid(above,[v-.04*size for v in spots[above]],[v+.04*size for v in spots[i]])
        if role=='head': solid(i,[spots[i][0]-.09*size*skull,spots[i][1],spots[i][2]-.09*size],[spots[i][0]+.09*size*skull,spots[i][1]+.22*size,spots[i][2]+.09*size])
        if role=='foot':
            front=-.2*size if turned else .2*size
            solid(i,[spots[i][0]-.04*size,0,spots[i][2]-front*.3],[spots[i][0]+.04*size,.05*size,spots[i][2]+front])
        if role=='hand':
            out=(.12 if spots[i][0]>0 else -.12)*size*reach
            solid(i,[spots[i][0],spots[i][1]-.02*size,spots[i][2]-.03*size],[spots[i][0]+out,spots[i][1]+.02*size,spots[i][2]+.03*size])
    blocks,views,accessors=[],[],[]
    def store(form,rows,kind,target=None,**more):
        data=b''.join(struct.pack('<'+form,*row) for row in rows)
        views.append({'buffer':0,'byteOffset':sum(map(len,blocks)),'byteLength':len(data),**({'target':target} if target else {})})
        blocks.append(data+b'\0'*(-len(data)%4))
        accessors.append({'bufferView':len(views)-1,'componentType':{'f':5126,'H':5123,'I':5125}[form[-1]],'count':len(rows)*(3 if kind=='SCALAR' else 1),'type':kind,**more})
        return len(accessors)-1
    limits={'min':[min(p[k] for p in points) for k in range(3)],'max':[max(p[k] for p in points) for k in range(3)]}
    piece={'attributes':{'POSITION':store('3f',points,'VEC3',34962,**limits),'JOINTS_0':store('4H',[(o,0,0,0) for o in owners],'VEC4',34962),
                         'WEIGHTS_0':store('4f',[(1,0,0,0)]*len(owners),'VEC4',34962)},'indices':store('3H',faces,'SCALAR',34963),'material':0}
    mesh={'primitives':[piece]}
    if shapes:
        head=[i for i,owner in enumerate(owners) if owner==index['head',None]]
        chin={i for i in head if points[i][1]<min(points[j][1] for j in head)+.01*size}
        piece['targets']=[]
        for move in shapes.values() if isinstance(shapes,dict) else [(0,0,0)]*len(shapes):
            rows=[move if i in chin else (0,0,0) for i in range(len(points))]
            piece['targets'].append({'POSITION':store('3f',rows,'VEC3',34962,min=[min(0,v) for v in move],max=[max(0,v) for v in move])})
        mesh.update(extras={'targetNames':list(shapes)},weights=[0]*len(shapes))
    bind=store('16f',[(1,0,0,0,0,1,0,0,0,0,1,0,-x,-y,-z,1) for x,y,z in spots],'MAT4')
    nodes.append({'name':'Body','mesh':0,'skin':0})
    body={'asset':{'version':'2.0'},'scene':0,'scenes':[{'nodes':[*roots,len(nodes)-1]}],'nodes':nodes,'meshes':[mesh],
          'materials':[{'pbrMetallicRoughness':{'baseColorFactor':[.9,.4,.15,1],'metallicFactor':0}}],
          'skins':[{'joints':list(range(len(bones))),'inverseBindMatrices':bind}],'accessors':accessors,'bufferViews':views,
          'buffers':[{'byteLength':sum(map(len,blocks))}]}
    if vrm:
        names={'thigh':'UpperLeg','shin':'LowerLeg','foot':'Foot','toe':'Toes','upper_arm':'UpperArm','forearm':'LowerArm','hand':'Hand'}
        listed={{'l':'left','r':'right'}[side]+names[role]:{'node':i} for (role,side),i in index.items() if role in names}
        body['extensions']={'VRMC_vrm':{'humanoid':{'humanBones':{**listed,'head':{'node':index['head',None]}}}}}
    body.update(extra or {})
    return pack(body,b''.join(blocks))

def pack(body,block=b''):
    text=json.dumps(body).encode()
    text+=b' '*(-len(text)%4)
    tail=len(block).to_bytes(4,'little')+b'BIN\0'+block if block else b''
    return b'glTF'+b''.join(n.to_bytes(4,'little') for n in (2,20+len(text)+len(tail),len(text)))+b'JSON'+text+tail
