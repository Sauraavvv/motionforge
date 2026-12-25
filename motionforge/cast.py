"""Imported models inside Blender. stage.py loads this file. A character is moved by turning its own bones, so any
skeleton that rigs.py recognizes performs the shared clips without new weights or names.

Everything is worked out in stage space: one unit tall, feet on Z = 0, facing -Y."""
import json
from math import atan2, cos, radians, sin
import os
import tempfile
import bpy
from mathutils import Matrix, Quaternion, Vector

UP=Vector((0,0,1))
FRONT=Vector((0,-1,0))

def tidy(file,folder):
    """Copy a GLB without its animations and number its nodes, because Blender may shorten or change bone names."""
    with open(file,'rb') as source: data=source.read()
    size=int.from_bytes(data[12:16],'little')
    body=json.loads(data[20:20+size])
    for i,node in enumerate(body['nodes']): node['name']=f'node_{i}'
    body.pop('animations',None)
    for mesh in body['meshes']:
        # Blender reads the names of face shapes from the mesh only.
        extras=mesh.get('primitives',[{}])[0].get('extras') or {}
        if 'targetNames' in extras and 'targetNames' not in (mesh.get('extras') or {}): mesh['extras']={**(mesh.get('extras') or {}),'targetNames':extras['targetNames']}
    text=json.dumps(body).encode()
    text+=b' '*(-len(text)%4)
    rest=data[20+size:]
    path=os.path.join(folder,'model.glb')
    with open(path,'wb') as target:
        target.write(b'glTF'+b''.join(n.to_bytes(4,'little') for n in (2,20+len(text)+len(rest),len(text)))+b'JSON'+text+rest)
    return path

def fetch(scene,file):
    """Bring the objects of a GLB file into a scene."""
    before=set(bpy.data.objects)
    with bpy.context.temp_override(scene=scene,view_layer=scene.view_layers[0]):
        # The default way of drawing bones shortens them in a scaled skeleton and misplaces rigid parts that hang on them.
        bpy.ops.import_scene.gltf(filepath=file,guess_original_bind_pose=True,bone_heuristic='TEMPERANCE',disable_bone_shape=True)
    added=[obj for obj in bpy.data.objects if obj not in before]
    for obj in added:
        if obj.type in ('LIGHT','CAMERA'): obj.hide_render=True
        if obj.name not in scene.collection.all_objects: scene.collection.objects.link(obj)
        for slot in obj.material_slots:
            if slot.material and slot.material.node_tree: solid(slot.material.node_tree)
    scene.view_layers[0].update()
    return added

def solid(tree):
    """Unlit materials, common on anime avatars, are transparent to everything but the camera. Let them cast a shadow."""
    for mixer in [node for node in tree.nodes if node.type=='MIX_SHADER']:
        factor,other=mixer.inputs[0],mixer.inputs[1]
        if factor.is_linked and factor.links[0].from_node.type=='LIGHT_PATH' and other.is_linked and other.links[0].from_node.type=='BSDF_TRANSPARENT':
            tree.links.new(tree.nodes.new('ShaderNodeBsdfDiffuse').outputs[0],other)

def hold(scene,added,matrix):
    """Move everything that came in together."""
    holder=bpy.data.objects.new('holder',None)
    scene.collection.objects.link(holder)
    for obj in added:
        if obj.parent is None: obj.parent=holder
    holder.matrix_world=matrix

