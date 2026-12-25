"""From written words to speech sounds. English comes from a pronouncing dictionary, Hindi from its spelling, and Hindi in
Latin letters from the way people type it. A word may have several readings, and the recording decides which one was said.

Sounds are the 39 of the CMU dictionary. Hindi sounds use the nearest one, because the lips do not show the difference."""
from functools import lru_cache
import lzma
from pathlib import Path
import re
import unicodedata

DATA=Path(__file__).with_name('voice')
# One letter for each sound, so a reading is a short string in the dictionary file.
CODE=dict(zip('AA AE AH AO AW AY B CH D DH EH ER EY F G HH IH IY JH K L M N NG OW OY P R S SH T TH UH UW V W Y Z ZH'.split(),
              'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLM'))
SOUND={letter:name for name,letter in CODE.items()}
VOWELS={'AA','AE','AH','AO','AW','AY','EH','ER','EY','IH','IY','OW','OY','UH','UW'}
LETTERS=dict(zip('abcdefghijklmnopqrstuvwxyz','EY|B IY|S IY|D IY|IY|EH F|JH IY|EY CH|AY|JH EY|K EY|EH L|EH M|EH N|OW|P IY|K Y UW|AA R|EH S|T IY|Y UW|V IY|'
                 'D AH B AH L Y UW|EH K S|W AY|Z IY'.split('|')))
SIGNS={'%':('percent','प्रतिशत'),'&':('and','और'),'+':('plus','प्लस'),'=':('equals','बराबर'),'@':('at','ऐट'),'°':('degrees','डिग्री'),
       '$':('dollars','डॉलर'),'₹':('rupees','रुपये'),'€':('euros','यूरो'),'£':('pounds','पाउंड')}

@lru_cache(maxsize=1)
def dictionary():
    lines=lzma.decompress((DATA/'words.xz').read_bytes()).decode().split('\n')
    return {word:codes.split(',') for word,codes in (line.split(' ') for line in lines)}

# Numbers

ONES='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
TENS='twenty thirty forty fifty sixty seventy eighty ninety'.split()
ORDINAL={'one':'first','two':'second','three':'third','five':'fifth','eight':'eighth','nine':'ninth','twelve':'twelfth'}
HINDI='''शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस
सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चौवालीस पैंतालीस छियालीस
सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर
सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी
नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे'''.split()

