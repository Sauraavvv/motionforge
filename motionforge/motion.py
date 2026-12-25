"""Shared clip library. Turns actions into joint positions that the drawn rig, the 3D armature and imported characters follow.

Pure math with no imports from the project, because Blender loads this file too. Lengths are in body heights.
X runs right, Y runs away from the viewer and Z runs up. Facing 0 looks at the viewer and 90 looks right."""
from collections import namedtuple
from functools import lru_cache
from math import cos, hypot, pi, radians, sin, sqrt
from random import Random

# Every joint a rig must provide. A clip lists the ones it drives, so an incompatible pair fails before rendering.
LEGS={f'{part}_{side}' for part in ('hip','knee','ankle','toe') for side in 'lr'}
ARMS={f'{part}_{side}' for part in ('shoulder','elbow','hand') for side in 'lr'}
RIGS={'pip':LEGS|ARMS|{'pelvis','neck','crown','antenna'}}
CLIPS={'walk':{'channel':'legs','joints':LEGS|ARMS|{'pelvis'}},'turn':{'channel':'legs','joints':LEGS|{'pelvis'}},
       'wave':{'channel':'arms','joints':{'shoulder_r','elbow_r','hand_r'}},'nod':{'channel':'head','joints':{'neck','crown'}}}

# The proportions of a figure. Widths count from its middle, stance is where the feet stand, and spread is how far the
# arms hang from the body. sole is how far a foot reaches in front of the ankle, to keep a tipped one above the ground.
# fold bends the elbows of arms that would otherwise touch it, and clear leans a waving forearm away from a wide head.
Build=namedtuple('Build','thigh shin ankle hip hip_width stance shoulder shoulder_width upper_arm forearm neck crown toe sole stride spread fold clear')
PIP=Build(thigh=.15,shin=.15,ankle=.035,hip=.325,hip_width=.062,stance=.062,shoulder=.555,shoulder_width=.118,
          upper_arm=.115,forearm=.115,neck=.60,crown=.985,toe=.075,sole=0,stride=.24,spread=.22,fold=0,clear=0)
PACE=5  # The shortest step in frames. Anything faster reads as a slide.
ANTENNA=(.045,.045,.045)

def smooth(u):
    u=min(1,max(0,u))
    return u*u*(3-2*u)

def add(*vectors): return tuple(map(sum,zip(*vectors)))
def scale(v,k): return tuple(c*k for c in v)
def minus(a,b): return tuple(p-q for p,q in zip(a,b))
def dot(a,b): return sum(p*q for p,q in zip(a,b))
def length(v): return sqrt(dot(v,v))
def unit(v): return scale(v,1/(length(v) or 1))
def blend(a,b,u): return tuple(p+(q-p)*u for p,q in zip(a,b))

def axes(facing):
    """Forward and the character's own left, both on the ground."""
    a=radians(facing)
    return (sin(a),-cos(a),0),(cos(a),sin(a),0)

def strides(distance,build=PIP):
    return max(1,round(abs(distance)/build.stride))

def shortest(clip,distance=None,build=PIP):
    """Fewest frames a clip needs. A walk of N strides takes N+1 steps, because the last one closes the feet."""
    return PACE*(strides(distance,build)+1) if clip=='walk' else 2*PACE if clip=='turn' else 8

@lru_cache(maxsize=64)
def plan(actions,facing,build=PIP):
    """Lay out body moves and footsteps once. A foot moves only inside its own step, so contact is exact."""
    x,moves,steps=0.0,[],[]
    def place(x,facing,side):
        _,left=axes(facing)
        return (*add((x,0,0),scale(left,build.stance*side))[:2],facing)
    feet={side:place(x,facing,side) for side in (1,-1)}
    begin=dict(feet)
    for clip,start,end,distance,to in actions:
        if CLIPS[clip]['channel']!='legs': continue
        if clip=='walk':
            goal,count=80 if distance>0 else -80,strides(distance,build)
            targets=[(-1 if k%2==0 else 1,x+distance*min(k+1,count)/count,goal) for k in range(count+1)]
        else:
            goal,count=to,1
            targets=[(-1 if to<facing else 1,x,to),(1 if to<facing else -1,x,to)]
        period=(end-start)/len(targets)
        for k,(side,at,face) in enumerate(targets):
            spot=place(at,face,side)
            steps.append((start+(k+.04)*period,start+(k+.94)*period,side,feet[side],spot))
            feet[side]=spot
        moves.append((clip,start,end,x,distance or 0,count,facing,goal))
        x,facing=x+(distance or 0),goal
    return begin,moves,steps

