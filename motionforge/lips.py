"""Mouth shapes for words. Turns timed speech sounds into the state of a mouth at any moment.

Fifteen shapes stand for every sound, the same set that game engines and avatars use. Lips never jump from one to the next:
each shape pulls on its neighbors, so a vowel colors the consonants around it. P, B, M, F and V are the exception. Viewers
notice when lips fail to meet there, so each of them gets at least one frame of its own."""
from functools import lru_cache
from math import exp

# open, wide, round, lip under the teeth, tongue. Then how strongly the shape holds against its neighbors, and its reach in ms.
SHAPES={'sil':((0,.5,0,0,0),.8,45),'PP':((0,.45,.1,0,0),2.2,22),'FF':((.16,.5,0,1,0),1.9,24),'TH':((.26,.5,0,0,1),1.1,35),
        'DD':((.2,.55,0,0,.55),.45,32),'kk':((.28,.5,0,0,0),.25,32),'CH':((.24,.2,.7,0,0),1.2,50),'SS':((.13,.75,0,0,0),1.0,35),
        'nn':((.24,.5,0,0,.6),.45,32),'RR':((.3,.3,.45,0,0),.7,45),'aa':((1,.5,0,0,0),1.15,42),'E':((.58,.85,0,0,0),1.05,42),
        'I':((.32,1,0,0,0),1.05,42),'O':((.72,.2,.8,0,0),1.25,55),'U':((.3,0,1,0,0),1.35,62)}
VOWELS={'aa','E','I','O','U'}
CLOSED={'PP','FF'}  # Shapes that must be seen.
SHOWN={**dict.fromkeys(('P','B','M'),('PP',)),**dict.fromkeys(('F','V'),('FF',)),**dict.fromkeys(('TH','DH'),('TH',)),**dict.fromkeys(('T','D'),('DD',)),
       **dict.fromkeys(('K','G','NG','HH'),('kk',)),**dict.fromkeys(('CH','JH','SH','ZH'),('CH',)),**dict.fromkeys(('S','Z'),('SS',)),
       **dict.fromkeys(('N','L'),('nn',)),**dict.fromkeys(('R','ER'),('RR',)),**dict.fromkeys(('AA','AE','AH'),('aa',)),'EH':('E',),
       **dict.fromkeys(('IH','IY','Y'),('I',)),'AO':('O',),**dict.fromkeys(('UH','UW','W'),('U',)),
       'EY':('E','I'),'AY':('aa','I'),'AW':('aa','U'),'OW':('O','U'),'OY':('O','I')}
# AH is short and quiet in most words, so it opens less than a full A.
SMALL={'AH':.62,'IH':.85,'UH':.9}

def track(sounds):
    """Shapes in order as (shape, begin, end, size). A gliding vowel becomes two, and a pause closes the mouth."""
    result,clock=[],None
    for name,begin,end in sounds:
        if clock is not None and begin-clock>=90: result.append(('sil',clock,begin,1))
        kinds=SHOWN[name]
        middle=begin+(end-begin)*.55 if len(kinds)>1 else end
        result+=[(kinds[0],begin,middle,SMALL.get(name,1)),*([(kinds[1],middle,end,1)] if len(kinds)>1 else [])]
        clock=end
    return result and [('sil',result[0][1]-10_000,result[0][1],1),*result,('sil',clock,clock+10_000,1)]

def weigh(shapes,first,last):
    """The share of every shape during one frame, which lasts from first to last in milliseconds."""
    middle=(first+last)/2
    for kind,begin,end,_ in shapes:
        if kind in CLOSED and (first<=(begin+end)/2<last or begin<=first and end>=last): return {kind:(1.0,1.0)}
    pull={}
    for kind,begin,end,size in shapes:
        away=max(begin-middle,middle-end,0)
        if away<320:
            _,strength,reach=SHAPES[kind]
            # A short sound has less time to form, so it holds less.
            force=strength*exp(-away/reach)*min(1,.45+(end-begin)/110)
            total,big=pull.get(kind,(0,0))
            pull[kind]=total+force,big+force*size
    whole=sum(force for force,_ in pull.values()) or 1
    return {kind:(force/whole,big/force) for kind,(force,big) in pull.items() if force/whole>.02}

