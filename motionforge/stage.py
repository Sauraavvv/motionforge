"""Runs inside Blender. Builds each subject once, then renders a transparent pass for every request on stdin.

A request is one JSON line with pose, size, draft, path and file. The reply is one line that starts with MARK, because
Blender prints its own progress to the same stream. The process ends when stdin closes, so it cannot outlive its client.
Subjects stand on Z = 0 and are one unit tall. X runs right, Y runs away from the front view and Z runs up."""
import json
from math import cos, copysign, pi, radians, sin
import os
import sys
import bpy
from mathutils import Matrix, Quaternion, Vector
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import cast
import motion

MARK='MOTIONFORGE '
TARGET=Vector((0,0,.5))
INK=(24,28,44)
TEN=10  # The lens is modeled in meters at a tenth of a unit.

def linear(color):
    """The scene stores sRGB bytes. Blender shades in linear light."""
    return [c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4 for c in (v/255 for v in color)]+[1]

def wire(tree,kind,*links,**values):
    """Add a node, set its options, and fill its inputs in order with links or constants."""
    node=tree.nodes.new(kind)
    for key,value in values.items(): setattr(node,key,value)
    for socket,link in zip(node.inputs,links):
        if isinstance(link,bpy.types.NodeSocket): tree.links.new(link,socket)
        elif link is not None: socket.default_value=link
    return node

def material(name,**inputs):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    shader=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    for key,value in inputs.items():
        shader.inputs[key.replace('_',' ')].default_value=value
    return m

def brushed(m,low,high,stretch):
    """Fine uneven roughness, so a highlight breaks up the way machined metal does."""
    tree=m.node_tree
    shader=next(n for n in tree.nodes if n.type=='BSDF_PRINCIPLED')
    spot=wire(tree,'ShaderNodeTexCoord').outputs['Object']
    grain=wire(tree,'ShaderNodeTexNoise')
    tree.links.new(wire(tree,'ShaderNodeVectorMath',spot,stretch,operation='MULTIPLY').outputs[0],grain.inputs['Vector'])
    span=wire(tree,'ShaderNodeMapRange',grain.outputs[0],.3,.7,low,high)
    tree.links.new(span.outputs[0],shader.inputs['Roughness'])
    return m

def toon(name,color,glow=False):
    """Two flat tones split by the light. The color node keeps its name, so a pose can repaint it."""
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    tree=m.node_tree
    tree.nodes.clear()
    paint=wire(tree,'ShaderNodeRGB',name='paint')
    paint.outputs[0].default_value=color
    if glow:
        shade=paint.outputs[0]
    else:
        lit=wire(tree,'ShaderNodeRGBToBW',wire(tree,'ShaderNodeShaderToRGB',wire(tree,'ShaderNodeBsdfDiffuse',(1,1,1,1)).outputs[0]).outputs[0])
        edge=wire(tree,'ShaderNodeMapRange',lit.outputs[0],.50,.56,0,1)
        dark=wire(tree,'ShaderNodeMix',data_type='RGBA',blend_type='MULTIPLY')
        def socket(node,name,kind='RGBA'): return next(i for i in [*node.inputs] if i.name==name and i.type==kind)
        socket(dark,'Factor','VALUE').default_value=1
        tree.links.new(paint.outputs[0],socket(dark,'A'))
        socket(dark,'B').default_value=(.46,.42,.62,1)
        mixed=wire(tree,'ShaderNodeMix',data_type='RGBA')
        tree.links.new(edge.outputs[0],socket(mixed,'Factor','VALUE'))
        tree.links.new(next(o for o in dark.outputs if o.type=='RGBA'),socket(mixed,'A'))
        tree.links.new(paint.outputs[0],socket(mixed,'B'))
        shade=next(o for o in mixed.outputs if o.type=='RGBA')
    wire(tree,'ShaderNodeOutputMaterial',wire(tree,'ShaderNodeEmission',shade).outputs[0])
    return m

def repaint(m,color):
    paint=m.node_tree.nodes.get('paint')
    if paint: paint.outputs[0].default_value=linear(color)
    else: next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED').inputs['Base Color'].default_value=linear(color)

