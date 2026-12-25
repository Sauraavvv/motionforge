from array import array
from math import pi,sin
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
import wave
from PIL import ImageChops
from test_edit import edits
from test_jobs import Workspace
from test_layers import at,scene
from motionforge import assets,audio,cache,edit,export,quality
from motionforge.core import folder,read,save
from motionforge.render import frame,still

def plain(name,color,frames=24,**extra):
    """A full picture of one color with a disc that moves, so a frozen shot would be noticed."""
    fill={'id':'fill','kind':'disc','color':color,'tracks':{'x':at(640),'y':at(360),'scale':at(3)}}
    dot={'id':name,'kind':'disc','color':'#FFFFFF','tracks':{'x':[{'frame':0,'value':100,'ease':'linear'},{'frame':frames,'value':1200}],'y':at(60),'scale':at(.2)}}
    return scene(fill,dot,frames=frames,**extra)

class Film(Workspace):
    def film(self,*shots,name='film'):
        """A project from (id, scene) pairs that all cut."""
        rev=edit.migrate(save(shots[0][1]),name,shots[0][0])
        if len(shots)>1: rev=edits(rev,*({'op':'add_shot','shot':sid,'scene':save(doc)} for sid,doc in shots[1:]))['revision']
        return rev

class CrossfadeTests(Film):
    def three(self): return self.film(('a',plain('a','#FF0000')),('b',plain('b','#0000FF')),('c',plain('c','#00FF00')))

    def layout(self,rev): return [(shot.id,shot.start,shot.end) for shot in read(rev).shots]

    def test_shots_overlap_and_later_ones_move_up(self):
        cut=self.three()
        done=edits(cut,{'op':'set_crossfade','shot':'b','frames':8})
        self.assertEqual((self.layout(done['revision']),done['shots']),([('a',0,24),('b',16,40),('c',40,64)],['b']))
        self.assertEqual(edit.changes(read(cut),read(done['revision'])),['b.start','b.end','b.crossfade','c.start','c.end'])
        again=edits(done['revision'],{'op':'set_crossfade','shot':'b','frames':0})['revision']
        self.assertEqual(read(again).shots,read(cut).shots)
        # A cut leaves no trace in the file, so revisions saved before crossfades existed keep their IDs.
        self.assertNotIn('crossfade',(folder('scenes')/f'{again}.json').read_text(encoding='utf-8'))
        longer=edits(again,{'op':'set_crossfade','shot':'b','frames':8},{'op':'resize_shot','shot':'a','frames':30})['revision']
        self.assertEqual(self.layout(longer),[('a',0,30),('b',22,46),('c',46,70)])

    def test_pictures_blend_while_both_shots_play(self):
        cut=read(self.three())
        doc=read(edits(self.film(('a',plain('a','#FF0000')),('b',plain('b','#0000FF')),name='pair'),{'op':'set_crossfade','shot':'b','frames':7})['revision'])
        first,second=doc.shots
        reds=[frame(doc,i).getpixel((640,360)) for i in range(doc.frames)]
        self.assertEqual((reds[16],reds[24]),((255,0,0),(0,0,255)))
        for i,share in enumerate((1/8,2/8,3/8,4/8,5/8,6/8,7/8)):
            for got,want in zip(reds[17+i],(255*(1-share),0,255*share)): self.assertAlmostEqual(got,want,delta=1)
        for index,shot,local in ((16,first,16),(24,second,7)):
            self.assertEqual(frame(doc,index).tobytes(),still(doc,shot,local).tobytes())
        # Halfway, each shot shows its own current frame.
        want=ImageChops.blend(still(cut,cut.shots[0],20),still(cut,cut.shots[1],3),.5)
        self.assertEqual(frame(doc,20).tobytes(),want.tobytes())
        for index in (-1,doc.frames):
            with self.assertRaisesRegex(ValueError,'Frame must be'): frame(doc,index)

    def test_impossible_crossfades_are_explained(self):
        cut=self.three()
        fade=lambda shot,frames:{'op':'set_crossfade','shot':shot,'frames':frames}
        with self.assertRaisesRegex(ValueError,'a is the first shot'): edits(cut,fade('a',5))
        with self.assertRaisesRegex(ValueError,'a lasts 24 frames, but its crossfades take 30'): edits(cut,fade('b',30))
        with self.assertRaisesRegex(ValueError,'b lasts 24 frames, but its crossfades take 24'): edits(cut,fade('b',12),fade('c',12))
        both=edits(cut,fade('b',12),fade('c',11))['revision']
        self.assertEqual(max(len(read(both).parts(i)) for i in range(read(both).frames)),2)
        with self.assertRaisesRegex(ValueError,'b lasts 20 frames'): edits(both,{'op':'resize_shot','shot':'b','frames':20},{'op':'set','node':'b','property':'x','value':9})
        self.assertEqual(edit.projects()[0]['revision'],both)
        # Whatever becomes the first shot starts with a cut.
        rest=edits(both,{'op':'remove_shot','shot':'a'})['revision']
        self.assertEqual((self.layout(rest),read(rest).shots[0].crossfade),([('b',0,24),('c',13,37)],0))

    def test_a_new_length_draws_nothing_again(self):
        rev=edits(self.three(),{'op':'set_crossfade','shot':'b','frames':8})['revision']
        for i in range(read(rev).frames): cache.cached(read(rev),i)
        other=read(edits(rev,{'op':'set_crossfade','shot':'b','frames':5},{'op':'set_crossfade','shot':'c','frames':9})['revision'])
        for i in range(other.frames):
            data,reused=cache.cached(other,i)
            self.assertTrue(reused,i)
        self.assertEqual(cache.cached(other,20)[0],frame(other,20).tobytes())