def body(moves,frame,facing):
    """Root position, facing, and how deep the hips dip between steps."""
    x,dip=0.0,0.0
    for clip,start,end,x0,distance,count,face0,face1 in moves:
        if frame<start: break
        t=(frame-start)/(end-start)*(count+1)
        if clip=='walk':
            # Constant speed in the middle. The first and last steps each cover half a stride.
            u=min(max(t,0),count+1)
            part=u*u/2 if u<1 else u-.5 if u<count else count-(count+1-u)**2/2
            x=x0+distance*part/count
            facing=face0+(face1-face0)*smooth(u)
            if u<count+1: dip=.0175*(1+cos(2*pi*u))*smooth(u*2)*smooth((count+1-u)*2)
        else:
            facing=face0+(face1-face0)*smooth((frame-start)/(end-start))
            dip=.012*sin(pi*min(1,(frame-start)/(end-start)))
    return x,facing,dip

def foot(begin,steps,side,frame):
    """Ground position, heading, height and pitch of one foot, and whether it is planted."""
    spot=begin[side]
    for start,end,which,source,target in steps:
        if which!=side or frame<=start: continue
        if frame>=end:
            spot=target
            continue
        u=(frame-start)/(end-start)
        reach=hypot(target[0]-source[0],target[1]-source[1])
        lift=(.03+.09*min(reach,.5))*sin(pi*u)**.8
        return (*blend(source,target,smooth(u)),lift,.55*sin(2*pi*u)*min(1,reach*3)*-1,False)
    return (*spot,0.0,0.0,True)

def bend(root,end,first,second,toward):
    """Two-bone IK. The joint bends toward the given direction."""
    line=minus(end,root)
    d=min(length(line),(first+second)*.9999)
    along=unit(line)
    a=(first*first-second*second+d*d)/(2*d)
    side=unit(minus(toward,scale(along,dot(toward,along))))
    return add(root,scale(along,a),scale(side,sqrt(max(0,first*first-a*a))))

def envelope(actions,clip,frame,fps):
    """How strongly an overlaid clip applies now, and the seconds since it started."""
    for name,start,end,_,_ in actions:
        if name==clip and start<=frame<end:
            ramp=min(8,(end-start)/3)
            return smooth((frame-start)/ramp)*smooth((end-frame)/ramp),(frame-start)/fps
    return 0.0,0.0

