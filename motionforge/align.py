"""Find when each sound of a known text is spoken in a recording. Works offline, and the result goes into the sound file.

The recording is cut into steps of 10 ms and described the way speech recognizers do it, by the shape of its spectrum.
A small model knows how each of 39 sounds usually looks. The best path through the text then gives every sound its time.
tools/voice_model.py builds that model."""
from array import array
from cmath import exp
from functools import lru_cache
import json
from math import cos,log,log10,pi
from operator import add,mul,sub
import subprocess
import unicodedata
from . import system
from .words import DATA,SOUND,spoken

RATE=16000
STEP=160  # 10 ms
SPAN=400  # Each step looks at 25 ms.
LAG=7  # The middle of what a step looks at, less half a step.
FULL=512
BANDS,SHAPES=24,12
SOUNDS=['SIL',*sorted(SOUND.values())]
PARTS=3  # A sound has a beginning, a middle and an end.
BEAM=700  # Paths that are this much less likely than the best one are given up.
SMALL=20_000_000  # Steps times states that a search without giving up can still handle, in about 7 seconds.
MARK=b'lips'  # The name of the chunk in a WAV file.
WINDOW=[.54-.46*cos(2*pi*i/(SPAN-1)) for i in range(SPAN)]
TWIST={n:[exp(-2j*pi*k/n) for k in range(n//2)] for n in (8,16,32,64,128,256,512)}
WAVES=[[cos(pi*k*(b+.5)/BANDS) for b in range(BANDS)] for k in range(1,SHAPES+1)]

def filters():
    """Overlapping triangles that grow wider toward high tones, as hearing does."""
    mel=lambda hz:2595*log10(1+hz/700)
    low,high=mel(80),mel(7600)
    edges=[700*(10**((low+(high-low)*i/(BANDS+1))/2595)-1)*FULL/RATE for i in range(BANDS+2)]
    result=[]
    for a,b,c in zip(edges,edges[1:],edges[2:]):
        first,last=int(a)+1,int(c)+1
        result.append((first,last,[(k-a)/(b-a) if k<=b else (c-k)/(c-b) for k in range(first,last)]))
    return result

FILTERS=filters()

def fourier(x):
    n=len(x)
    if n==4:
        a,b,c,d=x
        p,q,r,s=a+c,a-c,b+d,(b-d)*1j
        return [p+r,q-s,p-r,q+s]
    even=fourier(x[::2])
    odd=list(map(mul,TWIST[n],fourier(x[1::2])))
    return [*map(add,even,odd),*map(sub,even,odd)]

def describe(samples):
    """Twelve numbers for the shape of the spectrum and one for loudness, every 10 ms. Then how fast each one changes."""
    low=[0.0,*samples]
    sharp=[b-.97*a for a,b in zip(low,samples)]  # Lifts high tones, where consonants live.
    count=max(1,1+(len(sharp)-SPAN+STEP-1)//STEP)
    sharp+=[0.0]*(SPAN+STEP*count-len(sharp))
    rest=[0.0]*(FULL-SPAN)
    rows=[]
    for i in range(0,count,2):
        # Two real pieces go through one complex transform and come apart again afterwards.
        one,two=([*map(mul,WINDOW,sharp[j*STEP:j*STEP+SPAN]),*rest] for j in (i,i+1))
        z=fourier(list(map(complex,one,two)))
        back=[z[0],*z[:FULL//2-1:-1]]
        for half in (1,-1):
            power=[abs(a+half*b.conjugate())**2 for a,b in zip(z,back)]
            bands=[log(sum(map(mul,weights,power[first:last]))+1) for first,last,weights in FILTERS]
            total=sum(bands)/BANDS
            rows.append([*(sum(map(mul,wave,bands))/BANDS for wave in WAVES),total])
    del rows[count:]
    far=lambda i:rows[max(0,min(count-1,i))]
    return [[*row,*(((c-b)+2*(d-a))/10 for a,b,c,d in zip(far(i-2),far(i-1),far(i+1),far(i+2)))] for i,row in enumerate(rows)]

def level(rows):
    """Take away what the voice, the room and the microphone add to every step."""
    loud=sorted(row[SHAPES] for row in rows)[int((len(rows)-1)*.95)]
    voiced=[row for row in rows if row[SHAPES]>loud-3.5] or rows
    usual=[sum(column)/len(voiced) for column in zip(*voiced)][:SHAPES]+[loud]+[0]*(SHAPES+1)
    return [list(map(sub,row,usual)) for row in rows]

def hear(path):
    """The samples of any sound file at 16 kHz."""
    from .export import ffmpeg
    done=subprocess.run([ffmpeg(),'-v','error','-nostdin','-protocol_whitelist','file','-i',str(path),'-vn','-ac','1','-ar',str(RATE),'-f','s16le','-'],capture_output=True,**system.QUIET)
    if done.returncode: raise ValueError('FFmpeg cannot read this sound')
    return array('h',done.stdout)

@lru_cache(maxsize=1)
def model():
    """For every part of every sound: usual values, how much they vary, and how long it lasts."""
    data=json.loads((DATA/'sounds.json').read_bytes())
    return [prepare(*part) for part in data['parts']],[(log(1-1/steps),log(1/steps)) for steps in data['steps']]

def prepare(means,spreads):
    """Turn a bell curve into one product over the values and their squares."""
    pull=[1/v for v in spreads]
    return (-.5*sum(m*m*p+log(2*pi*v) for m,p,v in zip(means,pull,spreads)),[*(m*p for m,p in zip(means,pull)),*(-.5*p for p in pull)])

def compare(rows,parts):
    """How well every step fits every part of every sound."""
    result=[]
    for row in rows:
        both=[*row,*map(mul,row,row)]
        result.append([base+sum(map(mul,weights,both)) for base,weights in parts])
    return result

def network(words):
    """States in reading order. Each holds its part of a sound, the states before it, and where in the text it stands.
    Silence may come before and after any word, and the readings of a word are parallel ways through it."""
    states,ends=[],[]
    def silence(before): states.append((0,before,None)); return len(states)-1
    ends=[silence([])]
    first=True
    for w,readings in enumerate(words):
        starts=[-1,*ends] if first else ends
        exits=[]
        for r,reading in enumerate(readings):
            before=starts
            for s,sound in enumerate(reading):
                for part in range(PARTS):
                    states.append((1+(SOUNDS.index(sound)-1)*PARTS+part,before,(w,r,s)))
                    before=[len(states)-1]
            exits+=before
        ends,first=[*exits,silence(exits)],False
    return states,ends

def follow(scores,states,ends,steps,beam=None):
    """The most likely path. Returns the state of every step."""
    beam=beam or BEAM
    reach=list(range(len(states)))  # The furthest state that each one leads to.
    for j,(_,before,_) in enumerate(states):
        for k in before:
            if k>=0: reach[k]=max(reach[k],j)
    never=float('-inf')
    now=[scores[0][unit] if j==0 or -1 in before else never for j,(unit,before,_) in enumerate(states)]
    low,high=0,max(j for j,v in enumerate(now) if v>never)+1
    now=now[:high]
    trail=[]
    stay,leave=[steps[unit][0] for unit,_,_ in states],[steps[unit][1] for unit,_,_ in states]
    for heard in scores[1:]:
        top=max(now)
        alive=[low+i for i,v in enumerate(now) if v>top-beam]
        start,stop=alive[0],max(reach[j] for j in alive)+1
        fresh,came=[],[]
        for j in range(start,stop):
            unit,before,_=states[j]
            best,source=(now[j-low]+stay[j],j) if j<high else (never,j)
            for k in before:
                if low<=k<high and now[k-low]+leave[k]>best: best,source=now[k-low]+leave[k],k
            fresh.append(best+heard[unit])
            came.append(source)
        trail.append((start,came))
        now,low,high=fresh,start,stop
    final=[(now[j-low],j) for j in ends if low<=j<high]
    if not final or max(final)[0]==never: return None
    path=[max(final)[1]]
    for start,came in reversed(trail): path.append(came[path[-1]-start])
    return path[::-1]

def place(rows,words,rounds=2):
    """Fit the words to a described recording. A second round first learns how this voice differs from the usual one."""
    parts,steps=model()
    states,ends=network(words)
    rows,path=level(rows),None
    for turn in range(rounds):
        if path:
            # Only the shape of the spectrum moves, and a short recording moves it less.
            heard=[(row,MEANS()[states[j][0]]) for row,j in zip(rows,path) if states[j][2]]
            trust=1/(len(heard)+60)
            shift=[sum(row[k]-usual[k] for row,usual in heard)*trust for k in range(SHAPES)]+[0]*(SHAPES+2)
            rows=[list(map(sub,row,shift)) for row in rows]
        scores=compare(rows,parts)
        path=follow(scores,states,ends,steps)
        if not path and len(rows)*len(states)<SMALL: path=follow(scores,states,ends,steps,float('inf'))
        if not path: return None
    return path,states,scores

@lru_cache(maxsize=1)
def MEANS():
    return [part[0] for part in json.loads((DATA/'sounds.json').read_bytes())['parts']]

def chunks(data):
    """The parts of a WAV file as (name, position, content)."""
    spot=12
    while spot+8<=len(data):
        size=int.from_bytes(data[spot+4:spot+8],'little')
        yield data[spot:spot+4],spot,data[spot+8:spot+8+size]
        spot+=8+size+size%2

def engrave(data,times):
    """Put the times into a WAV file as a chunk of its own. Players skip it, and the sound itself stays as it was."""
    kept=b''.join(name+len(part).to_bytes(4,'little')+part+b'\0'*(len(part)%2) for name,_,part in chunks(data) if name!=MARK)
    note=json.dumps(times,ensure_ascii=False,separators=(',',':')).encode()
    kept+=MARK+len(note).to_bytes(4,'little')+note+b'\0'*(len(note)%2)
    return b'RIFF'+(len(kept)+4).to_bytes(4,'little')+b'WAVE'+kept

@lru_cache(maxsize=64)
def times(path):
    """What align found for a sound in the library, or None if nobody has told what is said in it."""
    with open(path,'rb') as file:
        note=next((part for name,_,part in chunks(file.read()) if name==MARK),None)
    return json.loads(note) if note else None

def align(path,text):
    """When every word and sound of a text is spoken, in milliseconds.
    fit tells how much worse the text explains the sound than free guessing does. A wrong text gives a high number."""
    foreign=[c for c in text if c.isalpha() and not c.isascii() and not '\u0900'<=c<='\u097f' and not unicodedata.name(c,'').startswith(('LATIN','MODIFIER'))]
    said=[] if foreign else spoken(text)
    if not said: raise ValueError('There are no words to match in this text. It takes English, Hindi, and Hindi in Latin letters')
    rows=describe(hear(path))
    found=place(rows,[readings for _,readings in said])
    if not found: raise ValueError('These words do not go through this recording. Check that the text is what is said in it, from beginning to end')
    route,states,scores=found
    words,sounds,loss,heard=[],[],0,0
    for step,j in enumerate(route):
        unit,_,spot=states[j]
        if spot is None: continue
        loss+=max(scores[step])-scores[step][unit]
        heard+=1
        begin,end=step*10+LAG,step*10+10+LAG
        if words and words[-1][3]==spot[0]: words[-1][2]=end
        else: words.append([said[spot[0]][0],begin,end,spot[0]])
        if sounds and sounds[-1][3]==spot: sounds[-1][2]=end
        else: sounds.append([SOUNDS[1+(unit-1)//PARTS],begin,end,spot])
    return {'text':text,'fit':round(loss/heard,2),'words':[word[:3] for word in words],'sounds':[sound[:3] for sound in sounds]}