def character(scene,file,rig):
    """Import a character and return the function that poses it."""
    roles,place=rig['bones'],rig['place']
    with tempfile.TemporaryDirectory() as room: added=fetch(scene,tidy(file,room))
    body=next((obj for obj in added if obj.type=='ARMATURE' and f'node_{roles["pelvis"]}' in obj.data.bones),None)
    lost=[i for value in roles.values() for i in (value if isinstance(value,list) else [value]) if not body or f'node_{i}' not in body.data.bones]
    if lost: raise ValueError('Blender did not build the whole skeleton of this character')
    matrix=(Matrix.Scale(1/place['height'],4)@Matrix.Rotation(-radians(place['yaw']),4,'Z')
            @Matrix.Translation((-place['middle'][0],-place['middle'][1],-place['floor'])))
    frame=matrix@body.matrix_world
    back=frame.inverted()
    hold(scene,added,matrix)
    # A connected bone would ignore the position it is given.
    with bpy.context.temp_override(scene=scene,view_layer=scene.view_layers[0]):
        scene.view_layers[0].objects.active=body
        bpy.ops.object.mode_set(mode='EDIT')
        for bone in body.data.edit_bones: bone.use_connect=False
        bpy.ops.object.mode_set(mode='OBJECT')
    names={role:[f'node_{i}' for i in value] if isinstance(value,list) else f'node_{value}' for role,value in roles.items()}
    chain=[]
    def climb(bone):
        chain.append(bone.name)
        for child in bone.children: climb(child)
    for bone in body.data.bones:
        if bone.parent is None: climb(bone)
    parent={bone.name:bone.parent.name if bone.parent else None for bone in body.data.bones}
    home={bone.name:bone.matrix_local.copy() for bone in body.data.bones}
    spot={name:frame@home[name].translation for name in chain}
    for bone in body.pose.bones: bone.matrix_basis=Matrix.Identity(4)
    def start(role,side): return spot[names[f'{role}_{side}']]
    def tip(role,side):
        """Where a limb ends. A forearm without a hand bone ends at the middle of whatever hangs on it."""
        if f'{role}_{side}' in names: return start(role,side)
        hung=[spot[child.name] for child in body.data.bones[names[f'forearm_{side}']].children]
        return sum(hung,Vector())/len(hung) if hung else start('forearm',side)*2-start('upper_arm',side)
    way={f'{part}_{side}':tip(end,side)-start(part,side) for side in 'lr'
         for part,end in (('thigh','shin'),('shin','foot'),('upper_arm','forearm'),('forearm','hand'))}
    middle=(start('thigh','l')+start('thigh','r'))/2
    blocks=[key for obj in added if obj.type=='MESH' and obj.data.shape_keys for key in obj.data.shape_keys.key_blocks[1:]]
    faces=[(key,part) for part,listed in rig['face'].items() for key in blocks if key.name in listed]
    spoken=set()  # Shapes that an earlier frame set.
    # Sleeves and twists often have helper bones beside a limb. One that starts at the same joint goes along with it.
    limbs=[name for role,name in names.items() if role[-2:] in ('_l','_r')]
    helpers=[(other.name,name) for name in limbs if parent[name] for other in body.data.bones[parent[name]].children
             if other.name not in limbs and (spot[other.name]-spot[name]).length<.006]
    def perform(pose):
        state=pose['body']
        at={name:Vector(point) for name,point in state['joints'].items()}
        turn=Quaternion(UP,radians(state['facing']))
        ahead=turn@FRONT
        moved={}  # How each bone moves from its rest pose, in stage space.
        def go(name,spin,to=None):
            """Turn a bone in place, or where it hangs on the bone above it."""
            above=next((moved[n] for n in line(parent[name]) if n in moved),Matrix.Identity(4))
            to=above@spot[name] if to is None else to
            moved[name]=Matrix.Translation(to)@spin.to_matrix().to_4x4()@Matrix.Translation(-spot[name])
        def line(name):
            while name:
                yield name
                name=parent[name]
        moved[names['pelvis']]=Matrix.Translation(at['pelvis'])@turn.to_matrix().to_4x4()@Matrix.Translation(-middle)
        lean=UP.rotation_difference(at['neck']-at['pelvis'])
        nod=UP.rotation_difference(at['crown']-at['neck'])
        for i,name in enumerate(names['spine']): go(name,Quaternion().slerp(lean,(i+1)/len(names['spine']))@turn)
        for i,name in enumerate(names['neck']): go(name,lean.slerp(nod,(i+1)/len(names['neck']))@turn)
        for side in 'lr':
            def aim(part,a,b): return (turn@way[f'{part}_{side}']).rotation_difference(at[f'{b}_{side}']-at[f'{a}_{side}'])@turn
            go(names[f'upper_arm_{side}'],aim('upper_arm','shoulder','elbow'))
            low=aim('forearm','elbow','hand')
            raised=state['palm'] if side=='r' else 0
            if raised:
                # Palms face down in the usual rest pose. A wave shows the palm, so the wrist turns with it.
                along=(at[f'hand_{side}']-at[f'elbow_{side}']).normalized()
                rest=way[f'forearm_{side}'].normalized()
                palm=(low@(-UP+rest*rest.dot(UP))).normalized()
                goal=(ahead-along*ahead.dot(along)).normalized()
                angle=raised*atan2(palm.cross(goal).dot(along),palm.dot(goal))
                go(names[f'forearm_{side}'],Quaternion(along,angle*.5)@low)
                if f'hand_{side}' in names: go(names[f'hand_{side}'],Quaternion(along,angle)@low)
            else: go(names[f'forearm_{side}'],low)
            go(names[f'thigh_{side}'],aim('thigh','hip','knee'))
            go(names[f'shin_{side}'],aim('shin','knee','ankle'),at[f'knee_{side}'])
            step=(at[f'toe_{side}']-at[f'ankle_{side}']).normalized()
            flat=Vector((step.x,step.y,0)).normalized()
            heading=Quaternion(UP,atan2(flat.x,-flat.y))
            tilt=Quaternion(heading@Vector((1,0,0)),atan2(-step.z,Vector((step.x,step.y,0)).length))
            go(names[f'foot_{side}'],tilt@heading,at[f'ankle_{side}'])
        moved.update({other:moved[name] for other,name in helpers if name in moved})
        full={}
        for name in chain:
            above=full[parent[name]] if parent[name] else Matrix.Identity(4)
            full[name]=back@moved[name]@frame if name in moved else above
            if name in moved: body.pose.bones[name].matrix_basis=home[name].inverted()@above.inverted()@full[name]@home[name]
        said=pose.get('shapes')
        # A face with a shape for every sound needs no jaw on top of that.
        for key,part in faces: key.value=state['blink'] if part=='blink' else pose['mouth'][0] if said is None else 0
        said=said or {}
        spoken.update(said)
        for key in blocks:
            if key.name in spoken: key.value=said.get(key.name,0)
    return perform