def blink(frame,fps):
    """One blink in every 2.6 second window, at a repeatable moment."""
    window=int(frame/fps//2.6)
    middle=window*2.6+.5+Random(window*7919+13).random()*1.7
    return max(0.0,1-abs(frame/fps-middle)/.085)

def lips(open_,wide,round_,bite,tongue):
    """Pip's mouth inside a word, in body heights: half its width, half its height, half the height of the tongue, and
    half the thickness of the dark line under its teeth. The drawn face and the 3D face both use it."""
    width,high=(9.5+10*wide-3.5*round_)/360,(2.1+11.5*open_)/360
    seen=max((tongue-.2)/.35 if open_>.1 else 0,(open_-.6)/.3)
    return width,high,.36*high*min(1,max(0,seen)),.0027*min(1,max(0,(bite-.35)/.4))

def joints(actions,facing,frame,fps,build=PIP):
    """Evaluate the whole skeleton except the antenna, which is simulated."""
    begin,moves,steps=plan(actions,facing,build)
    x,facing,dip=body(moves,frame,facing)
    ahead,left=axes(facing)
    up=(0,0,1)
    seconds=frame/fps
    breath=.0035*sin(2*pi*seconds/3.4)
    feet={side:foot(begin,steps,side,frame) for side in (1,-1)}
    out={}
    hip=build.hip-dip+breath*.4
    reach=build.thigh+build.shin
    ankles={}
    for side,(fx,fy,heading,lift,pitch,_) in feet.items():
        # A tipped foot would push its toes into the ground, so the ankle rises with it.
        lift=max(lift,build.sole*sin(-pitch))
        ankles[side]=(fx,fy,build.ankle+lift)
        # The hips never rise above what a planted leg can reach, so a foot is never dragged.
        flat=length(minus((fx,fy,0),add((x,0,0),scale(left,build.hip_width*side))))
        hip=min(hip,ankles[side][2]+sqrt(max(.01,(reach*.995)**2-flat*flat)))
    pelvis=(x,0,hip)
    lean=.055 if any(c=='walk' and a<=frame<b for c,a,b,*_ in moves) else 0
    lean*=min((smooth((frame-a)/8)*smooth((b-frame)/8) for c,a,b,*_ in moves if c=='walk' and a<=frame<b),default=0)
    spine=unit(add(up,scale(ahead,lean)))
    neck=add(pelvis,scale(spine,build.neck-build.hip+breath))
    nodding,since=envelope(actions,'nod',frame,fps)
    pitch=nodding*.30*(.5-.5*cos(2*pi*1.6*since))
    head=unit(add(scale(spine,cos(pitch)),scale(ahead,sin(pitch))))
    out.update(pelvis=pelvis,neck=neck,crown=add(neck,scale(head,build.crown-build.neck)))
    waving,since=envelope(actions,'wave',frame,fps)
    for side,name in ((1,'l'),(-1,'r')):
        outward=scale(left,side)
        fx,fy,heading,lift,tilt,_=feet[side]
        toe,_=axes(heading)
        root=add(pelvis,scale(outward,build.hip_width))
        out[f'hip_{name}']=root
        out[f'ankle_{name}']=ankles[side]
        out[f'knee_{name}']=bend(root,ankles[side],build.thigh,build.shin,ahead)
        out[f'toe_{name}']=add(ankles[side],scale(unit(add(scale(toe,cos(tilt)),scale(up,sin(tilt)))),build.toe))
        # Each arm mirrors the opposite foot, which keeps the swing in step without a second clock.
        other=feet[-side]
        swing=max(-.75,min(.75,dot((other[0]-x,other[1],0),ahead)*3.6*PIP.stride/build.stride))
        shoulder=add(pelvis,scale(spine,build.shoulder-build.hip+breath),scale(outward,build.shoulder_width))
        upper=unit(add(scale(up,-cos(swing)),scale(ahead,sin(swing)),scale(outward,build.spread)))
        low=swing*(1-min(1,build.fold/.3)*.6)+.35+build.fold
        fore=unit(add(scale(up,-cos(low)),scale(ahead,sin(low)),scale(outward,.10*build.spread/PIP.spread)))
        if name=='r' and waving:
            sway=.55*sin(2*pi*1.9*since)
            upper=unit(blend(upper,unit(add(scale(outward,1),scale(up,.35),scale(ahead,.25))),waving))
            fore=unit(blend(fore,unit(add(scale(up,1),scale(outward,.25+build.clear+sway),scale(ahead,.2))),waving))
        elbow=add(shoulder,scale(upper,build.upper_arm))
        out.update({f'shoulder_{name}':shoulder,f'elbow_{name}':elbow,f'hand_{name}':add(elbow,scale(fore,build.forearm))})
    return out,facing,{name:feet[side][5] for side,name in ((1,'l'),(-1,'r'))}

def simulate(actions,facing,frames,fps):
    """Spring the antenna from frame 0. Frame N depends on every frame before it, so callers bake the result."""
    state,baked=None,[]
    substeps=max(1,round(240/fps))
    dt=1/(fps*substeps)
    last=None
    for frame in range(frames):
        points,_,_=joints(actions,facing,frame,fps)
        here=(points['crown'],unit(minus(points['crown'],points['neck'])))
        last=last or here
        if state is None:
            state=[]
            reach=0
            for part in ANTENNA:
                reach+=part
                state.append([add(here[0],scale(here[1],reach)),(0,0,0)])
        for step in range(1,substeps+1):
            u=step/substeps
            root,axis=blend(last[0],here[0],u),unit(blend(last[1],here[1],u))
            previous,reach=root,0
            for i,(part,node) in enumerate(zip(ANTENNA,state)):
                reach+=part
                rest=add(root,scale(axis,reach))
                stiff=(900,420,240)[i]
                speed=add(node[1],scale(add(scale(minus(rest,node[0]),stiff),scale(node[1],-9)),dt))
                moved=add(node[0],scale(speed,dt))
                fixed=add(previous,scale(unit(minus(moved,previous)),part))
                node[0],node[1]=fixed,speed
                previous=fixed
        last=here
        baked.append([[round(c,5) for c in node[0]] for node in state])
    return baked

def skeleton(actions,facing,frame,fps,baked=None,build=PIP):
    """Joint positions rounded to a hundredth of a millimeter on a one meter figure, ready to use as a cache key."""
    points,face,planted=joints(actions,facing,frame,fps,build)
    return {'joints':{name:[round(c,5) for c in point] for name,point in points.items()},'facing':round(face,3),
            **({'antenna':baked[frame]} if baked else {'palm':round(envelope(actions,'wave',frame,fps)[0],4)}),
            'planted':planted,'blink':round(blink(frame,fps),3)}

def contacts(actions,facing,frames,build=PIP):
    """Contact markers: the frame ranges in which each foot is planted."""
    begin,_,steps=plan(actions,facing,build)
    marks={'l':[],'r':[]}
    for side,name in ((1,'l'),(-1,'r')):
        open_=None
        for frame in range(frames+1):
            down=frame<frames and foot(begin,steps,side,frame)[5]
            if down and open_ is None: open_=frame
            if not down and open_ is not None:
                marks[name].append([open_,frame])
                open_=None
    return marks
