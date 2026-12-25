"""Pip, an original cutout character. Its parts hang on the joints from the shared motion library."""
from math import cos, copysign, hypot, pi, radians, sin
from PIL import Image, ImageDraw
from .motion import lips

TALL=360
TILT=.16  # The viewer looks down a little, so the far foot sits higher than the near one.
INK=(36,44,66)
SHELL=(250,243,226)
LEG=(62,74,104)
SCREEN=(33,40,60)
GLOW=(150,240,232)
TONGUE=(255,142,132)

def mix(a,b,t): return tuple(round(x*(1-t)+y*t) for x,y in zip(a,b))

def flat(point): return point[0]*TALL,-(point[2]+point[1]*TILT)*TALL

def blob(x,y,w,h,power=2.0,turn=0.0,count=56):
    """A superellipse. Power 2 is an ellipse, and higher values square the corners off."""
    out=[]
    for i in range(count):
        a=2*pi*i/count
        px,py=(copysign(abs(f(a))**(2/power),f(a))*r for f,r in ((cos,w),(sin,h)))
        out.append((x+px*cos(turn)-py*sin(turn),y+px*sin(turn)+py*cos(turn)))
    return out

def tube(c,points,radius,color):
    c.line(points,color,radius*2)
    for x,y in points: c.ellipse(x,y,radius,radius,color)

def stain(c,points,color,opacity):
    """A see-through shape. It works on an opaque canvas and on a transparent one."""
    dots=[c.p(*point) for point in points]
    box=[max(0,min(x for x,_ in dots)),max(0,min(y for _,y in dots)),
         min(c.image.width,max(x for x,_ in dots)+1),min(c.image.height,max(y for _,y in dots)+1)]
    if box[0]>=box[2] or box[1]>=box[3]: return
    tile=Image.new('RGBA',(box[2]-box[0],box[3]-box[1]),(*color,0))
    ImageDraw.Draw(tile).polygon([(x-box[0],y-box[1]) for x,y in dots],fill=(*color,round(255*opacity)))
    if c.image.mode=='RGBA': c.image.alpha_composite(tile,(box[0],box[1]))
    else: c.image.paste(tile,(box[0],box[1]),tile)

def speak(c,x,y,near,turn,mouth):
    """A mouth in the middle of a word."""
    width,high,tongue,line=(v*TALL for v in lips(*mouth))
    width*=near
    def at(px,py): return x+px-py*turn,y+py+px*turn
    if mouth[0]<.05: return tube(c,[at(-width,0),at(width,0)],2.1,GLOW)
    c.poly(blob(x,y,width,high,2.5-.5*mouth[2],turn),GLOW)
    if tongue>.4: c.poly(blob(*at(0,high*.88-tongue),width*.58,tongue,2.2,turn),TONGUE)
    if line>.3: c.line([at(-width*.72,high*.1),at(width*.72,high*.1)],SCREEN,line*2)

