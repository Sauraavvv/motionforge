from array import array
import hashlib
from math import pi,sin
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
import wave
from PIL import Image
from test_edit import edits
from test_jobs import Workspace
from motionforge import assets,audio,edit,export,quality,render
from motionforge.core import Project,Scene,example,folder,read,revision,save
from motionforge.render import backdrop,frame

def at(value): return [{'frame':0,'value':value}]

def scene(*layers,frames=48,**extra):
    return Scene.model_validate({'version':1,'fps':24,'frames':frames,'layers':list(layers),**extra})

PAPER={'id':'paper','kind':'backdrop','color':'#336677','tracks':{}}

def poses(doc,index):
    (shot,local,_),=doc.parts(index)
    return render.poses(doc,shot,local)

def title(text='Hello',**extra):
    return {'id':'title','kind':'title','text':text,'color':'#FFFFFF',**extra}

class LayerTests(Workspace):
    def file(self,name,data):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        path=Path(tmp.name)/name
        path.write_bytes(data if isinstance(data,bytes) else data.encode())
        return path

    def test_revisions_and_pixels_from_before_titles_still_match(self):
        self.assertEqual(self.rev,'f8e8bb3e5a87ed40b2e129e6')
        self.assertEqual(edit.migrate(self.rev,'dawn'),'3415298419c7ebed6349f43f')
        self.assertEqual(frame(example(),46).size,(1280,720))

    def test_title_scripts_and_missing_glyphs(self):
        pictures={hashlib.sha256(frame(scene(PAPER,title(text)),0).tobytes()).digest() for text in ('Café','नमस्ते','₹4,999')}
        self.assertEqual(len(pictures),3)
        for text in ('漢字','line\nbreak',''):
            with self.assertRaises(ValueError): scene(title(text))

    def test_title_goes_behind_and_fades(self):
        disc={'id':'disc','kind':'disc','color':'#FF0000','tracks':{'x':at(640),'y':at(360)}}
        behind,front=(frame(scene(PAPER,*order),0) for order in ((title('IIIIII'),disc),(disc,title('IIIIII'))))
        self.assertEqual(behind.crop((600,340,680,380)).getcolors(),[(3200,(255,0,0))])
        self.assertGreater(len(front.crop((600,340,680,380)).getcolors(9999)),1)
        clear=frame(scene(PAPER,title(tracks={'opacity':at(0)})),0)
        self.assertEqual(clear.tobytes(),frame(scene(PAPER),0).tobytes())

    def test_output_size_keeps_the_layout(self):
        base=edit.migrate(save(scene(PAPER,title('Same place',tracks={'x':at(400)}))),'sizes')
        big=edits(base,{'op':'set_output','resolution':1080})['revision']
        self.assertEqual(edit.changes(read(base),read(big)),['size'])
        small,large=frame(read(base),0),frame(read(big),0)
        self.assertEqual(large.size,(1920,1080))
        boxes=[image.convert('L').point(lambda v:255*(v>200)).getbbox() for image in (small,large)]
        for a,b in zip(*boxes): self.assertAlmostEqual(a*1.5,b,delta=3)

    def test_svg_import_accepts_drawings_only(self):
        good='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><defs><linearGradient id="g"/></defs><rect width="200" height="100" fill="#00FF00"/></svg>'
        item=assets.bring(self.file('logo.svg',good),allowed='own work')
        self.assertEqual((item['kind'],item['width'],item['height'],item['allowed']),('svg',200,100,'own work'))
        self.assertEqual(assets.bring(self.file('copy.svg',good))['asset'],item['asset'])
        picture=frame(scene(PAPER,{'id':'logo','kind':'graphic','asset':item['asset']}),0)
        self.assertEqual((picture.getpixel((640,360)),picture.getpixel((545,315))),((0,255,0),(0,255,0)))
        self.assertNotEqual(picture.getpixel((530,360)),(0,255,0))
        for bad in ('<!DOCTYPE svg [<!ENTITY a "b">]>'+good,good.replace('<rect','<script>1</script><rect'),good.replace('<rect','<rect onload="x()"'),
                    good.replace('<rect','<image href="file:///etc/passwd"/><rect'),good.replace('#00FF00','url(http://a.b/c)'),
                    good.replace('<rect','<style>@import "x.css"</style><rect'),'<html/>','not xml'):
            with self.subTest(bad[:60]), self.assertRaises(ValueError): assets.bring(self.file('bad.svg',bad))
        for name in ('notes.txt','broken.png','broken.glb'):
            with self.assertRaises(ValueError): assets.bring(self.file(name,b'nothing useful here at all'))

    def test_missing_assets_stop_a_save(self):
        with self.assertRaisesRegex(ValueError,'No asset'): save(scene({'id':'logo','kind':'graphic','asset':'0'*24}))
        item=assets.bring(self.file('dot.svg','<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"/>'))
        with self.assertRaisesRegex(ValueError,'needs glb'): save(scene({'id':'m','kind':'model','asset':item['asset'],'color':'#FFFFFF'}))
        base=edit.migrate(self.rev,'dawn')
        with self.assertRaisesRegex(ValueError,'No asset'):
            edits(base,{'op':'add_node','shot':'main','node':{'id':'logo','kind':'graphic','asset':'0'*24}})
        self.assertEqual(edit.projects()[0]['revision'],base)

    def test_undo_redo_and_history(self):
        base=edit.migrate(self.rev,'dawn')
        paint=lambda color:{'op':'set','node':'ember','property':'color','value':color}
        one=edits(base,paint('#111111'))['revision']
        back=edit.restore(one,base)
        self.assertEqual(back['changed'],['main/ember.color'])
        self.assertEqual(read(back['revision']).shots,read(base).shots)
        self.assertEqual(edit.restore(one,base),back)  # A retry after a lost reply is safe.
        with self.assertRaises(edit.Conflict): edit.restore(base,one)
        again=edit.restore(back['revision'],one)['revision']
        self.assertEqual(read(again).shots,read(one).shots)
        self.assertEqual([item['changed'] for item in edit.history(again)],[['main/ember.color']]*3+[['created']])
        with self.assertRaisesRegex(ValueError,'same project'): edit.restore(again,self.rev)

    def test_checks_and_notes(self):
        base=edit.migrate(save(scene(PAPER,title('Far too wide for this canvas',size=200))),'wide')
        found=quality.inspect(base)['findings']
        self.assertEqual([(f['kind'],f['frame'],f['time']) for f in found],[('title_unsafe',0,'00:00:00')])
        pip={'id':'pip','kind':'puppet','color':'#F0643C','actions':[{'clip':'walk','start':0,'end':40,'distance':.96}]}
        self.assertEqual(quality.inspect(save(scene(pip)))['findings'],[])
        slide={**pip,'tracks':{'x':[{'frame':0,'value':0},{'frame':48,'value':300}]}}
        self.assertEqual([f['kind'] for f in quality.inspect(save(scene(slide)))['findings']],['foot_slides'])
        note=quality.add_note(base,5,'Smaller title','Artist')[0]
        self.assertEqual((note['frame'],note['resolved'],note['revision']),(5,False,base))
        self.assertTrue(quality.resolve_note(note['id'])[0]['resolved'])
        self.assertEqual(quality.notes('wide',open_only=True),[])
        for bad in ((base,99,'x','a'),(base,0,' ','a'),(self.rev,0,'x','a')):
            with self.assertRaises(ValueError): quality.add_note(*bad)

