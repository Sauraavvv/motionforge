"""Build motionforge/voice from public sources. Only needed to change how speech is matched, never to use it.

python3 tools/voice_model.py words cmudict.dict
python3 tools/voice_model.py sounds FOLDER
words packs the CMU Pronouncing Dictionary, https://github.com/cmusphinx/cmudict.
sounds learns the 39 sounds from CMU ARCTIC recordings, http://festvox.org/cmu_arctic. The model in use heard 60 sentences
from each of awb, bdl, clb, jmk, ksp, rms and slt, whose license allows any use. FOLDER holds text.data, the file
etc/txt.done.data of any speaker, and one folder per speaker with wav/*.wav and, for some speakers, lab/*.lab."""
from concurrent.futures import ProcessPoolExecutor
import json
import lzma
from pathlib import Path
import re
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from motionforge import align
from motionforge.words import CODE,DATA,spoken

# The labels name a few sounds more finely than the dictionary does.
SAME={'ax':'AH','axr':'ER','ix':'IH','el':'L','em':'M','en':'N','dx':'T','hv':'HH','nx':'N','ux':'UW','pau':'SIL','ssil':'SIL','h#':'SIL','sil':'SIL','brth':'SIL'}
LEAST=.01  # No value may vary less than this, or one odd recording would rule out a sound.

def pack(source):
    words={}
    for line in open(source,encoding='utf-8'):
        line=line.split('#')[0].split()
        if not line: continue
        written=re.sub(r'\(\d\)$','',line[0])
        word=written.strip(".'")
        if not re.fullmatch("[a-z]+('[a-z]+)*",word) or written.endswith('.') and len(word)==1: continue
        code=''.join(CODE[re.sub(r'\d','',sound)] for sound in line[1:])
        if code not in words.setdefault(word,[]): words[word].append(code)
    text='\n'.join(f'{word} {",".join(codes)}' for word,codes in sorted(words.items()))
    (DATA/'words.xz').write_bytes(lzma.compress(text.encode(),preset=9|lzma.PRESET_EXTREME))
    print(len(words),'words')

def load(job):
    """One recording: its description, the words of its text, and its labels if there are any."""
    wav,text=job
    rows=align.level(align.describe(align.hear(wav)))
    lab=wav.parent.parent/'lab'/f'{wav.stem}.lab'
    marks,last=[],0
    if lab.is_file():
        for line in lab.read_text().split('\n'):
            line=line.split()
            if len(line)==3:
                end=round(float(line[0])*100)
                name=SAME.get(line[2],line[2].upper())
                if name in align.SOUNDS: marks.append((name,last,end))
                last=end
    return wav.parent.parent.name,rows,[readings for _,readings in spoken(text)],marks

def unit(name,part): return 0 if name=='SIL' else 1+(align.SOUNDS.index(name)-1)*align.PARTS+part

def from_labels(rows,marks):
    """Split every labelled sound into equal thirds."""
    route=[]
    for name,a,b in marks: route+=[unit(name,(i-a)*align.PARTS//(b-a)) for i in range(a,b)]
    return route[:len(rows)]

def total(pairs):
    """Sums from which the usual values and their spread follow."""
    count=1+(len(align.SOUNDS)-1)*align.PARTS
    size=2*(align.SHAPES+1)
    sums=[[0,0,[0.0]*size,[0.0]*size] for _ in range(count)]
    for rows,route in pairs:
        last=None
        for row,k in zip(rows,route):
            entry=sums[k]
            entry[0]+=1
            entry[1]+=k!=last
            entry[2]=list(map(align.add,entry[2],row))
            entry[3]=[a+v*v for a,v in zip(entry[3],row)]
            last=k
    return sums

def learn(sums):
    parts,steps=[],[]
    for n,visits,first,second in sums:
        means=[v/n for v in first]
        parts.append(([round(m,4) for m in means],[round(max(LEAST,s/n-m*m),4) for s,m in zip(second,means)]))
        steps.append(round(max(1.05,n/visits),2))
    return {'parts':parts,'steps':steps}

def refit(job):
    """Match a group of recordings with the current model and add up what each sound looked like."""
    data,group=job
    align.model=lambda parts=[align.prepare(*p) for p in data['parts']],steps=[(align.log(1-1/s),align.log(1/s)) for s in data['steps']]:(parts,steps)
    align.MEANS=lambda:[p[0] for p in data['parts']]
    pairs=[]
    for _,rows,words,_ in group:
        states,ends=align.network(words)
        route=align.follow(align.compare(rows,align.model()[0]),states,ends,align.model()[1])
        if route: pairs.append((rows,[states[j][0] for j in route]))
    return total(pairs)

def merge(all_sums):
    return [[sum(s[k][0] for s in all_sums),sum(s[k][1] for s in all_sums),*([sum(c) for c in zip(*(s[k][i] for s in all_sums))] for i in (2,3))] for k in range(len(all_sums[0]))]

def gather(folder,pool,skip=()):
    texts=dict(re.findall(r'\(\s*(\S+)\s+"(.*)"\s*\)',(folder/'text.data').read_text()))
    jobs=[(wav,texts[wav.stem]) for wav in sorted(folder.glob('*/wav/*.wav')) if wav.stem in texts and wav.parent.parent.name not in skip]
    return list(pool.map(load,jobs,chunksize=8))

def train(heard,pool,rounds=4):
    data=learn(total([(rows,from_labels(rows,marks)) for _,rows,_,marks in heard if marks]))
    for _ in range(rounds): data=learn(merge(list(pool.map(refit,[(data,heard[i::8]) for i in range(8)]))))
    return data

def main(what,source):
    if what=='words': return pack(source)
    with ProcessPoolExecutor(4) as pool:
        data=train(gather(Path(source),pool),pool)
    (DATA/'sounds.json').write_text(json.dumps(data,separators=(',',':')))
    print(len(data['parts']),'parts of sounds')

if __name__=='__main__':
    main(*sys.argv[1:3])
