"""Sound on the shared timeline. The mix and the mouth both read the same samples, so they cannot drift apart."""
from array import array
from functools import lru_cache
import hashlib
import json
from operator import mul,sub
from pathlib import Path
import subprocess
import wave
from . import align,lips
from .assets import RATE,find,locate
from .core import folder,publish

SLICE=480  # Analysis steps of 10 ms.

def stored(name,inputs,source,make):
    """Bake a result once and keep it beside the project. A change to the inputs or the code makes a new file."""
    code=hashlib.sha256(Path(source).read_bytes()).hexdigest()
    path=folder('bakes')/f'{name}-{hashlib.sha256(json.dumps([inputs,code]).encode()).hexdigest()[:32]}.json'
    try:
        return json.loads(path.read_bytes())
    except (OSError,ValueError):
        result=make()
        publish(path,json.dumps(result).encode())
        return result

def sample(doc,frame):
    """The one place where a frame becomes a sample position."""
    return round(frame*RATE*doc.rate.den/doc.rate.num)

@lru_cache(maxsize=32)
def analyze(key):
    """Loudness and brightness for every 10 ms, each from 0 to 1."""
    return stored('mouth',[key],__file__,lambda:measure(locate(key,'wav')))

def measure(path):
    with wave.open(path) as sound:
        data=array('h',sound.readframes(sound.getnframes()))[::sound.getnchannels()]
    levels,bright=[],[]
    for i in range(0,len(data),SLICE):
        part=data[i:i+SLICE]
        levels.append((sum(map(mul,part,part))/len(part))**.5)
        bright.append(sum(map(abs,map(sub,part[1:],part)))/(sum(map(abs,part)) or 1))
    loud=sorted(levels)[int(len(levels)*.95)] or 1
    return {'level':[round(min(1,level/loud),4) if level>60 else 0 for level in levels],'bright':[round(min(1,b/.6),4) for b in bright]}

@lru_cache(maxsize=32)
def words(key):
    """The mouth shapes of a sound whose words are known."""
    times=align.times(locate(key,'wav'))
    return lips.track(times['sounds']) if times else None

def mouth(doc,shot,name,local,kit=None):
    """The mouth during one frame, and the values of an imported face that has its own mouth shapes.
    A sound with known words gives a shape for each of them. Any other sound only says how open and how wide,
    measured from the samples that play in that frame."""
    cue=next(cue for cue in shot.audio if cue.id==name)
    first,last=(sample(doc,f)-sample(doc,cue.at) for f in (local,local+1))
    total=find_samples(cue.asset)-cue.skip
    total=min(total,cue.samples or total)
    shapes=words(cue.asset)
    if last<=0 or first>=total:
        return (0.0,.5),{} if shapes and kit else None
    data=analyze(cue.asset)
    a,b=(cue.skip+max(0,first))//SLICE,(cue.skip+min(total,last)-1)//SLICE+1
    level=sum(data['level'][a:b])/max(1,b-a)
    if shapes:
        shares=lips.weigh(shapes,(cue.skip+first)*1000/RATE,(cue.skip+last)*1000/RATE)
        return lips.mouth(shares,level),lips.pose_face(kit,shares,level) if kit else None
    bright=sum(data['bright'][a:b])/max(1,b-a)
    return (round(min(1,.15+.8*level**1.3),2) if level>.06 else 0.0,round(min(1,bright),2)),None

@lru_cache(maxsize=64)
def find_samples(key):
    return find(key)['samples']

def cues(doc,start,end):
    """Every cue that sounds in [start, end), in samples counted from start, with the length and curve of its fades."""
    base,stop=sample(doc,start),sample(doc,end)
    result,spans=[],doc.spans()
    for i,(shot,first,last) in enumerate(spans):
        # Samples shared with the shot before and the shot after.
        enter=sample(doc,spans[i-1][2])-sample(doc,first) if i else 0
        leave=sample(doc,last)-sample(doc,spans[i+1][1]) if i+1<len(spans) else 0
        for cue in shot.audio:
            begin=sample(doc,first+cue.at)
            total=find_samples(cue.asset)-cue.skip
            if total<=0:
                raise ValueError(f'{cue.id} skips past the end of its sound')
            whole=begin+min(total,cue.samples or total)
            finish=min(whole,sample(doc,doc.frames if cue.runs_on else last))
            # Two sounds that swap places keep an even loudness on a quarter sine, not on a straight line.
            rise=(enter,'qsin') if not cue.fade_in and not cue.at else (sample(doc,cue.fade_in),'tri')
            fall=(leave,'qsin') if not cue.fade_out and finish<whole and not cue.runs_on else (sample(doc,cue.fade_out),'tri')
            if finish>base and begin<stop:
                result.append({'cue':cue,'begin':begin-base,'length':finish-begin,'rise':rise,'fall':fall})
    return result

def mix(doc,start,end,path):
    """Write the sound for frames [start, end) as WAV. Returns False when that range is silent."""
    from .export import ffmpeg
    parts=cues(doc,start,end)
    if not parts:
        return False
    total=sample(doc,end)-sample(doc,start)
    args,chains=[ffmpeg(),'-v','error','-nostdin','-y'],[]
    for i,part in enumerate(parts):
        cue,length=part['cue'],part['length']
        args+=['-i',locate(cue.asset,'wav')]
        chain=[f'aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=start_sample={cue.skip}:end_sample={cue.skip+length},asetpts=PTS-STARTPTS']
        # Every cue gets a 3 ms edge, so a cut never clicks.
        for kind,(ns,curve) in (('in',part['rise']),('out',part['fall'])):
            ns=min(length,max(144,ns))
            chain.append(f'afade=t={kind}:ss={length-ns if kind=="out" else 0}:ns={ns}:curve={curve}')
        chain.append(f'volume={cue.gain}dB')
        if part['begin']<0: chain.append(f'atrim=start_sample={-part["begin"]},asetpts=PTS-STARTPTS')
        if part['begin']>0: chain.append(f'adelay={part["begin"]}S:all=1')
        chains.append(f'[{i}:a]{",".join(chain)}[a{i}]')
    chains.append(''.join(f'[a{i}]' for i in range(len(parts)))+f'amix=inputs={len(parts)}:normalize=0:duration=longest,'
                  f'apad,atrim=end_sample={total}[out]')
    done=subprocess.run([*args,'-filter_complex',';'.join(chains),'-map','[out]','-ar',str(RATE),'-c:a','pcm_s16le',str(path)],
                        capture_output=True,text=True)
    if done.returncode:
        raise RuntimeError(f'The audio mix failed: {done.stderr.strip()[-400:]}')
    return True

def peak(path):
    with wave.open(str(path)) as sound:
        data=array('h',sound.readframes(sound.getnframes()))
    return max(max(data),-min(data))/32768
