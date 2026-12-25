"""Time 1080p product frames in Blender, so a sequence is budgeted from measurements instead of guesses.

blender -b --factory-startup --python-exit-code 1 -P benchmarks/blender_frame.py -- --engine eevee --out /tmp/bench
Run one engine at a time. They share the GPU and memory, so parallel runs spoil both timings."""
import argparse
import json
from math import cos, pi, radians, sin
import os
import resource
import sys
import time
import bpy

args=argparse.ArgumentParser()
args.add_argument('--engine',choices=['eevee','cycles'],required=True)
args.add_argument('--samples',type=int,help='Defaults to 64 for EEVEE and 128 for Cycles')
args.add_argument('--frames',type=int,default=3)
args.add_argument('--out',required=True)
args=args.parse_args(sys.argv[sys.argv.index('--')+1:])

def material(name,**inputs):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    shader=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    for key,value in inputs.items():
        shader.inputs[key.replace('_',' ')].default_value=value
    return m

def lathe(name,profile,mat,segments=256):
    """Revolve (radius, height) pairs around Z."""
    verts=[(r*cos(2*pi*i/segments),r*sin(2*pi*i/segments),z) for r,z in profile for i in range(segments)]
    faces=[(j*segments+i,j*segments+(i+1)%segments,(j+1)*segments+(i+1)%segments,(j+1)*segments+i)
           for j in range(len(profile)-1) for i in range(segments)]
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.shade_smooth()
    mesh.materials.append(mat)
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    return obj

def area(name,location,power,size):
    light=bpy.data.lights.new(name,'AREA')
    light.energy,light.shape,light.size=power,'DISK',size
    obj=bpy.data.objects.new(name,light)
    obj.location=location
    bpy.context.collection.objects.link(obj)
    look_at(obj)

def look_at(obj,target=(0,0,.055)):
    c=obj.constraints.new('TRACK_TO')
    c.target,c.track_axis,c.up_axis=anchor,'TRACK_NEGATIVE_Z','UP_Y'

# A 10 cm lens barrel in real units: turned metal, knurled rubber grip, glass, a studio floor and three soft lights.
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
anchor=bpy.data.objects.new('anchor',None)
anchor.location=(0,0,.05)
scene.collection.objects.link(anchor)
metal=material('metal',Base_Color=(.55,.56,.58,1),Metallic=1,Roughness=.24)
rubber=material('rubber',Base_Color=(.02,.02,.022,1),Roughness=.62)
glass=material('glass',Base_Color=(.93,.97,1,1),Roughness=.02,Transmission_Weight=1,IOR=1.5)
lathe('body',[(0,0),(.036,0),(.038,.002),(.038,.018),(.036,.020),(.036,.024),(.040,.026),(.040,.030),(.036,.032),
              (.036,.066),(.041,.069),(.043,.075),(.043,.096),(.042,.098),(.038,.098),(.037,.092),(.030,.080),(0,.079)],metal)
lathe('grip',[(.036+.0012*(k%2),.0335+k*.0008) for k in range(40)],rubber)
lathe('front',[(0,.0945),(.010,.0942),(.020,.0932),(.030,.0914),(.0365,.089),(.030,.087),(0,.086)],glass)
lathe('floor',[(0,0),(1.2,0),(1.5,.12),(1.6,.6)],material('floor',Base_Color=(.32,.34,.36,1),Roughness=.45))
for name,place,power,size in [('key',(-.45,-.35,.6),14,.35),('fill',(.55,-.25,.35),5,.5),('rim',(.1,.6,.45),10,.25)]:
    area(name,place,power,size)
scene.world=bpy.data.worlds.new('studio')
camera=bpy.data.objects.new('camera',bpy.data.cameras.new('camera'))
camera.data.lens=85
scene.collection.objects.link(camera)
look_at(camera)
scene.camera=camera

render=scene.render
render.resolution_x,render.resolution_y,render.resolution_percentage=1920,1080,100
render.fps=24
device='GPU'
if args.engine=='eevee':
    render.engine='BLENDER_EEVEE'
    samples=args.samples or 64
    scene.eevee.taa_render_samples=samples
    scene.eevee.use_raytracing=True
else:
    render.engine='CYCLES'
    samples=args.samples or 128
    prefs=bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type='METAL'
    prefs.get_devices()
    for item in prefs.devices:
        item.use=item.type=='METAL'
    device=', '.join(item.name for item in prefs.devices if item.use) or 'none'
    scene.cycles.device='GPU'
    scene.cycles.samples=samples
    scene.cycles.use_denoising=True

os.makedirs(args.out,exist_ok=True)
seconds=[]
for index in range(args.frames):
    a=radians(-60+index*3)  # 120 frames at 3 degrees each make one orbit in 5 seconds.
    camera.location=(.42*cos(a),.42*sin(a),.17)
    clock=time.perf_counter()
    bpy.ops.render.render()
    seconds.append(round(time.perf_counter()-clock,2))

sizes={}
settings=render.image_settings
for label,kind,depth in [('png8','PNG','8'),('exr_half','OPEN_EXR','16')]:
    settings.file_format,settings.color_mode,settings.color_depth=kind,'RGBA',depth
    path=os.path.join(args.out,f'{args.engine}_{label}'+('.png' if kind=='PNG' else '.exr'))
    bpy.data.images['Render Result'].save_render(path,scene=scene)
    sizes[label]=round(os.path.getsize(path)/1e6,2)

print('BENCH '+json.dumps({'blender':bpy.app.version_string,'engine':args.engine,'samples':samples,'device':device,
      'triangles':sum(len(p.vertices)-2 for o in scene.objects if o.type=='MESH' for p in o.data.polygons),
      'seconds':seconds,'peak_rss_mb':round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1e6),'frame_mb':sizes}))