@unittest.skipUnless(shutil.which('ffmpeg'),'needs FFmpeg')
class BackdropTests(unittest.TestCase):
    def test_falloff_has_no_rings(self):
        # Averages of narrow columns remove the grain. Rounding steps would remain and score above 1.
        for color in ((31,85,97),(242,196,139),(30,30,34)):
            strip=backdrop(color,(2560,1440)).getchannel('G').convert('F').crop((200,560,1000,640)).resize((80,1),Image.Resampling.BOX)
            tone=[strip.getpixel((x,0)) for x in range(80)]
            self.assertLess(max(abs(tone[i-3]-2*tone[i]+tone[i+3]) for i in range(3,77)),.75)

class PortraitTests(Workspace):
    def upright(self,*layers,**extra):
        base=edit.migrate(save(scene(*layers,**extra)),'tall')
        return base,edits(base,{'op':'set_output','shape':'portrait'})['revision']

    def test_layers_keep_their_distance_from_the_middle(self):
        disc={'id':'sun','kind':'disc','color':'#FF0000','tracks':{'x':at(700),'y':at(300)}}
        corner={'id':'corner','kind':'disc','color':'#00FF00','tracks':{}}
        base,tall=self.upright(PAPER,title(tracks={'x':at(400)}),disc,corner)
        doc=read(tall)
        self.assertEqual((doc.size.width,doc.size.height,edit.changes(read(base),doc)[:2]),(720,1280,['size','shape']))
        wide,high=({pose['kind']+str(i):(pose['x'],pose['y']) for i,pose in enumerate(poses(d,0)) if pose['kind']!='backdrop'} for d in (read(base),doc))
        self.assertEqual({k:(x-280,y+280) for k,(x,y) in wide.items()},high)
        image=frame(doc,0)
        self.assertEqual((image.size,image.getpixel((420,580))),((720,1280),(255,0,0)))
        large=edits(tall,{'op':'set_output','resolution':1080})['revision']
        self.assertEqual((edit.changes(doc,read(large)),frame(read(large),0).size),(['size'],(1080,1920)))
        with self.assertRaisesRegex(ValueError,'resolution, a shape'): edits(large,{'op':'set_output'})
        back=edits(large,{'op':'set_output','resolution':720,'shape':'landscape'})['revision']
        self.assertEqual(frame(read(back),0).tobytes(),frame(read(base),0).tobytes())

    def test_scenery_reaches_every_edge(self):
        layers=[{'id':kind,'kind':kind,'color':'#336677','tracks':{}} for kind in ('ridge','forest','ground')]
        for layer in layers:
            image=frame(read(self.upright_once(layer)),0)
            blank=(255,245,215)
            for x in (0,359,719): self.assertNotEqual(image.getpixel((x,1279)),blank,layer['kind'])
        for kind in ('sky','backdrop'):
            image=frame(read(self.upright_once({'id':kind,'kind':kind,'color':'#336677','tracks':{}})),0)
            self.assertNotIn((255,245,215),{image.getpixel(p) for p in ((0,0),(719,0),(0,1279),(719,1279))})

    def upright_once(self,layer):
        base=edit.migrate(save(scene(layer)),'one_'+layer['kind'])
        return edits(base,{'op':'set_output','shape':'portrait'})['revision']

    def test_a_scene_joins_a_portrait_project_in_the_middle(self):
        _,tall=self.upright(PAPER)
        extra=save(scene(PAPER,title(tracks={'x':at(640),'y':at(100)})))
        shot=read(edits(tall,{'op':'add_shot','shot':'more','scene':extra})['revision']).shots[1]
        self.assertEqual([shot.layers[1].tracks[name][0].value for name in 'xy'],[360,380])

    def test_checks_use_the_portrait_safe_area(self):
        lost={'id':'sun','kind':'disc','color':'#FF0000','tracks':{'x':at(1200),'y':at(300)}}
        base,tall=self.upright(PAPER,title(tracks={'y':at(620)}),lost)
        self.assertEqual(quality.inspect(base)['findings'],[])
        found=quality.inspect(tall)['findings']
        self.assertEqual([item['kind'] for item in found],['title_unsafe','off_screen'])
        self.assertIn('y 192 to 832',found[0]['text'])

