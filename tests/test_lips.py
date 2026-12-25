"""Lips that follow words: how a text sounds, when each sound is spoken, and what a mouth does then."""
from array import array
from math import pi,sin
import os
from pathlib import Path
from random import Random
import shutil
import subprocess
import sys
import tempfile
import unittest
import wave
from PIL import ImageChops
from figures import figure
from test_edit import edits
from test_layers import PAPER,poses,scene
from test_rigs import Figures
from motionforge import align,assets,audio,blender,edit,lips,motion,rigs
from motionforge.core import read,save
from motionforge.render import frame
from motionforge.words import spoken

LINE='Please bring my blue umbrella before the bus moves.'

def reads(text): return [' '.join(readings[0]) for _,readings in spoken(text)]
def written(text): return [word for word,_ in spoken(text)]
def every(text): return {' '.join(reading) for _,readings in spoken(text) for reading in readings}

class WordTests(unittest.TestCase):
    def test_english(self):
        self.assertEqual(reads('Bring my umbrella!'),['B R IH NG','M AY','AH M B R EH L AH'])
        self.assertEqual(every('read'),{'R EH D','R IY D'})
        self.assertEqual(reads("The bus's wheels"),['DH AH','B AH S IH Z','W IY L Z'])
        self.assertEqual(reads("a blogger's googled umbrellas")[1:],['B L AO G ER Z','G UW G AH L D','AH M B R EH L AH Z'])

    def test_a_silent_vowel_in_hindi_is_left_out(self):
        self.assertEqual(reads('नमस्ते मेरा नाम'),['N AH M AH S T EY','M EY R AA','N AA M'])
        self.assertEqual(reads('भारत समझ'),['B HH AA R AH T','S AH M AH JH HH'])

    def test_hindi_in_latin_letters_keeps_both_readings(self):
        found=every('kya haal hai, meri film dekho')
        self.assertLessEqual({'K Y AA','HH AA L','HH EH','F IH L M'},found)
        self.assertIn('M EH N',every('main theek hai'))
        self.assertNotIn('M EH N',every('The main door was open'))

    def test_numbers_signs_and_abbreviations_are_spoken(self):
        self.assertEqual(written('25% off, 3rd time'),['twenty','five','percent','off','third','time'])
        self.assertEqual(written('$1,200'),['one','thousand','two','hundred','dollars'])
        self.assertEqual(written('१२ बजे'),['बारह','बजे'])
        self.assertEqual(reads('The GPU'),['DH AH','JH IY P IY Y UW'])
        self.assertIn('JH IY P IY Y UW',every('BUY A GPU'))

    def test_unknown_words_are_read_from_their_spelling(self):
        self.assertIn('Z AO R B IH F IY',every('zorbify'))
        self.assertEqual(spoken(' ... !'),[])

    def test_everything_said_has_a_mouth_shape(self):
        for text in (LINE,'क्षमा ज़रूर ऋषि ज्ञान हाँ ऑफ़िस','yeh wala bilkul theek hai','Zxq vbn 007 & 3.14'):
            for word,readings in spoken(text):
                self.assertTrue(readings,word)
                for reading in readings: self.assertLessEqual(set(reading),set(lips.SHOWN),word)
        self.assertEqual(set(align.SOUNDS)-{'SIL'},set(lips.SHOWN))

