"""Compositor for one frame. Draws the 2D presets and puppets, and places titles, artwork and 3D passes between them."""
from math import cos, sin, pi, radians, hypot
from random import Random
from functools import lru_cache
from PIL import Image, ImageChops, ImageDraw, ImageColor
from . import audio, looks, motion, rigs, vector
from .assets import find, locate
from .core import CANVAS, Actor
from .puppet import puppet

W,H = CANVAS['landscape']  # Presets are drawn on this canvas. Portrait shows its middle and continues it up and down.
SIDE,RISE = ((a-b)//2 for a,b in zip(CANVAS['portrait'],CANVAS['landscape']))
S = 2  # Drawn layers are supersampled, then reduced once.

def mix(a,b,t):
    return tuple(round(x*(1-t)+y*t) for x,y in zip(a,b))

class Canvas:
    def __init__(self,image,x=0,y=0,size=1):
        self.d = ImageDraw.Draw(image)
        self.image,self.x,self.y,self.size=image,x,y,size
        self.unit=min(image.size)//H
        self.tall=image.height>image.width

    def p(self,x,y):
        return round(self.unit*(self.x+self.size*x)),round(self.unit*(self.y+self.size*y))

    def poly(self,points,c):
        self.d.polygon([self.p(*v) for v in points], fill=c)

    def ellipse(self,x,y,w,h,c):
        self.d.ellipse([self.p(x-w,y-h),self.p(x+w,y+h)],fill=c)

    def line(self,points,c,w=1):
        self.d.line([self.p(*v) for v in points], fill=c,width=max(1,round(w*self.unit*self.size)),joint='curve')

@lru_cache(maxsize=1)
def sky(color,size):
    image=Image.new('RGB',size)
    d=ImageDraw.Draw(image)
    c=Canvas(image)
    horizon=465+RISE*c.tall
    for y in range(size[1]):
        d.line((0,y,size[0],y),fill=mix(color,(255,218,166),min(1,y/(c.unit*horizon))**0.82))
    clouds=[(85,145,.62),(1094,188,.85),(940,263,.45),(471,232,.37),(177,262,.44)]
    if c.tall: clouds=[(628,196,.62),(140,232,.78),(560,452,.5),(250,520,.4),(690,585,.44)]
    for x,y,s in clouds:
        cloud='#FFF1D2'
        for dx,r in [(-80,16),(-55,24),(-27,32),(7,47),(44,29),(69,15),(87,10)]:
            c.ellipse(x+dx*s,y,r*s,r*s,cloud)
        c.ellipse(x,y+4*s,123*s,6*s,cloud)
        c.line([(x-134*s,y+26*s),(x-72*s,y+26*s)],cloud,2)
    return image

@lru_cache(maxsize=1)
def backdrop(color,size):
    """Studio paper: a soft pool of light that falls off toward the edges."""
    wide,high=(1.9,1.5) if size[1]>size[0] else (1.5,1.9)
    pool=Image.radial_gradient('L').resize((round(size[0]*wide),round(size[1]*high)),Image.Resampling.BICUBIC)
    left,top=(pool.width-size[0])//2,round((pool.height-size[1])*.42)
    pool=pool.crop((left,top,left+size[0],top+size[1]))
    # Fixed grain hides the steps between 8-bit tones, which video compression would turn into visible rings.
    # It goes on the blend, before the colors are rounded. Grain added afterwards leaves the steps underneath.
    rng=Random(11)
    tile=Image.frombytes('L',(512,512),bytes(rng.randrange(106,151) for _ in range(512*512)))
    grain=Image.new('L',size)
    for x in range(0,size[0],512):
        for y in range(0,size[1],512): grain.paste(tile,(x,y))
    pool=ImageChops.add(pool,grain,offset=-128)
    return Image.composite(Image.new('RGB',size,mix(color,(0,0,0),.30)),Image.new('RGB',size,mix(color,(255,255,255),.22)),pool)

FLOOR=1100  # Scenery is filled down to here, below the bottom of either canvas.

def ground(c,color):
    """A meadow with its top edge at y 540, so a puppet can stand at about y 600."""
    rng=Random(7)
    edge=[(x,540+5*sin(x*.006)+3*sin(x*.017)) for x in range(-700,2000,10)]
    c.poly(edge+[(2000,FLOOR),(-700,FLOOR)],color)
    c.poly([(x,y+92+8*sin(x*.004)) for x,y in edge]+[(2000,FLOOR),(-700,FLOOR)],mix(color,(20,60,70),.16))
    for _ in range(150):
        x,y=rng.uniform(-690,1990),rng.uniform(552,716)
        h=rng.uniform(5,11)*(1+(y-552)/200)
        paint=mix(color,(20,60,70),.30) if rng.random()<.6 else mix(color,(255,250,200),.35)
        for lean in (-4,0,4): c.line([(x,y),(x+lean,y-h)],paint,1.6)
    for _ in range(110*c.tall):  # The meadow comes closer to the viewer, so its grass grows.
        x,y=rng.uniform(-690,1990),rng.uniform(716,1010)
        h=rng.uniform(7,13)*(1+(y-552)/200)
        paint=mix(color,(20,60,70),.30) if rng.random()<.6 else mix(color,(255,250,200),.35)
        for lean in (-6,0,6): c.line([(x,y),(x+lean,y-h)],paint,2.4)

def ridge(c,col):
    rng=Random(21)
    peaks=[(-170,239),(70,360),(185,321),(354,423),(536,270),(740,410),(955,326),(1022,354),(1160,233),(1450,399)]
    snow='#FFF0D0'
    for x,y in peaks:
        w=rng.randint(176,251)
        c.poly([(x-w,y+198),(x,y),(x+w,y+198)],col)
        c.poly([(x-23,y+106),(x+6,y+70),(x,y),(x+w,y+198),(x-73,y+198)],mix(col,(29,56,95),.28))
        c.poly([(x-.29*w,y+58),(x,y),(x+.23*w,y+46),(x+13,y+34),(x-3,y+55),(x-11,y+36)],snow)
        c.poly([(x,y),(x+.23*w,y+46),(x+13,y+34),(x-3,y+55),(x+3,y+30)],'#CCDAD0')
    for j,color in enumerate([mix(col,(13,68,74),.30),mix(col,(13,68,74),.60)]):
        edge=[(x,429+j*39+28*sin(x*.008+j*3)+12*sin(x*.019+j)+rng.random()*5) for x in range(-140,1450,7)]
        c.poly(edge+[(1450,FLOOR),(-140,FLOOR)],color)
    c.poly([(-140,503),(1450,503),(1450,FLOOR),(-140,FLOOR)],'#77BDB6')
    for i in range(126):
        y=rng.randrange(505,720)
        x=rng.gauss(310,(y-470)*.68) if i%2 else rng.randrange(-100,1430)
        c.line([(x,y),(x+rng.randrange(8,74),y)],'#FFE4AE' if i%2 else '#9CD1BD',rng.choice([1,2,3]))
    for i in range(90*c.tall):
        x,y=rng.randrange(120,1130),rng.randrange(720,FLOOR)
        c.line([(x,y),(x+rng.randrange(30,120),y)],'#FFE4AE' if i%4==0 else '#9CD1BD',rng.choice([2,3,4]))

def forest(c,color):
    rng=Random(42)
    for j,paint in enumerate([mix(color,(78,170,153),.38),color]):
        edge=[]
        for x in range(-150,1460,9):
            y=625+94*j-0.00052*(x-590)**2+19*sin(x*.008+2*j)+4*sin(x*.031)
            edge.append((x,y))
            h=rng.uniform(14,48)*(1+j*.8)*(1+abs(x-590)/650)
            c.line([(x,y+5),(x,y-h)],paint,2+j)
            for b in range(4):
                w=h*(.083+.023*b)
                c.poly([(x-w,y-h*(.66-.22*b)),(x,y-h*(1-.18*b)),(x+w,y-h*(.66-.22*b))],paint)
        c.poly(edge+[(1460,FLOOR),(-150,FLOOR)],paint)

def balloon(c,color,angle):
    # Orthographic mesh of revolution. World Y points down and Z points toward camera.
    profile=[(-161,0),(-154,45),(-138,82),(-112,115),(-80,138),(-42,151),
             (0,154),(37,148),(70,134),(99,116),(148,74),(183,43),(193,41),(200,42)]
    n=48
    def point(i,y,r):
        a=angle+2*pi*i/n
        return r*sin(a),y,r*cos(a)
    def paint_band(y0,r0,y1,r1,palette,count):
        for i in range(count):
            a=angle+2*pi*(i+.5)/count
            if cos(a)<=0:
                continue
            slope=(r1-r0)/(y1-y0)
            lambert=(-.79*sin(a)+.52*slope+.30*cos(a))/hypot(1,slope)
            base=palette(i)
            shade=mix((53,27,54),base,.59+.41*max(0,lambert))
            if lambert>.68:
                shade=mix(shade,(255,246,199),(lambert-.68)*.97)
            corners=[point(k*n/count,y,r)[:2] for k,y,r in [(i,y0,r0),(i+1,y0,r0),(i+1,y1,r1),(i,y1,r1)]]
            c.poly(corners,shade)
    gold=(255,170,49)
    cream=(255,240,182)
    ink=(37,68,80)
    for j,((y0,r0),(y1,r1)) in enumerate(zip(profile,profile[1:])):
        def fabric(i):
            if j in (0,12): return ink
            if j in (1,11): return gold
            if j in (5,6): return cream if i//3%2==0 else gold
            return color if i//3%2==0 else cream
        paint_band(y0,r0,y1,r1,fabric,n)
    for i in range(16):
        if cos(angle+2*pi*i/16)>0:
            c.line([point(i*3,y,r)[:2] for y,r in profile[1:-1]],'#C17649',.85)
    for i in range(4):
        c.line([point(i*12,199,41)[:2],point(i*12,244,28)[:2]],'#563340',2)
    c.ellipse(0,215,5,11,'#FF962F')
    c.ellipse(0,219,2,7,'#FFF0AA')
    paint_band(241,34,248,34,lambda i:ink,4)
    paint_band(248,31,278,25,lambda i:(208,110,56),4)
    paint_band(278,25,282,25,lambda i:ink,4)

SCENERY=('ridge','forest','ground')  # Their x and y shift a preset that already has its place.
DEFAULTS={'title':{'x':640,'y':360,'scale':1,'opacity':1},'graphic':{'x':640,'y':360,'scale':1,'yaw':0,'opacity':1},
          'puppet':{'x':640,'y':600,'scale':1},
          'model':{'x':640,'y':360,'orbit':0,'elevation':14,'distance':6,'light':-45},'look':{'opacity':1}}

def rest(kind,canvas=CANVAS['landscape']):
    """Where a layer sits without tracks. Titles, artwork, characters and models start from the middle of the canvas."""
    values=dict(DEFAULTS.get(kind,{'x':0,'y':0,'scale':1,'yaw':0}))
    if kind in DEFAULTS and 'x' in values:
        values['x']+=(canvas[0]-W)//2
        values['y']+=(canvas[1]-H)//2
    return values

def poses(doc,shot,local):
    """Evaluate every layer of a shot at one of its frames. Painters read nothing else, so this is also a complete cache key."""
    result=[]
    for layer in shot.layers:
        pose={'kind':layer.kind}
        if hasattr(layer,'color'):
            pose['color']=ImageColor.getrgb(layer.color)
        for name,default in rest(layer.kind,doc.size.canvas).items():
            pose[name]=float(layer.at(name,local,default))
        if layer.kind=='birds':
            pose['beat']=local
        if layer.kind=='title':
            pose.update(text=layer.text,size=layer.size,weight=layer.weight,align=layer.align)
        if layer.kind=='graphic':
            item=find(layer.asset)
            pose.update(asset=layer.asset,form=item['kind'],natural=[item['width'],item['height']])
        if layer.kind=='look':
            pose.update(look=layer.look,props=looks.fill(layer.look,layer.props),time=layer.second(local,doc.rate.num/doc.rate.den))
        if layer.kind=='model':
            pose.update(asset=layer.asset,style=layer.style,orbit=pose['orbit']%360,light=pose['light']%360)
        build,rig=rigs.figure(layer) if isinstance(layer,Actor) else (None,None)
        if build:
            acting,rate=layer.performance(),doc.rate.num/doc.rate.den
            if rig: pose['rig']=rig
            spring=None if rig else baked(acting,layer.facing,shot.frames,rate)
            pose['body']=motion.skeleton(acting,layer.facing,local,rate,spring,build)
            pose['mouth'],shapes=audio.mouth(doc,shot,layer.speech,local,rigs.kit(layer)) if layer.speech else ((0.0,.5),None)
            if shapes is not None: pose['shapes']=shapes
        result.append(pose)
    return result

@lru_cache(maxsize=32)
def baked(acting,facing,frames,rate):
    """The antenna's simulation, run once per performance from the first frame and kept on disk."""
    return audio.stored('spring',[acting,facing,frames,rate],motion.__file__,lambda:motion.simulate(acting,facing,frames,rate))

def paint(image,pose):
    """Draw one 2D layer on the open canvas. A sky or a backdrop replaces everything under it."""
    kind,color=pose['kind'],pose['color']
    if kind in ('sky','backdrop'):
        return (sky if kind=='sky' else backdrop)(color,image.size).copy()
    c=Canvas(image,pose['x'],pose['y'],pose['scale'])
    if c.tall and kind in SCENERY: c.x,c.y=c.x+SIDE,c.y+RISE
    if kind=='disc':
        c.ellipse(0,0,94,94,color)
    elif kind=='ridge':
        ridge(c,color)
    elif kind=='forest':
        forest(c,color)
    elif kind=='ground':
        ground(c,color)
    elif kind=='balloon':
        balloon(c,color,radians(pose['yaw']))
    elif kind=='puppet':
        puppet(c,color,pose['body'],pose['mouth'])
    elif kind=='birds':
        for i,(x,y) in enumerate([(0,0),(51,-22),(86,2),(119,27),(28,24)]):
            h=8*sin(pose['beat']*.42+i*1.6)
            c.line([(x-12,y-h),(x-5,y-3),(x,y),(x+5,y-3),(x+12,y-h)],color,2.3)
    return image

def sheet(pose,size,passes):
    """One layer that arrives as a finished transparent image at output size."""
    if pose['kind']=='title':
        color='#%02X%02X%02X'%pose['color']
        art=vector.title(pose['text'],pose['size']*pose['scale'],pose['weight'],pose['align'],color,pose['x'],pose['y'],*size)
        return vector.fade(art,pose['opacity'])
    if pose['kind']=='graphic':
        art=vector.graphic(locate(pose['asset'],pose['form']),pose['form'],pose['natural'],pose['scale'],pose['yaw'],pose['x'],pose['y'],*size)
        return vector.fade(art,pose['opacity'])
    if passes is None:
        raise RuntimeError(f'This frame has a {"3D layer, so it needs a Blender" if pose["kind"]=="model" else "look, so it needs a Chrome"} session')
    if pose['kind']=='look':
        return vector.fade(passes(pose,size),pose['opacity'])
    return passes(centered(pose,size),size)

def centered(pose,size):
    """The Blender stage measures from the middle of a landscape canvas, so portrait positions are moved over."""
    return {**pose,'x':pose['x']-SIDE,'y':pose['y']-RISE} if size[1]>size[0] else pose

def dissolve(doc,index,picture):
    """The finished frame of the timeline. picture draws one shot at one of its own frames, and a crossfade blends two."""
    if not 0<=index<doc.frames:
        raise ValueError(f'Frame must be 0..{doc.frames-1}')
    result=None
    for shot,local,share in doc.parts(index):
        image=picture(shot,local)
        result=image if result is None else Image.blend(result,image,share)
    return result

def frame(doc,index,passes=None,short=None):
    """short is the shorter side in pixels, when it should differ from the document's."""
    return dissolve(doc,index,lambda shot,local:still(doc,shot,local,passes,short))

def still(doc,shot,local,passes=None,short=None):
    """One shot without its neighbors. Layers go back to front. Neighboring drawn layers share one supersampled
    canvas, reduced once."""
    size=doc.size.pixels(short)
    result,canvas=None,Image.new('RGB',(size[0]*S,size[1]*S),'#FFF5D7')
    def settle(result,canvas):
        if canvas is None: return result
        flat=canvas.resize(size,Image.Resampling.LANCZOS)
        if flat.mode=='RGB': return flat
        result.paste(flat,(0,0),flat)
        return result
    for pose in poses(doc,shot,local):
        if pose['kind'] in ('title','graphic','model','look'):
            result,canvas=settle(result,canvas),None
            top=sheet(pose,size,passes)
            result.paste(top,(0,0),top)
        else:
            canvas=paint(canvas or Image.new('RGBA',(size[0]*S,size[1]*S)),pose)
    return settle(result,canvas)