@unittest.skipUnless(shutil.which('ffmpeg'),'needs FFmpeg')
class CrossfadeSoundTests(Film):
    def tone(self,pitch,seconds=1.0):
        data=array('h',(round(12000*sin(2*pi*pitch*(i//2)/48000)) for i in range(2*round(seconds*48000))))
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/f'tone{pitch}.wav'
            with wave.open(str(path),'wb') as sound:
                sound.setparams((2,2,48000,0,'NONE',''))
                sound.writeframes(data.tobytes())
            return assets.bring(path)['asset']

    def pair(self,first,second,frames=12):
        """Two one-second shots with one sound each, blended over half a second."""
        rev=self.film(('a',plain('a','#FF0000',audio=[{'id':'one',**first}])),('b',plain('b','#0000FF',audio=[{'id':'two',**second}])))
        return edits(rev,{'op':'set_crossfade','shot':'b','frames':frames})['revision'] if frames else rev

    def samples(self,rev,start=0,end=None):
        doc,path=read(rev),folder('mix')/'mix.wav'
        self.assertTrue(audio.mix(doc,start,doc.frames if end is None else end,path))
        with wave.open(str(path)) as sound: return array('h',sound.readframes(sound.getnframes()))[::2]

    def levels(self,data,pitch=None):
        """Loudness of every frame, as a share of a full tone. pitch listens for one tone only."""
        result=[]
        for i in range(0,len(data)-1999,2000):
            part=data[i:i+2000]
            if pitch: value=(sum(v*sin(2*pi*pitch*(i+j)/48000) for j,v in enumerate(part))**2+sum(v*sin(2*pi*pitch*(i+j)/48000+pi/2) for j,v in enumerate(part))**2)**.5*2/len(part)
            else: value=(2*sum(v*v for v in part)/len(part))**.5
            result.append(value/12000)
        return result

    def test_sounds_trade_places_without_a_dip(self):
        rev=self.pair({'asset':self.tone(240,2)},{'asset':self.tone(480,2)})
        data=self.samples(rev)
        self.assertEqual(len(data),36*2000)
        for value in self.levels(data)[1:-1]: self.assertAlmostEqual(value,1,delta=.06)
        low,high=self.levels(data,240),self.levels(data,480)
        self.assertEqual(([round(v) for v in low[:12]+high[24:35]],max(low[24:35])<.01,max(high[1:12])<.01),([1]*23,True,True))
        self.assertAlmostEqual(low[18],high[17],delta=.02)
        # A partial render hears exactly the same blend.
        for a,b in zip(self.samples(rev,15,30),data[15*2000:30*2000]): self.assertAlmostEqual(a,b,delta=2)

    def test_speech_inside_a_crossfade_keeps_its_level(self):
        word=self.tone(480,.5)
        rev=self.pair({'asset':self.tone(240,.75)},{'asset':word,'at':2})
        low,high=(self.levels(self.samples(rev),pitch) for pitch in (240,480))
        for value in low[1:17]+high[15:25]: self.assertAlmostEqual(value,1,delta=.03)
        own=self.pair_with_own_fade(word)
        self.assertAlmostEqual(self.levels(self.samples(own),480)[14],1,delta=.03)

    def pair_with_own_fade(self,word):
        return edits(edit.projects()[0]['revision'],{'op':'set_audio','shot':'b','cue':{'id':'two','asset':word,'at':0,'fade_in':1}})['revision']

    def test_sound_runs_on_across_shots(self):
        music=self.tone(240,3)
        cut=self.pair({'asset':music},{'asset':self.tone(480,.5),'at':6},frames=0)
        self.assertEqual([round(v) for v in self.levels(self.samples(cut),240)],[1]*24+[0]*24)
        on=edits(cut,{'op':'set_audio','shot':'a','cue':{'id':'one','asset':music,'runs_on':True}})['revision']
        self.assertEqual(edit.changes(read(cut),read(on)),['a/one'])
        for rev in (on,edits(on,{'op':'set_crossfade','shot':'b','frames':10})['revision']):
            for value in self.levels(self.samples(rev),240)[1:-1]: self.assertAlmostEqual(value,1,delta=.02)
            self.assertEqual(len(self.samples(rev)),read(rev).frames*2000)
        # A range that starts after the first shot still hears it.
        self.assertAlmostEqual(self.levels(self.samples(on,30,40),240)[4],1,delta=.02)

    def test_checks_explain_a_sound_that_is_cut(self):
        music=self.tone(240,3)
        cue=lambda **extra:{'op':'set_audio','shot':'a','cue':{'id':'one','asset':music,**extra}}
        def found(rev): return [(f['frame'],f['text']) for f in quality.inspect(rev)['findings'] if f['kind']=='sound_cut']
        cut=self.pair({'asset':music},{'asset':self.tone(480,.5),'at':6},frames=0)
        (where,text),=found(cut)
        self.assertEqual((where,'end of the shot, 2.00 s' in text,'Set runs_on' in text),(23,True,True))
        blended=edits(cut,{'op':'set_crossfade','shot':'b','frames':10})['revision']
        self.assertIn('fades out with the crossfade',found(blended)[0][1])
        on=edits(blended,cue(runs_on=True))['revision']
        (where,text),=found(on)
        self.assertEqual((where,'end of the project' in text,'runs_on' in text),(37,True,False))
        self.assertEqual(found(edits(on,cue(runs_on=True,fade_out=12))['revision']),[])

    def test_movie_has_the_shorter_length(self):
        movie=export.movie(read(self.pair({'asset':self.tone(240,2)},{'asset':self.tone(480,2)})))
        done=subprocess.run(['ffprobe','-v','error','-count_frames','-show_entries','stream=codec_name,nb_read_frames,duration','-of','csv=p=0',movie],capture_output=True,text=True,check=True)
        rows={line.split(',')[0]:line.split(',')[1:] for line in done.stdout.split()}
        self.assertEqual(rows['h264'][1],'36')
        self.assertAlmostEqual(float(rows['aac'][0]),1.5,delta=.03)