def puppet(c,color,body,mouth):
    joints={name:tuple(point) for name,point in body['joints'].items()}
    facing=body['facing']
    dark,light=mix(color,INK,.35),mix(color,(255,255,255),.32)
    line=4.5
    root=joints['pelvis'][0]*TALL
    lifted=max(0,joints['pelvis'][2]-.29)
    stain(c,blob(root,2,62-lifted*200,13),INK,.22)

    def limb(name):
        side=name[-1]
        if name.startswith('leg'):
            hip,knee,ankle,toe=(flat(joints[f'{part}_{side}']) for part in ('hip','knee','ankle','toe'))
            heel=(ankle[0]-(toe[0]-ankle[0])*.28,ankle[1]+2)
            for grow,leg,shoe in ((line,INK,INK),(0,LEG,color)):
                tube(c,[hip,knee,ankle],11+grow,leg)
                tube(c,[heel,toe],11.5+grow,shoe)
        else:
            points=[flat(joints[f'{part}_{side}']) for part in ('shoulder','elbow','hand')]
            for grow,arm,hand in ((line,INK,INK),(0,dark,SHELL)):
                tube(c,points,9.5+grow,arm)
                c.ellipse(*points[-1],14+grow,14+grow,hand)

    limbs=[('leg_l',joints['hip_l'][1]),('leg_r',joints['hip_r'][1]),('arm_l',joints['shoulder_l'][1]+.001),('arm_r',joints['shoulder_r'][1])]
    def depth(name): return joints[f'{"hip" if name.startswith("leg") else "shoulder"}_{name[-1]}'][1]
    raised=joints['hand_r'][2]>joints['shoulder_r'][2]
    behind=[name for name,_ in sorted(limbs,key=lambda pair:-pair[1]) if name.startswith('leg') or depth(name)>.03]
    front=[name for name,_ in limbs if name not in behind]
    for name in behind: limb(name)

    # Torso: a bean between pelvis and neck, with a pocket that turns with the body.
    low,high=flat(joints['pelvis']),flat(joints['neck'])
    top=(high[0]+(low[0]-high[0])*.12,high[1]+(low[1]-high[1])*.12)
    middle=((low[0]+top[0])/2,(low[1]+top[1])/2)
    lean=(top[0]-low[0])/max(1,low[1]-top[1])
    for grow,paint in ((line,INK),(0,color)):
        c.poly(blob(middle[0],middle[1]+3,41+grow,(low[1]-top[1])/2+17+grow,2.7,lean),paint)
    if cos(radians(facing))>.15:
        pocket=middle[0]+sin(radians(facing))*31
        c.poly(blob(pocket,middle[1]+17,21*cos(radians(facing)),13,3),light)

    # Head: everything on the face slides around the shell as it turns.
    neck,crown=flat(joints['neck']),flat(joints['crown'])
    tall=hypot(crown[0]-neck[0],crown[1]-neck[1])
    turn=(crown[0]-neck[0])/tall
    hx,hy=(neck[0]+crown[0])/2,(neck[1]+crown[1])/2
    def on(angle,up,reach=74):
        """A point on the shell. Angle is measured from the direction the head faces."""
        a=radians(facing+angle)
        x,y=sin(a)*reach,-up
        return hx+x-y*turn,hy+y+x*turn,cos(a)
    spring=[crown]+[flat(node) for node in body['antenna']]
    tube(c,spring,2.6+line*.6,INK)
    for grow,paint in ((line,INK),(0,color)): c.ellipse(*spring[-1],11+grow,11+grow,paint)
    ears=[on(angle,-4,80) for angle in (-90,90)]
    def ear(x,y):
        for grow,paint in ((line,INK),(0,color)): c.poly(blob(x,y,12+grow,21+grow,2.6,turn),paint)
    for x,y,near in ears:
        if near<=.2: ear(x,y)
    for grow,paint in ((line,INK),(0,SHELL)): c.poly(blob(hx,hy,79+grow,tall/2+grow,3.0,turn),paint)
    x,y,near=on(0,-4,30)
    c.poly(blob(x,y,58-10*(1-near),45,3.2,turn),SCREEN)
    for x,y,near in ears:
        if near>.2: ear(x,y)
    for angle in (-21,21):
        x,y,near=on(angle,4,64)
        if near>.12: c.poly(blob(x,y,max(2,9.5*min(1,near+.15)),max(1.6,14*(1-body['blink'])),2.2,turn),GLOW)
    x,y,near=on(0,-25,60)
    if near>.12:
        open_,wide,*more=mouth
        width=(9+9*wide)*min(1,near+.2)
        if more: speak(c,x,y,min(1,near+.2),turn,mouth)
        elif open_>0: c.poly(blob(x,y,width,2.5+10*open_,2.4,turn),GLOW)
        else: c.line([(x+width*k*1.1,y+5*(1-k*k)-3) for k in (-1,-.6,-.2,.2,.6,1)],GLOW,3.6)
    for name in front: limb(name)
    if raised and 'arm_r' in behind: limb('arm_r')