def mesh(scene,name,verts,faces,mats,smooth=None,slots=None):
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    for m in mats: data.materials.append(m)
    if slots: data.polygons.foreach_set('material_index',slots)
    data.validate()
    if smooth:
        data.shade_smooth()
        if smooth<180: data.set_sharp_from_angle(angle=radians(smooth))
    obj=bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    return obj

def lathe(scene,name,profile,mat,segments=256,rib=0,size=TEN):
    """Revolve (radius, height) pairs around Z. rib raises five of every eight segments, away from the profile ends."""
    def radius(j,i):
        return profile[j][0]+(rib if 0<j<len(profile)-1 and i%8<5 else 0)
    verts=[(size*radius(j,i)*cos(2*pi*i/segments),size*radius(j,i)*sin(2*pi*i/segments),size*profile[j][1])
           for j in range(len(profile)) for i in range(segments)]
    faces=[(j*segments+i,j*segments+(i+1)%segments,(j+1)*segments+(i+1)%segments,(j+1)*segments+i)
           for j in range(len(profile)-1) for i in range(segments)]
    return mesh(scene,name,verts,faces,[mat],smooth=35)

def plate(scene,name,angle,radius,z,width,height,depth,mat):
    """A small block that sits on the barrel, facing out. Angle 0 is the front."""
    a=radians(angle-90)
    out,side=Vector((cos(a),sin(a),0)),Vector((-sin(a),cos(a),0))
    verts=[(out*(radius+d*depth)+side*(w*width/2)+Vector((0,0,z+h*height/2)))*TEN
           for d in (0,1) for w,h in ((-1,-1),(1,-1),(1,1),(-1,1))]
    return mesh(scene,name,verts,[(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],[mat])

def lens(scene,style,file):
    """A 10 cm lens barrel. Ribs, scale marks and a switch make an orbit readable."""
    if style=='toon':
        metal,dark,rubber,paint,glass=(toon(n,linear(c)) for n,c in
            (('metal',(196,202,214)),('dark',(58,62,80)),('rubber',(42,45,60)),('paint',(244,240,226)),('glass',(74,108,160))))
        accent=toon('accent',(1,1,1,1))
    else:
        metal=material('metal',Base_Color=(.50,.51,.53,1),Metallic=1,Roughness=.28)
        dark=material('dark',Base_Color=(.03,.03,.034,1),Metallic=.6,Roughness=.38)
        rubber=material('rubber',Base_Color=(.018,.018,.02,1),Roughness=.6)
        paint=material('paint',Base_Color=(.85,.85,.82,1),Roughness=.5)
        accent=material('accent',Roughness=.32,Coat_Weight=0 if style=='real' else .6,Coat_Roughness=.08)
        if style=='real':
            brushed(metal,.20,.34,(3,3,90))
            brushed(rubber,.50,.72,(40,40,40))
            glass=material('glass',Base_Color=(.90,.96,1,1),Roughness=0,Transmission_Weight=1,IOR=1.52)
        else:
            glass=material('glass',Base_Color=(.05,.07,.12,1),Metallic=.35,Roughness=.03,Coat_Weight=1,Coat_Roughness=.02)
    def turn(name,profile,mat,**extra): return lathe(scene,name,profile,mat,**extra)
    turn('mount',[(0,0),(.034,0),(.036,.002),(.036,.010)],metal)
    turn('body',[(.036,.010),(.0385,.011),(.0385,.031),(.0375,.032)],dark)
    turn('grip',[(.0375,.032),(.0385,.033),(.0385,.058),(.0375,.059)],rubber,rib=.0011)
    turn('neck',[(.0375,.059),(.0385,.060),(.0400,.066),(.0400,.0665)],dark)
    turn('ring',[(.0400,.0665),(.0416,.0670),(.0416,.0692),(.0410,.0697)],accent)
    turn('head',[(.0410,.0697),(.0430,.0715),(.0430,.0950),(.0420,.0970),(.0385,.0970),(.0375,.0930)],metal)
    turn('throat',[(.0375,.0930),(.0365,.0900),(.0340,.0860),(.0300,.0800),(0,.0790)],rubber)
    turn('front',[(0,.0925),(.010,.0922),(.020,.0912),(.030,.0894),(.0365,.0870),(.030,.0862),(0,.0850)] if style=='real'
         else [(0,.0925),(.010,.0922),(.020,.0912),(.030,.0894),(.0365,.0870)],glass)
    if style=='real':
        turn('inner',[(0,.0835),(.012,.0831),(.024,.0815),(.030,.0802)],
             material('coating',Base_Color=(.05,.03,.12,1),Metallic=.8,Roughness=.05,Coat_Weight=1,Coat_Tint=(.6,.5,1,1)))
    for i in range(30):
        long=i%5==0
        plate(scene,'mark',12*i,.0384,.0235 if long else .0225,.0007,.007 if long else .005,.00025,paint)
    plate(scene,'index',0,.0384,.0165,.0026,.0026,.0003,accent)
    plate(scene,'panel',30,.0365,.021,.016,.013,.0028,metal)
    plate(scene,'switch',30,.0390,.0225,.005,.004,.0020,accent)
    return accent,None

# The character. Bones run between the joints of the shared motion library, so any clip made for the rig drives it.

def bones():
    chain=[('spine','pelvis','neck',None),('head','neck','crown','spine'),('antenna_0','crown','antenna_0','head'),
           ('antenna_1','antenna_0','antenna_1','antenna_0'),('antenna_2','antenna_1','antenna_2','antenna_1')]
    for side in 'lr':
        chain+=[(f'upper_{side}',f'shoulder_{side}',f'elbow_{side}','spine'),(f'fore_{side}',f'elbow_{side}',f'hand_{side}',f'upper_{side}'),
                (f'thigh_{side}',f'hip_{side}',f'knee_{side}','spine'),(f'shin_{side}',f'knee_{side}',f'ankle_{side}',f'thigh_{side}'),
                (f'foot_{side}',f'ankle_{side}',f'toe_{side}',f'shin_{side}')]
    return chain

def named(joints,antenna):
    return {**{name:Vector(point) for name,point in joints.items()},**{f'antenna_{i}':Vector(p) for i,p in enumerate(antenna)}}

def skin(rest):
    """One mesh with weights that blend across elbows, knees and the antenna. Returns verts, faces, slots and weights."""
    verts,faces,slots,weights=[],[],[],[]
    def shell(center,size,power,slot,bone,rows=24,columns=40):
        """A superellipsoid that follows one bone."""
        def curve(v,p): return copysign(abs(v)**(2/p),v)
        first=len(verts)
        for j in range(rows+1):
            a=pi*(j/rows-.5)
            for i in range(columns):
                b=2*pi*i/columns
                verts.append(center+Vector((size[0]*curve(cos(a),power)*curve(cos(b),power),size[1]*curve(cos(a),power)*curve(sin(b),power),size[2]*curve(sin(a),power))))
                weights.append({bone:1})
        for j in range(rows):
            for i in range(columns):
                k=(i+1)%columns
                faces.append((first+j*columns+i,first+j*columns+k,first+(j+1)*columns+k,first+(j+1)*columns+i))
                slots.append(slot)
    def tube(points,names,radius,slot,rows=30,columns=20,soft=.030):
        """A round-ended limb along several bones."""
        lengths=[(b-a).length for a,b in zip(points,points[1:])]
        total,first=sum(lengths),len(verts)
        marks=[-radius*cos(pi/2*k/6) for k in range(6)]+[total*k/rows for k in range(rows+1)]+[total+radius*sin(pi/2*k/6) for k in range(1,7)]
        for s in marks:
            at,index=min(max(s,0),total),0
            while index<len(lengths)-1 and at>lengths[index]:
                at-=lengths[index]
                index+=1
            way=(points[index+1]-points[index]).normalized()
            middle=points[index]+way*(at+(s if s<0 else s-total if s>total else 0))
            beyond=max(0,-s,s-total)
            r=max(.0004,(radius*radius-beyond*beyond)**.5 if beyond<radius else 0)
            side=way.cross(Vector((0,1,0)) if abs(way.y)<.9 else Vector((1,0,0))).normalized()
            other=way.cross(side)
            share={}
            for i,name in enumerate(names):
                start=sum(lengths[:i])
                rise=1 if i==0 else motion.smooth((s-start+soft)/(2*soft))
                fall=1 if i==len(names)-1 else 1-motion.smooth((s-start-lengths[i]+soft)/(2*soft))
                if rise*fall>0: share[name]=rise*fall
            for i in range(columns):
                a=2*pi*i/columns
                verts.append(middle+(side*cos(a)+other*sin(a))*r)
                weights.append({name:w/sum(share.values()) for name,w in share.items()})
        for j in range(len(marks)-1):
            for i in range(columns):
                k=(i+1)%columns
                faces.append((first+j*columns+i,first+j*columns+k,first+(j+1)*columns+k,first+(j+1)*columns+i))
                slots.append(slot)
    pelvis,neck,crown=rest['pelvis'],rest['neck'],rest['crown']
    middle=(neck+crown)/2
    shell((pelvis+neck)/2+Vector((0,0,-.005)),(.120,.092,.172),2.6,0,'spine')
    shell((pelvis+neck)/2+Vector((0,-.080,-.050)),(.052,.020,.034),3,4,'spine',14,24)
    shell(middle,(.215,.180,.192),3.0,1,'head',32,56)
    shell(middle+Vector((0,-.040,-.006)),(.165,.150,.126),3.2,2,'head',28,48)
    for side in (-1,1): shell(middle+Vector((side*.216,0,-.006)),(.024,.050,.056),2.4,0,'head',16,28)
    tube([crown-Vector((0,0,.01)),*(rest[f'antenna_{i}'] for i in range(3))],['antenna_0','antenna_1','antenna_2'],.009,3,rows=24,columns=12,soft=.02)
    shell(rest['antenna_2'],(.032,.032,.032),2,0,'antenna_2',16,24)
    for side in 'lr':
        tube([rest[f'shoulder_{side}'],rest[f'elbow_{side}'],rest[f'hand_{side}']],[f'upper_{side}',f'fore_{side}'],.029,5)
        shell(rest[f'hand_{side}'],(.041,.041,.041),2,1,f'fore_{side}',16,24)
        tube([rest[f'hip_{side}'],rest[f'knee_{side}'],rest[f'ankle_{side}']],[f'thigh_{side}',f'shin_{side}'],.034,3)
        ankle,toe=rest[f'ankle_{side}'],rest[f'toe_{side}']
        shell((ankle+toe)/2+Vector((0,-.004,.002)),(.044,.074,.037),2.5,0,f'foot_{side}',16,28)
    return verts,faces,slots,weights

def pip(scene,style,file):
    baked=motion.simulate((),0,1,24)
    rest=named(motion.joints((),0,0,24)[0],baked[0])
    colors=[('coat',(255,255,255)),('shell',(250,243,226)),('screen',(30,36,54)),('leg',(62,74,104)),('pocket',(255,255,255)),('sleeve',(255,255,255))]
    if style=='toon':
        mats=[toon(name,linear(color)) for name,color in colors]
        glow,tongue=toon('glow',linear((150,240,232)),glow=True),toon('tongue',linear((255,142,132)),glow=True)
    else:
        mats=[material(name,Base_Color=linear(color),Roughness={'screen':.12,'shell':.30}.get(name,.45),Coat_Weight=.5 if name in ('screen','shell') else 0)
              for name,color in colors]
        glow,tongue=(material(name,Base_Color=(0,0,0,1),Emission_Color=linear(color),Emission_Strength=power)
                     for name,color,power in (('glow',(150,240,232),1.6),('tongue',(255,110,100),1.1)))
    verts,faces,slots,weights=skin(rest)
    body=mesh(scene,'pip',verts,faces,mats,smooth=180,slots=slots)
    data=bpy.data.armatures.new('pip')
    rig=bpy.data.objects.new('pip_rig',data)
    scene.collection.objects.link(rig)
    with bpy.context.temp_override(scene=scene,view_layer=scene.view_layers[0]):
        scene.view_layers[0].objects.active=rig
        bpy.ops.object.mode_set(mode='EDIT')
        for name,start,end,parent in bones():
            bone=data.edit_bones.new(name)
            bone.head,bone.tail=rest[start],rest[end]
            if parent: bone.parent=data.edit_bones[parent]
        bpy.ops.object.mode_set(mode='OBJECT')
    # The face is its own mesh. Shape keys close the eyes and shape the mouth, and the head bone carries it.
    eyes,tiles=[],[]
    middle=(rest['neck']+rest['crown'])/2
    def patch(x,z,w,h,part,front=.004):
        """A thin rounded pad that hugs the curved screen."""
        first,count=len(eyes),32
        def surface(px,pz):
            u=min(.98,(abs(px)/.165)**3.2+(abs(pz+.006)/.126)**3.2)
            return middle+Vector((px,-.040-.150*(1-u)**(1/3.2)-front,pz))
        for ring in (0,.5,1):
            for i in range(count):
                a=2*pi*i/count
                eyes.append((part,x,z,ring*w*copysign(abs(cos(a))**.85,cos(a)),ring*h*copysign(abs(sin(a))**.85,sin(a)),surface))
        for j in range(2):
            for i in range(count):
                k=(i+1)%count
                tiles.append((first+j*count+i,first+j*count+k,first+(j+1)*count+k,first+(j+1)*count+i))
    patch(-.066,.014,.024,.038,'eye')
    patch(.066,.014,.024,.038,'eye')
    patch(0,-.062,.026,.0055,'mouth')
    # These two have no size until a word shows them.
    patch(0,-.062,1,1,'tongue',.006)
    patch(0,-.062,1,1,'line',.006)
    def shape(blink=0,open_=0,wide=0):
        out=[]
        for part,x,z,dx,dz,surface in eyes:
            if part=='eye': dz*=1-.93*blink
            elif part!='mouth': dx=dz=0
            else: dx,dz=dx*(1+.75*wide),dz*(1+3.4*open_)+(0 if open_ else .28*abs(dx)**2/.026)
            out.append(surface(x+dx,z+dz))
        return out
    def speak(mouth):
        """The face inside a word. This screen is lower than the drawn one, so an open mouth is shorter and moves up."""
        width,high,thick,line=motion.lips(*mouth)
        high,thick=high*.85,thick*.85
        up=max(0,high-.026)
        sizes={'mouth':(width/.026,high/.0055,up),'tongue':(width*.58,thick,up+thick-high*.88),'line':(width*.72,line,up-high*.1)}
        return [surface(x+dx*wide,z+dz*tall+drop) for part,x,z,dx,dz,surface in eyes for wide,tall,drop in (sizes.get(part,(1,1,0)),)]
    paints=[0 if eyes[tile[0]][0] in ('eye','mouth') else 1 if eyes[tile[0]][0]=='tongue' else 2 for tile in tiles]
    face=mesh(scene,'face',shape(),tiles,[glow,tongue,mats[2]],smooth=180,slots=paints)
    face.shape_key_add(name='Basis')
    for name in ('blink','open_','wide'):
        key=face.shape_key_add(name=name)
        for point,spot in zip(key.data,shape(**{name:1})): point.co=spot
    word=face.shape_key_add(name='word')
    face.visible_shadow=False
    for obj,shares in ((body,weights),(face,[{'head':1}]*len(eyes))):
        for i,share in enumerate(shares):
            for name,weight in share.items():
                (obj.vertex_groups.get(name) or obj.vertex_groups.new(name=name)).add([i],weight,'REPLACE')
        obj.parent=rig
        hold=obj.modifiers.new('armature','ARMATURE')
        hold.object=rig
    if style=='toon':
        ink=toon('ink',linear(INK),glow=True)
        ink.use_backface_culling=ink.use_backface_culling_shadow=True
        body.data.materials.append(ink)
        line=body.modifiers.new('outline','SOLIDIFY')
        line.thickness,line.offset,line.use_flip_normals,line.material_offset,line.use_rim=.0085,1,True,len(mats),False
    def perform(pose):
        """Point every bone from its joint to the next. The basis comes from rest matrices, so no re-evaluation is needed."""
        state=pose['body']
        at=named(state['joints'],state['antenna'])
        missing=[name for _,a,b,_ in bones() for name in (a,b) if name not in at]
        if missing: raise ValueError(f'The clip does not drive {", ".join(missing)}')
        turn=Quaternion((0,0,1),radians(state['facing']))
        done={}
        for name,start,end,parent in bones():
            home=rig.data.bones[name].matrix_local
            was=turn@(rest[end]-rest[start])
            spin=was.rotation_difference(at[end]-at[start])@turn
            world=Matrix.Translation(at[start])@(spin.to_matrix()@home.to_3x3()).to_4x4()
            base=done[parent]@rig.data.bones[parent].matrix_local.inverted()@home if parent else home
            rig.pose.bones[name].matrix_basis=base.inverted()@world
            done[name]=world
        keys=face.data.shape_keys.key_blocks
        keys['blink'].value=state['blink']
        said=len(pose['mouth'])>2
        keys['open_'].value,keys['wide'].value=(0,0) if said else (pose['mouth'][0],pose['mouth'][1] if pose['mouth'][0] else .35)
        keys['word'].value=said
        if said:
            for point,spot in zip(word.data,speak(pose['mouth'])): point.co=spot
            face.data.update_tag()
        coat=pose['color']
        repaint(mats[4],[round(c+(255-c)*.35) for c in coat])
        repaint(mats[5],[round(c*.72) for c in coat])
    return mats[0],perform

def imported(scene,file):
    """A model from the library, stood on the floor and scaled to one unit tall. It keeps its own materials."""
    added=cast.fetch(scene,file)
    corners=[obj.matrix_world@Vector(c) for obj in added if obj.type=='MESH' for c in obj.bound_box]
    if not corners: raise ValueError('The model has no visible mesh')
    low,high=(Vector(f(c[i] for c in corners) for i in range(3)) for f in (min,max))
    grow=1/max(high.z-low.z,(high-low).length*.25,1e-6)
    cast.hold(scene,added,Matrix.Translation((-(low.x+high.x)/2*grow,-(low.y+high.y)/2*grow,-low.z*grow))@Matrix.Scale(grow,4))

def lights(scene,style):
    """Soft boxes in the world give metal something to reflect. The key light casts the shadow and can move."""
    world=scene.world=bpy.data.worlds.new('studio')
    world.use_nodes=True
    tree=world.node_tree
    tree.nodes.clear()
    if style=='toon':
        total=.30
    else:
        view=wire(tree,'ShaderNodeTexCoord').outputs['Generated']
        height=wire(tree,'ShaderNodeSeparateXYZ',view).outputs['Z']
        total=wire(tree,'ShaderNodeMapRange',height,-.5,1,.10,.42).outputs[0]
        for direction,inner,outer,power in [((-.75,-.55,.40),.90,.84,3.2),((.90,-.10,.30),.95,.91,2.2),
                                            ((.20,.95,.25),.93,.87,2.6),((-.2,-.1,1),.95,.86,1.6)]:
            facing=wire(tree,'ShaderNodeVectorMath',view,Vector(direction).normalized(),operation='DOT_PRODUCT').outputs['Value']
            box=wire(tree,'ShaderNodeMapRange',facing,outer,inner,0,power,interpolation_type='SMOOTHSTEP').outputs[0]
            total=wire(tree,'ShaderNodeMath',total,box,operation='ADD').outputs[0]
    back=wire(tree,'ShaderNodeBackground')
    back.inputs[1].default_value=.42 if style=='real' else 1  # Cycles gathers every bounce, so it needs less.
    if isinstance(total,float): back.inputs[0].default_value=(total,total,total,1)
    else: tree.links.new(total,back.inputs[0])
    wire(tree,'ShaderNodeOutputWorld',back.outputs[0])
    sun=bpy.data.lights.new('key','SUN')
    sun.energy,sun.angle=(3.0,radians(2)) if style=='toon' else (1.5 if style=='real' else 2.6,radians(12))
    key=bpy.data.objects.new('key',sun)
    scene.collection.objects.link(key)
    return key

def shadow(scene,style):
    """Cycles catches shadows itself. EEVEE cannot, so its floor turns the light it is missing into black with alpha."""
    m=bpy.data.materials.new('floor')
    floor=lathe(scene,'floor',[(0,0),(1,0),(3,0),(9,0)],m,segments=96,size=1)
    m.use_nodes=True
    if style=='real':
        floor.is_shadow_catcher=True
        return
    floor.visible_shadow=False
    m.surface_render_method='BLENDED'
    tree=m.node_tree
    tree.nodes.clear()
    seen=wire(tree,'ShaderNodeRGBToBW',wire(tree,'ShaderNodeShaderToRGB',wire(tree,'ShaderNodeBsdfDiffuse',(1,1,1,1)).outputs[0]).outputs[0]).outputs[0]
    low,high,most=FLOOR[style]
    dark=wire(tree,'ShaderNodeMapRange',seen,low,high,most,0).outputs[0]
    clear=wire(tree,'ShaderNodeBsdfTransparent').outputs[0]
    black=wire(tree,'ShaderNodeEmission',(*(linear(INK)[:3] if style=='toon' else (0,0,0)),1)).outputs[0]
    wire(tree,'ShaderNodeOutputMaterial',wire(tree,'ShaderNodeMixShader',dark,clear,black).outputs[0])

# Floor brightness in full shadow and in full light, measured from this lighting, and the darkest shadow opacity.
FLOOR={'studio':(1.05,1.86,.46),'toon':(.55,.75,.34)}
SUBJECTS={'lens':lens,'pip':pip}

def build(asset,style,file,rig):
    scene=bpy.data.scenes.new(f'{asset}-{style}')
    bpy.context.window.scene=scene
    if asset in SUBJECTS: accent,perform=SUBJECTS[asset](scene,style,file)
    else: accent,perform=None,cast.character(scene,file,rig) if rig else imported(scene,file)
    key=lights(scene,style)
    shadow(scene,style)
    camera=bpy.data.objects.new('camera',bpy.data.cameras.new('camera'))
    camera.data.lens=85
    camera.data.clip_start=.05
    scene.collection.objects.link(camera)
    scene.camera=camera
    render=scene.render
    render.film_transparent=True
    render.resolution_percentage=100
    render.dither_intensity=0
    render.use_persistent_data=True
    settings=render.image_settings
    settings.file_format,settings.color_mode,settings.color_depth,settings.compression='PNG','RGBA','8',15
    scene.view_settings.view_transform='Standard' if style=='toon' else 'AgX'
    if style=='real': scene.view_settings.look='AgX - Medium High Contrast'
    if style=='real':
        render.engine='CYCLES'
        prefs=bpy.context.preferences.addons['cycles'].preferences
        for kind in ('METAL','OPTIX','CUDA','HIP','ONEAPI'):
            try: prefs.compute_device_type=kind
            except TypeError: continue
            prefs.get_devices()
            for item in prefs.devices: item.use=item.type==kind
            if any(item.use for item in prefs.devices):
                scene.cycles.device='GPU'
                break
        scene.cycles.use_denoising=True
        scene.cycles.seed=0
        camera.data.dof.use_dof=True
        camera.data.dof.aperture_fstop=.9
    else:
        render.engine='BLENDER_EEVEE'
        scene.eevee.use_raytracing=style=='studio'
    return {'scene':scene,'camera':camera,'accent':accent,'perform':perform,'key':key}

def draw(stage,pose,size,draft,path):
    scene,camera,key=stage['scene'],stage['camera'],stage['key']
    bpy.context.window.scene=scene
    if stage['accent']: repaint(stage['accent'],pose['color'])
    if stage['perform']: stage['perform'](pose)
    a,e=radians(pose['orbit']-90),radians(pose['elevation'])
    out=Vector((cos(e)*cos(a),cos(e)*sin(a),sin(e)))
    camera.location=TARGET+out*pose['distance']
    camera.rotation_euler=(-out).to_track_quat('-Z','Y').to_euler()
    camera.data.dof.focus_distance=max(.5,pose['distance']-.40)
    a=radians(pose['light']-90)
    key.rotation_euler=(-Vector((cos(a)*.75,sin(a)*.75,1))).to_track_quat('-Z','Y').to_euler()
    # A lens shift moves the subject across the canvas without turning it.
    camera.data.shift_x=(640-pose['x'])/1280
    camera.data.shift_y=(pose['y']-360)/1280
    scene.eevee.taa_render_samples=16 if draft else 64
    if scene.render.engine=='CYCLES': scene.cycles.samples=8 if draft else 32
    scene.render.resolution_x,scene.render.resolution_y=size
    scene.render.filepath=path
    bpy.ops.render.render(write_still=True)

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    stages={}
    print(MARK+json.dumps({'ready':bpy.app.version_string}),flush=True)
    for line in sys.stdin:
        request=json.loads(line)
        try:
            pose=request['pose']
            rig=pose.get('rig')
            name=(pose['asset'],pose['style'],json.dumps(rig))
            if name not in stages: stages[name]=build(*name[:2],request['file'],rig)
            draw(stages[name],pose,request['size'],request['draft'],request['path'])
            reply={'path':request['path']}
        except Exception as error:
            reply={'error':f'{type(error).__name__}: {error}'}
        print(MARK+json.dumps(reply),flush=True)

if __name__=='__main__':
    main()