class SoundTests(Workspace):
    def tone(self,*bursts,seconds=2.0,rate=48000):
        """A 220 Hz tone that sounds only inside the given spans of seconds."""
        data=array('h',(round(16000*sin(2*pi*220*i/rate)) if any(a<=i/rate<b for a,b in bursts) else 0 for i in range(round(seconds*rate))))
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'tone.wav'
            with wave.open(str(path),'wb') as sound:
                sound.setparams((1,2,rate,0,'NONE',''))
                sound.writeframes(data.tobytes())
            return assets.bring(path)['asset']

    def speaker(self,asset,at_=6,frames=48,**cue):
        return scene({'id':'pip','kind':'puppet','color':'#F0643C','speech':'line'},frames=frames,audio=[{'id':'line','asset':asset,'at':at_,**cue}])

    def loud(self,path):
        with wave.open(str(path)) as sound:
            data=array('h',sound.readframes(sound.getnframes()))[::sound.getnchannels()]
        return [max(map(abs,data[i:i+2000]))>400 for i in range(0,len(data),2000)]

    def test_mouth_and_mix_agree_on_every_frame(self):
        doc=self.speaker(self.tone((.5,1.0),(1.25,1.5)))
        mouth=[poses(doc,i)[0]['mouth'][0]>0 for i in range(48)]
        self.assertEqual([i for i,open_ in enumerate(mouth) if open_],[*range(18,30),*range(36,42)])
        path=folder('mix')/'mix.wav'
        self.assertTrue(audio.mix(doc,0,48,path))
        self.assertEqual(self.loud(path),mouth)
        self.assertTrue(audio.mix(doc,20,40,path))
        self.assertEqual(self.loud(path),mouth[20:40])

    def test_sound_moves_with_its_shot_and_stops_at_the_cut(self):
        asset=self.tone((0,2))
        base=edit.migrate(save(self.speaker(asset,frames=24)),'talk')
        quiet=save(scene(PAPER,frames=10))
        moved=read(edits(base,{'op':'add_shot','shot':'intro','scene':quiet,'before':'main'})['revision'])
        path=folder('mix')/'mix.wav'
        audio.mix(moved,0,moved.frames,path)
        self.assertEqual(self.loud(path),[False]*16+[True]*18)
        self.assertFalse(audio.mix(moved,0,10,path))
        self.assertEqual([f['kind'] for f in quality.inspect(revision(moved))['findings']],['sound_cut'])
        edited=edits(revision(moved),{'op':'set_audio','shot':'main','cue':{'id':'line','asset':asset,'at':12,'gain':-20}})
        self.assertEqual(edit.changes(moved,read(edited['revision'])),['main/line'])
        with self.assertRaisesRegex(ValueError,'no such audio'): edits(edited['revision'],{'op':'remove_audio','shot':'main','cue':'line'})
        gone=edits(edited['revision'],{'op':'set','shot':'main','node':'pip','property':'speech','value':None},{'op':'remove_audio','shot':'main','cue':'line'})
        self.assertNotIn('audio',read(gone['revision']).model_dump()['shots'][1])

    def test_movie_carries_the_sound_at_its_exact_length(self):
        movie=export.movie(self.speaker(self.tone((0,1)),frames=20))
        done=subprocess.run(['ffprobe','-v','error','-show_entries','stream=codec_name,duration','-of','csv=p=0',movie],capture_output=True,text=True,check=True)
        streams=dict(line.split(',') for line in done.stdout.split())
        self.assertAlmostEqual(float(streams['aac']),float(streams['h264']),delta=.03)

    def test_import_converts_rate_and_uses_exact_samples(self):
        item=assets.find(self.tone((0,1),seconds=1,rate=44100))
        self.assertAlmostEqual(item['samples'],48000,delta=2)
        ntsc=Project.model_validate({'version':2,'id':'n','parent':None,'rate':{'num':30000,'den':1001},'size':{'width':1280,'height':720},
                                     'color_space':'srgb','shots':[{'id':'a','start':0,'end':30,'layers':[PAPER]}]})
        self.assertEqual(audio.sample(ntsc,30),48048)