class AlignTests(unittest.TestCase):
    def recite(self,text,seed=1):
        """What the aligner would measure from a voice that says every sound in the usual way, and the true times."""
        parts,rng=align.MEANS(),Random(seed)
        rows,truth=[parts[0]]*20,[]
        for _,readings in spoken(text):
            for sound in readings[-1]:
                begin,unit=len(rows),1+(align.SOUNDS.index(sound)-1)*align.PARTS
                for part in range(align.PARTS): rows+=[parts[unit+part]]*rng.randint(2,5)
                truth.append((sound,begin,len(rows)))
            rows+=[parts[0]]*rng.choice((0,0,12))
        return rows+[parts[0]]*20,truth

    def test_every_sound_is_found_where_it_was_said(self):
        for text in (LINE,'नमस्ते! मेरा नाम पिप है।'):
            rows,truth=self.recite(text)
            path,states,_=align.place(rows,[readings for _,readings in spoken(text)])
            found={}
            for step,state in enumerate(path):
                spot=states[state][2]
                if spot: found.setdefault(spot,[align.SOUNDS[1+(states[state][0]-1)//align.PARTS],step,step])[2]=step+1
            self.assertEqual([sound for sound,*_ in found.values()],[sound for sound,*_ in truth])
            off=[abs(a-b) for (_,*mine),(_,*real) in zip(found.values(),truth) for a,b in zip(mine,real)]
            self.assertLessEqual(max(off),2,text)

    def test_too_little_sound_has_no_place_for_the_words(self):
        rows,_=self.recite('Hi')
        self.assertIsNone(align.place(rows[:22],[readings for _,readings in spoken(LINE)]))

    def test_other_scripts_are_refused(self):
        for text in ('こんにちは','مرحبا','123456 привет','...'):
            with self.assertRaisesRegex(ValueError,'English, Hindi'): align.align('missing.wav',text)

    def test_times_travel_inside_the_file_and_leave_the_sound_alone(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'a.wav'
            with wave.open(str(path),'wb') as out:
                out.setparams((1,2,48000,0,'NONE',''))
                out.writeframes(array('h',[round(9000*sin(i/20)) for i in range(4801)]).tobytes())
            plain=path.read_bytes()
            self.assertIsNone(align.times(str(path)))
            once=align.engrave(plain,{'text':'हाय','words':[]})
            twice=align.engrave(once,{'text':'hi','words':[['hi',0,90]]})
            other=Path(tmp)/'b.wav'
            other.write_bytes(twice)
            self.assertEqual(align.times(str(other)),{'text':'hi','words':[['hi',0,90]]})
            self.assertEqual(int.from_bytes(twice[4:8],'little'),len(twice)-8)
            sounds=[]
            for file in (path,other):
                with wave.open(str(file)) as sound: sounds.append((sound.getparams(),sound.readframes(9999)))
            self.assertEqual(*sounds)

class LipTests(unittest.TestCase):
    def test_lips_meet_on_every_p_b_and_m(self):
        """At any speed and wherever the frames fall, one frame shows closed lips, and F and V show the lip under the teeth."""
        text=['HH','AA','M','AA','P','IY','B','OW','F','AA','V','EH','AA','M','P','UW']
        for fps in (24,30):
            for length in (45,70,120,200):
                for shift in range(0,40,7):
                    sounds=[(sound,300+shift+i*length,300+shift+(i+1)*length) for i,sound in enumerate(text)]
                    shapes=lips.track(sounds)
                    states=[(f*1000/fps,lips.mouth(lips.weigh(shapes,f*1000/fps,(f+1)*1000/fps),.8)) for f in range(round((400+shift+len(text)*length)/1000*fps))]
                    for sound,begin,end in sounds:
                        near=[state for start,state in states if start<end and start+1000/fps>begin]
                        if sound in 'PBM': self.assertTrue(any(state[0]<.05 for state in near),(fps,length,shift,sound,begin))
                        if sound in 'FV': self.assertTrue(any(len(state)==5 and state[3]>.9 for state in near),(fps,length,shift,sound,begin))

    def test_vowels_look_different_and_silence_rests(self):
        def at(sound):
            shapes=lips.track([(sound,1000,1200)])
            return lips.mouth(lips.weigh(shapes,1080,1120),.9)
        wide,high,round_=at('IY'),at('AA'),at('UW')
        self.assertGreater(high[0],wide[0]+.3)
        self.assertGreater(wide[1],high[1]+.2)
        self.assertGreater(round_[2],.6)
        shapes=lips.track([('AA',1000,1200),('AA',2000,2200)])
        for ms in (0,1600,3000): self.assertEqual(lips.mouth(lips.weigh(shapes,ms,ms+42),0),(0.0,.5))
        self.assertEqual(lips.track([]),[])

    def test_the_mouth_does_not_jump(self):
        shapes=lips.track([(sound,500+i*80,580+i*80) for i,sound in enumerate(['HH','EH','L','OW','DH','EH','R'])])
        states=[lips.mouth(lips.weigh(shapes,ms,ms+1000/24),.8) for ms in range(400,1100,42)]
        self.assertTrue(all(abs(a[0]-b[0])<.5 for a,b in zip(states,states[1:])))

    def test_sets_of_face_shapes_are_recognized(self):
        oculus=[f'viseme_{name}' for name in ('sil','PP','FF','TH','DD','kk','CH','SS','nn','RR','aa','E','I','O','U')]
        chat=[f'Head.vrc.v_{name}' for name in ('sil','pp','ff','th','dd','kk','ch','ss','nn','rr','aa','e','ih','oh','ou')]
        roid=[f'Face_Blendshape.Fcl_MTH_{name}' for name in 'AIUEO']
        arkit=['jawOpen','mouthPucker','mouthFunnel','mouthStretchLeft','mouthStretchRight','eyeBlinkLeft']
        for names,label in ((oculus,'visemes'),(chat,'visemes'),(roid,'vowels'),(list('あいうえお'),'vowels'),(arkit,'arkit'),([*arkit,*oculus],'visemes')):
            self.assertEqual(lips.kit(names)[0],label)
        for names in (['jawOpen','blink'],['A','B'],[]): self.assertIsNone(lips.kit(names))

    def test_a_face_gets_values_for_its_own_shapes(self):
        oculus=lips.kit([f'viseme_{name}' for name in ('PP','FF','aa','E','I','O','U')])
        self.assertEqual(lips.pose_face(oculus,{'PP':(1.0,1.0)},.9),{'viseme_PP':1})
        arkit=lips.kit(['jawOpen','mouthPucker','mouthFunnel'])
        self.assertGreater(lips.pose_face(arkit,{'aa':(1.0,1.0)},.9)['jawOpen'],.5)
        self.assertNotIn('jawOpen',lips.pose_face(arkit,{'PP':(1.0,1.0)},.9))
        self.assertGreater(lips.pose_face(arkit,{'U':(1.0,1.0)},.9)['mouthPucker'],.5)
        vowels=lips.kit(['Fcl_MTH_A','Fcl_MTH_I','Fcl_MTH_U','Fcl_MTH_E','Fcl_MTH_O'])
        self.assertEqual(lips.pose_face(vowels,{'PP':(1.0,1.0)},.9),{})
        for kit in (oculus,arkit,vowels):
            for kind in lips.SHAPES:
                self.assertTrue(all(0<v<=1 for v in lips.pose_face(kit,{kind:(1.0,1.0)},1).values()))

class Voiced(Figures):
    """A sound whose words are known, without a voice. The library trusts the times in the file."""
    def line(self,sounds,seconds=2,text='hi'):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'line.wav'
            with wave.open(str(path),'wb') as out:
                out.setparams((1,2,48000,0,'NONE',''))
                out.writeframes(array('h',[round(12000*sin(2*pi*220*i/48000)) for i in range(round(seconds*48000))]).tobytes())
            data,detail=path.read_bytes(),assets.convert_sound(path,Path(tmp)/'same.wav')
        times={'text':text,'fit':2.0,'words':[[text,sounds[0][1],sounds[-1][2]]],'sounds':sounds}
        return assets.keep(align.engrave(data,times),'wav','line','test','original',{**detail,'words':text,'fit':2.0})['asset']

    def guest(self,asset,line):
        """An imported character that says the line."""
        return scene(PAPER,{'id':'hero','kind':'model','asset':asset,'color':'#FFFFFF','speech':'line'},audio=[{'id':'line','asset':line,'at':0}])

    def talk(self,line,at=0,**cue):
        return scene(PAPER,{'id':'pip','kind':'puppet','color':'#F0643C','speech':'line'},audio=[{'id':'line','asset':line,'at':at,**cue}])

@unittest.skipUnless(shutil.which('ffmpeg'),'needs FFmpeg')
class SpeechTests(Voiced):
    HAM=[['HH',500,560],['AA',560,900],['M',900,1000],['UW',1000,1400]]

    def test_the_drawn_mouth_follows_the_words(self):
        doc=self.talk(self.line(self.HAM),at=6)
        mouths=[poses(doc,f)[1]['mouth'] for f in range(48)]
        self.assertEqual(mouths[2],(0.0,.5))
        self.assertGreater(mouths[6+17][0],.8)
        self.assertLess(mouths[6+22][0],.05)
        self.assertGreater(mouths[6+29][2],.6)
        shown=[frame(doc,f).crop((560,150,720,460)).tobytes() for f in (6+17,6+22,6+29)]
        self.assertEqual(len(set(shown)),3)

    def test_a_cue_that_starts_inside_the_sound_keeps_the_words_in_step(self):
        line=self.line(self.HAM)
        whole,late=self.talk(line),self.talk(line,skip=24000)
        for f in range(4,20): self.assertEqual(poses(late,f)[1]['mouth'],poses(whole,f+12)[1]['mouth'])

    def test_an_imported_face_gets_its_own_shapes(self):
        line=self.line(self.HAM)
        faces={'visemes':[f'viseme_{name}' for name in ('PP','aa','E','O','U')]+['jawOpen'],'arkit':['jawOpen','mouthPucker','mouthFunnel']}
        for label,names in faces.items():
            asset=self.bring(figure(shapes=names))
            self.assertEqual(assets.find(asset)['lips'],label)
            self.assertEqual(assets.skeleton(asset)['lips'],'every word')
            doc=self.guest(asset,line)
            at=lambda f:poses(doc,f)[1]['shapes']
            self.assertGreater(at(17)['viseme_aa' if label=='visemes' else 'jawOpen'],.5)
            self.assertEqual(at(2),{})
        plain=self.bring(figure(shapes=('jawOpen',)))
        self.assertNotIn('lips',assets.find(plain))
        doc=self.guest(plain,line)
        self.assertNotIn('shapes',poses(doc,17)[1])
        self.assertGreater(poses(doc,17)[1]['mouth'][0],.5)

    def test_the_words_can_be_read_back(self):
        known=assets.match(self.line(self.HAM))
        self.assertEqual((known['times'],known['match']),([['hi',500,1400]],'good'))

    def test_only_a_sound_has_words(self):
        with self.assertRaisesRegex(ValueError,'Only a sound'): assets.match(self.bring(figure()),'hi')
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'figure.glb'
            path.write_bytes(figure())
            with self.assertRaisesRegex(ValueError,'Only a sound'): assets.bring(path,words='hi')

@unittest.skipUnless(sys.platform=='darwin' and shutil.which('say') and shutil.which('ffmpeg'),'needs a macOS voice')
class VoiceTests(Voiced):
    def test_a_recording_gets_its_words(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'line.aiff'
            subprocess.run(['say','-v','Samantha','-o',str(path),LINE],check=True)
            plain,known=assets.bring(path,'line'),assets.bring(path,'line',words=LINE)
        with self.assertRaisesRegex(ValueError,'Pass its text'): assets.match(plain['asset'])
        good=assets.match(plain['asset'],LINE)
        self.assertEqual((good['asset'],good['match'],known['match'],good['samples']),(known['asset'],'good','good',plain['samples']))
        self.assertNotIn('match',plain)
        self.assertEqual([word for word,*_ in good['times']],LINE.strip('.').split())
        self.assertTrue(all(a[1]<a[2]<=b[1] for a,b in zip(good['times'],good['times'][1:])))
        self.assertTrue(assets.match(plain['asset'],'The weather in Delhi stays sunny for a whole week.')['match'].startswith('poor'))
        self.assertEqual(audio.analyze(plain['asset']),audio.analyze(good['asset']))
        # The same project before and after its words are known.
        base=edit.migrate(save(self.talk(plain['asset'])),'talk')
        self.assertEqual(len(poses(read(base),12)[1]['mouth']),2)
        after=read(edits(base,{'op':'set_audio','shot':'main','cue':{'id':'line','asset':good['asset'],'at':0}})['revision'])
        self.assertEqual(max(len(poses(after,f)[1]['mouth']) for f in range(48)),5)

    def test_a_spoken_line_knows_its_words(self):
        item=assets.speak(LINE)
        self.assertLessEqual(item['fit'],assets.MATCH)
        self.assertEqual(len(assets.match(item['asset'])['times']),9)

@unittest.skipUnless(os.getenv('MF_FULL_TEST') and (shutil.which('blender') or os.getenv('MOTIONFORGE_BLENDER')),'set MF_FULL_TEST to use the real Blender')
class RealLipTests(Voiced):
    def test_pip_forms_words_inside_its_screen(self):
        near={'distance':[{'frame':0,'value':1.8}],'y':[{'frame':0,'value':960}],'elevation':[{'frame':0,'value':4}]}
        doc=scene(PAPER,{'id':'pip','kind':'model','asset':'pip','style':'toon','color':'#F0643C','tracks':near})
        pose=poses(doc,0)[1]
        shapes={name:lips.mouth({name:(1.0,1.0)},1) for name in ('PP','FF','aa','I','U')}
        with blender.Session(draft=True) as passes:
            rest=passes(pose,(640,360))
            shown={name:passes({**pose,'mouth':mouth},(640,360)) for name,mouth in shapes.items()}
            again=passes({**pose,'mouth':(0.0,.5),'light':pose['light']+.0001},(640,360))
        self.assertLess(max(high for _,high in ImageChops.difference(rest.convert('RGB'),again.convert('RGB')).getextrema()),12)
        changed={name:ImageChops.difference(rest.convert('RGB'),image.convert('RGB')).convert('L').point(lambda v:255*(v>40)).getbbox() for name,image in shown.items()}
        self.assertGreater(changed['aa'][3]-changed['aa'][1],(changed['I'][3]-changed['I'][1])*1.5)
        self.assertGreater(changed['I'][2]-changed['I'][0],changed['U'][2]-changed['U'][0])
        # The widest open mouth still has the dark screen under it.
        left,_,right,bottom=changed['aa']
        self.assertLess(max(shown['aa'].getpixel(((left+right)//2,bottom+2))[:3]),90)

    def test_an_imported_face_moves_once_and_comes_back(self):
        moves={'viseme_aa':(0,-.12,0),'viseme_PP':(0,0,0),'viseme_E':(0,0,0),'viseme_O':(0,0,0),'viseme_U':(.12,0,0),'jawOpen':(0,-.4,0)}
        doc=self.scene(self.bring(figure(shapes=moves)),24,actions=[{'clip':'nod','start':2,'end':20}])
        pose=poses(doc,0)[1]
        with blender.Session(draft=True) as passes:
            look=lambda **extra:passes({**pose,**extra},(640,360)).getchannel('A')
            rest,open_,side=look(),look(mouth=(1.0,.5,0,0,0),shapes={'viseme_aa':1}),look(mouth=(.3,0,1,0,0),shapes={'viseme_U':1})
            jaw,back=look(mouth=(1.0,.5)),look(mouth=(0.0,.5),shapes={})
            alone=look(mouth=(0.0,.5),shapes={'viseme_aa':1})
        change=lambda a,b:sum(ImageChops.difference(a,b).histogram()[40:])
        self.assertLess(change(rest,back),5)
        for image in (open_,side,jaw): self.assertGreater(change(rest,image),20)
        self.assertLess(change(open_,alone),5)  # The jaw does not open a second time.
        self.assertGreater(change(open_,jaw),20)

if __name__=='__main__': unittest.main()