def count(n,hindi=False):
    """A whole number in words."""
    if n<100:
        if hindi: return [HINDI[n]]
        return [ONES[n]] if n<20 else [TENS[n//10-2],*([ONES[n%10]] if n%10 else [])]
    steps=((10**7,'करोड़'),(10**5,'लाख'),(1000,'हज़ार'),(100,'सौ')) if hindi else ((10**9,'billion'),(10**6,'million'),(1000,'thousand'),(100,'hundred'))
    size,name=next(step for step in steps if n>=step[0])
    return [*count(n//size,hindi),name,*(count(n%size,hindi) if n%size else [])]

def number(text,hindi):
    """The words for a number as it is usually read. Years are read in pairs, and long digit strings one by one."""
    ending=re.search('(st|nd|rd|th)$',text)
    whole,_,part=re.sub('[^0-9.]','',''.join(str(int(c)) if c.isdigit() else c for c in text)).partition('.')
    whole=whole or '0'
    if len(whole)>9 or len(whole)>1 and whole[0]=='0': words=[w for c in whole for w in count(int(c),hindi)]
    elif not hindi and len(whole)==4 and ',' not in text and not part and (whole[1]!='0' and whole[0] in '12' and int(whole[:2])<21):
        words=[*count(int(whole[:2])),*(count(int(whole[2:])) if whole[2]!='0' else ['oh',*count(int(whole[2:]))] if whole[3]!='0' else ['hundred'])]
    else: words=count(int(whole),hindi)
    if part: words+=['दशमलव' if hindi else 'point',*(w for c in part for w in count(int(c),hindi))]
    if ending and not hindi: words[-1]=ORDINAL.get(words[-1]) or (words[-1][:-1]+'ieth' if words[-1].endswith('y') else words[-1]+'th')
    return words

# Hindi in its own script

PLAIN=dict(zip('कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह',
               'K|K HH|G|G HH|NG|CH|CH HH|JH|JH HH|N|T|T HH|D|D HH|N|T|T HH|D|D HH|N|P|P HH|B|B HH|M|Y|R|L|V|SH|SH|S|HH'.split('|')))
DOTTED={'क':'K','ख':'K HH','ग':'G','ज':'Z','फ':'F','ड':'R','ढ':'R HH','य':'Y','न':'N','र':'R','ळ':'L'}
FREE=dict(zip('अआइईउऊऋएऐओऔऑऍ','AH|AA|IH|IY|UH|UW|R IH|EY|EH|OW|AO|AO|AE'.split('|')))
JOINED=dict(zip('ािीुूृेैोौॉॅ','AA|IH|IY|UH|UW|R IH|EY|EH|OW|AO|AO|AE'.split('|')))
LIPS={'P','B','M'}
THROAT={'K','G','K HH','G HH'}

def devanagari(word):
    """Read a Hindi word. A consonant carries a short vowel unless another sign follows, and speech drops some of those."""
    out=[]  # Pairs of a sound and whether it is a short vowel that nobody wrote.
    chars=list(unicodedata.normalize('NFC',word))
    i=0
    while i<len(chars):
        c=chars[i]
        after=chars[i+1] if i+1<len(chars) else ''
        if c=='ज' and chars[i+1:i+3]==['्','ञ']:
            sounds,i,after=['G','Y'],i+2,chars[i+3] if i+3<len(chars) else ''
        elif c in PLAIN or c=='ळ':
            dotted=after=='़'
            sounds=[DOTTED.get(c,PLAIN.get(c)) if dotted or c=='ळ' else PLAIN[c]]  # A breathed consonant such as K HH counts as one.
            if dotted: i,after=i+1,chars[i+2] if i+2<len(chars) else ''
        elif c in FREE: sounds=None; out+=[(s,False) for s in FREE[c].split()]
        elif c in 'ंँ':
            sounds=None
            out.append(('nasal' if c=='ं' and after else 'N',False))
        else: sounds=None  # Signs with no sound of their own.
        if sounds:
            out+=[(s,False) for s in sounds]
            if after in JOINED and after: out+=[(s,False) for s in JOINED[after].split()]; i+=1
            elif after=='्': i+=1
            else: out.append(('AH',True))
        i+=1
    # The dot takes the place of the consonant after it: lips for प and म, throat for क, otherwise the tongue.
    out=[((('M' if follow[:1] in LIPS else 'NG' if follow in THROAT else 'N') if s=='nasal' else s),loose)
         for (s,loose),follow in zip(out,[*(s for s,_ in out[1:]),''])]
    vowels=[s in VOWELS for s,_ in out]
    if len(out)>2 and out[-1][1] and sum(vowels)>1: out.pop(); vowels.pop()
    # From the right, a short vowel between a vowel plus one consonant and one consonant plus a vowel falls silent.
    for k in range(len(out)-3,1,-1):
        if out[k][1] and not vowels[k-1] and vowels[k-2] and not vowels[k+1] and k+2<len(out) and vowels[k+2]:
            del out[k],vowels[k]
    return ' '.join(s for s,_ in out).split()

# Hindi typed in Latin letters

TYPED=[(a,b.split()) for a,b in (pair.split('=') for pair in
       'chh=CH HH|sh=SH|ch=CH|kh=K HH|gh=G HH|jh=JH HH|th=T HH|dh=D HH|ph=F|bh=B HH|gy=G Y|aa=AA|ee=IY|ii=IY|oo=UW|uu=UW|ai=EH|ay=EH|ei=EY|au=AO|ou=AO|'
       'a=AH|b=B|c=K|d=D|e=EY|f=F|g=G|h=HH|i=IH|j=JH|k=K|l=L|m=M|n=N|o=OW|p=P|q=K|r=R|s=S|t=T|u=UH|v=V|w=V|x=K S|y=Y|z=Z'.split('|'))]
LAST={'AH':'AA','IH':'IY','UH':'UW'}
COMMON=set('''hai hain nahi nahin kya mera meri mere aur yeh ye woh wo kaise ka ki ke ko se mein tha thi raha rahi rahe kar bhi toh hoon hun aap tum matlab accha acha
bahut namaste kyun kyunki lekin abhi kab kahan yahan wahan apna apni apne koi kuch sab jab tab phir fir agar magar iska uska unka inka hota hoti hote karo karna karte
karta karti gaya gayi gaye dekho dekhiye suno chalo bolo haan ji dost bhai yaar aaj kal ek teen paanch saal din raat ghar paani log logon baat kaam sakta sakti sakte
chahiye liye waala wala wali wale tera teri hamara hamare aapka aapki aapke isliye bas thoda zyada jaise waise kaun kitna kitne'''.split())

def typed(word):
    out,i=[],0
    while i<len(word):
        for letters,sounds in TYPED:
            if word.startswith(letters,i):
                # A doubled consonant is one longer sound.
                if not out or out[-len(sounds):]!=sounds or sounds[0] in VOWELS: out+=sounds
                i+=len(letters)
                break
        else: i+=1
    if out and len(out)>1 and out[-1] in LAST: out[-1]=LAST[out[-1]]
    return out

# English words that the dictionary lacks

# A pattern matches at one place in the word. ^ and $ are its ends, + is any vowel letter, and = is any other letter.
SPELLED=[(a,b.split()) for a,b in (pair.split('>') for pair in
    '^kn>N|^gn>N|^wr>R|^ps>S|^x>Z|^sch>S K|^mc>M AH K|^y>Y|tion>SH AH N|ssion>SH AH N|sion>ZH AH N|cian>SH AH N|cious>SH AH S|tious>SH AH S|ture$>CH ER|sure$>ZH ER|'
    'ough$>OW|ough>AO|augh>AO|eigh>EY|igh>AY|tch>CH|dge>JH|sch>SH|que$>K|ck>K|ph>F|sh>SH|ch>CH|th>TH|wh>W|gh>G|qu>K W|ng$>NG|ng=>NG G|nk>NG K|mb$>M|'
    'cce>K S EH|cci>K S IH|sce>S EH|sci>S AY|ce$>S|ge$>JH|se$>Z|ci>S IH|ce>S EH|cy>S IY|gy>JH IY|le$>AH L|les$>AH L Z|ed$>D|es$>Z|ey$>IY|ie$>IY|ies$>IY Z|'
    'eer>IH R|ear>IH R|air>EH R|are$>EH R|ier>IY ER|oor>AO R|our>AO R|ore$>AO R|ire$>AY ER|ure$>Y UH R|ar>AA R|er>ER|ir>ER|or>AO R|ur>ER|yr>IH R|'
    'eau>OW|ai>EY|ay>EY|au>AO|aw>AO|ee>IY|ea>IY|ei>IY|eu>UW|ew>UW|ia>IY AH|ie>IY|io>IY OW|oa>OW|oe>OW|oi>OY|oy>OY|oo>UW|ou>AW|ow$>OW|ow>AW|ue$>UW|ui>UW|'
    'a=e$>EY =|i=e$>AY =|o=e$>OW =|u=e$>UW =|e=e$>IY =|y=e$>AY =|a=es$>EY = Z|o=es$>OW = Z|i=es$>AY = Z|a$>AH|e$>|i$>IY|o$>OW|u$>UW|y$>IY|'
    'a>AE|e>EH|i>IH|o>AA|u>AH|y>IH|b>B|c>K|d>D|f>F|g>G|h>HH|j>JH|k>K|l>L|m>M|n>N|p>P|q>K|r>R|s$>Z|s>S|t>T|v>V|w>W|x>K S|z>Z'.split('|'))]
CONSONANT={letters:sounds[0] for letters,sounds in SPELLED if len(letters)==1 and sounds and sounds[0] not in VOWELS}

def spelled(word):
    """A guess from the spelling, for names and new words."""
    word=re.sub(r"([^aeiouc])\1",r'\1',re.sub('[^a-z]','',word))
    whole,out,i=f'^{word}$',[],1
    while i<len(whole)-1:
        for pattern,sounds in SPELLED:
            start=i-pattern.startswith('^')
            piece=whole[start:start+len(pattern)]
            if len(piece)==len(pattern) and all(p==c or p=='+' and c in 'aeiou' or p=='=' and c.isalpha() and c not in 'aeiouyw' for p,c in zip(pattern,piece)):
                loose=next((c for p,c in zip(pattern,piece) if p=='='),'')
                taken=len(pattern.strip('^$'))-(pattern.endswith('=') and len(pattern)>1)
                out+=[CONSONANT.get(loose,'S') if s=='=' else s for s in sounds]
                i+=taken
                break
        else: i+=1
    return out or ['AH']

def ending(sounds,tail):
    """How the endings s and ed sound after other sounds, as in cats, dogs, buses, walked, moved and waited."""
    last=sounds[-1]
    if tail=='Z' and last in ('S','Z','SH','ZH','CH','JH') or tail=='D' and last in ('T','D'): return ['IH',tail]
    if last in ('P','T','K','F','TH','S','SH','CH'): return [{'Z':'S','D':'T'}.get(tail,tail)] if tail in ('Z','D') else tail.split()
    return tail.split()

def english(word):
    """Readings from the dictionary, then from known parts, then from the spelling. The flag says whether it was found."""
    known=dictionary()
    decode=lambda codes:[[SOUND[c] for c in code] for code in codes]
    if word in known: return decode(known[word]),True
    for tail,sounds in (("'s",'Z'),("s'",'Z'),('s','Z'),('es','Z'),('ed','D'),('d','D'),('ing','IH NG'),('er','ER'),('ly','L IY'),("n't",'AH N T'),("'ll",'AH L'),("'ve",'V'),("'re",'ER'),("'d",'D')):
        stem=word[:-len(tail)]
        if word.endswith(tail) and len(stem)>2:
            for base in (stem,stem+'e') if tail in ('ed','ing','er') else (stem,):
                if base in known: return [[*reading,*ending(reading,sounds)] for reading in decode(known[base][:1])],True
    for cut in range(len(word)-3,2,-1):
        if word[:cut] in known and word[cut:] in known: return [decode(known[word[:cut]])[0]+decode(known[word[cut:]])[0]],True
    return [spelled(word)],False

TOKEN=re.compile(r"[\u0900-\u0963\u0970-\u097f]+|[0-9\u0966-\u096f][0-9\u0966-\u096f,]*(?:\.[0-9\u0966-\u096f]+)?(?:st\b|nd\b|rd\b|th\b)?|[a-z]+(?:'[a-z]+)*'?|[%&+=@°$₹€£]",re.I)

def spoken(text):
    """Every word of a text in order, as (what is written, a list of possible readings). Text without any sound gives nothing."""
    text=text.replace('’',"'").replace('‘',"'")
    hindi=bool(re.search('[\u0904-\u0939]',text))
    # Accents only matter for the Latin part. Devanagari signs must stay.
    text=''.join(c if '\u0900'<=c<='\u097f' or c in SIGNS else ''.join(p for p in unicodedata.normalize('NFKD',c) if not unicodedata.combining(p)) for c in text)
    text=re.sub(r'([$₹€£])\s*([0-9][0-9,.]*[0-9]|[0-9])(\s+(?:hundred|thousand|million|billion|lakh|crore))?',r'\2\3 \1',text)
    text=re.sub('([a-z])([A-Z][a-z])',r'\1 \2',text)
    pieces=TOKEN.findall(text)
    latin=[p.lower() for p in pieces if p[0].isascii() and p[0].isalpha()]
    roman=sum(p in COMMON for p in latin)>=max(1,len(latin)*.2)
    shout=len(latin)>1 and text.upper()==text
    letters=lambda piece:[s for c in piece.lower() for s in LETTERS[c].split()]
    result=[]
    for piece in pieces:
        if '\u0900'<=piece[0]<='\u0963' or piece[0]>='\u0970' and piece[0]<='\u097f': result.append((piece,[devanagari(piece)]))
        elif piece in SIGNS: result+=[(word,readings(word,roman)) for word in [SIGNS[piece][hindi]]]
        elif piece[0].isdigit(): result+=[(word,readings(word,roman)) for word in number(piece.lower(),hindi)]
        elif re.fullmatch('[A-Z]{2,}s',piece): result.append((piece,[[*letters(piece[:-1]),'Z']]))
        elif len(piece)==1 and piece.lower() not in 'aio' or piece.isupper() and not shout and (1<len(piece)<4 or not re.search('[AEIOUY]',piece)):
            result.append((piece,[letters(piece)]))
        # Among capitals only, a short word that no dictionary knows may be an abbreviation too.
        else: result.append((piece,[*readings(piece.lower(),roman),*([letters(piece)] if shout and piece.isalpha() and len(piece)<5 and not english(piece.lower())[1] else [])]))
    return [(word,[reading for reading in choices if reading]) for word,choices in result if any(choices)]

def readings(word,roman=False):
    """Every way a word may be said. Text that mixes in typed Hindi offers both languages for each Latin word."""
    if not word.isascii(): return [devanagari(word)]
    word=word.strip("'")
    choices,found=english(word)
    if roman or not found: choices=[*choices,typed(re.sub('[^a-z]','',word))]
    return [list(reading) for reading in dict.fromkeys(map(tuple,choices))]