def mouth(shares,level):
    """One state for a drawn or modeled mouth, each value from 0 to 1. Louder speech opens it further."""
    values=[sum(share*SHAPES[kind][0][i]*(size if i==0 else 1) for kind,(share,size) in shares.items()) for i in range(5)]
    values[0]*=.62+.38*min(1,level*1.15)
    if shares.get('sil',(0,0))[0]>.72 or not shares: return 0.0,.5
    return tuple(round(min(1,v),2) for v in values)

# Imported faces

def key(name): return ''.join(c for c in name.lower() if c.isalnum())

KITS={'visemes':{kind:(f'viseme{kind.lower()}',f'vrcv{other}') for kind,other in
                 {'PP':'pp','FF':'ff','TH':'th','DD':'dd','kk':'kk','CH':'ch','SS':'ss','nn':'nn','RR':'rr','aa':'aa','E':'e','I':'ih','O':'oh','U':'ou'}.items()},
      'vowels':{'aa':('fclmtha','moutha','aa','a','あ'),'I':('fclmthi','mouthi','ih','i','い'),'U':('fclmthu','mouthu','ou','u','う'),
                'E':('fclmthe','mouthe','ee','e','え'),'O':('fclmtho','moutho','oh','o','お')},
      'arkit':{part:(part.lower(),) for part in ('jawOpen','mouthFunnel','mouthPucker','mouthRollLower','mouthUpperUpLeft','mouthUpperUpRight','mouthStretchLeft',
                'mouthStretchRight','mouthPressLeft','mouthPressRight','mouthLowerDownLeft','mouthLowerDownRight')}}
NEEDED={'visemes':{'PP','aa','E','O','U'},'vowels':{'aa','I','U','E','O'},'arkit':{'jawOpen','mouthPucker','mouthFunnel'}}
# How five vowels stand in for the consonants of a face that has no shapes for those.
BORROW={'TH':{'E':.3},'DD':{'I':.35},'kk':{'aa':.25},'CH':{'U':.55},'SS':{'I':.4},'nn':{'I':.4},'RR':{'O':.35},'FF':{'I':.15}}

def kit(names):
    """Which set of mouth shapes a face has, as (set, {part: shape names}). None if it can only open and close."""
    keys={}
    for name in dict.fromkeys(names): keys.setdefault(key(name),[]).append(name)
    for label,parts in KITS.items():
        found={}
        for part,options in parts.items():
            # Exporters put the name of the mesh in front. A single letter must match on its own.
            hits=next((hits for option in options if (hits:=[n for k,listed in keys.items() if k==option or len(option)>4 and k.endswith(option) for n in listed])),None)
            if hits: found[part]=hits
        if NEEDED[label]<=set(found): return label,found
    return None

def pose_face(kit,shares,level):
    """Values for the shapes of an imported face, by name."""
    label,parts=kit
    values={}
    def put(part,value):
        if value>.005 and part in parts: values[part]=values.get(part,0)+value
    loud=.62+.38*min(1,level*1.15)
    if label=='arkit':
        state=mouth(shares,level)
        open_,wide,round_,bite,_=state if len(state)==5 else (0,.5,0,0,0)
        spread=max(0,wide-.5)*2*(1-round_)
        closed=shares.get('PP',(0,0))[0]
        for part,value in {'jawOpen':open_*.62,'mouthFunnel':round_*min(1,open_*1.3)*.8,'mouthPucker':round_*(1-open_)*.9,'mouthRollLower':bite*.7}.items(): put(part,value)
        for side in ('Left','Right'):
            for part,value in {'mouthUpperUp':bite*.35+spread*.12,'mouthStretch':spread*.45,'mouthPress':closed*.5,'mouthLowerDown':open_*(1-round_)*.3}.items(): put(part+side,value)
    else:
        for kind,(share,size) in shares.items():
            grow=share*size*(loud if kind in VOWELS else 1)
            if kind in parts: put(kind,grow)
            elif label=='vowels':
                for vowel,part in BORROW.get(kind,{}).items(): put(vowel,grow*part)
    return {name:round(min(1,value),2) for part,value in values.items() if value>=.01 for name in parts[part]}
