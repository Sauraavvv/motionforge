import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import unittest
from unittest import mock
from PIL import Image,ImageChops
from pydantic import ValidationError
from test_edit import edits
from test_jobs import Workspace
from test_layers import at,scene
from motionforge import browser,cache,core,edit,engines,looks,quality,system,templates
from motionforge.core import CANVAS,Look,read,save
from motionforge.render import frame,poses

KINDS={'text','lines','color','number','numbers','flag','choice','choices'}

def shot(name='bold_words',frames=24,**extra):
    return scene({'id':'show','kind':'look','look':name,**extra},{'id':'headline','kind':'title','text':'नमस्ते','color':'#FFFFFF'},frames=frames)

def chrome():
    try: return bool(browser.binary())
    except RuntimeError: return False

class Glass:
    """Stands in for Chrome. It draws one color per moment and counts what was asked of it."""
    opened,shots,live=[],0,0
    def __init__(self): Glass.live+=1
    def open(self,name,setup,size): Glass.opened.append((name,setup['duration'],setup['props'],size))
    def shoot(self,seconds,size):
        Glass.shots+=1
        return Image.new('RGBA',size,(round(seconds*40)%256,90,120,255))
    def close(self): Glass.live-=1

class BookTests(unittest.TestCase):
    def test_every_look_explains_itself(self):
        self.assertGreaterEqual(len(looks.names()),33)
        for name in looks.names():
            with self.subTest(name):
                book=looks.look(name)
                self.assertIn(book['space'],('2D','3D'))
                self.assertEqual(book['source']['license'],'MIT')
                self.assertTrue(book['title'] and book['about'] and book['source']['author'])
                self.assertLessEqual({rule['type'] for rule in book['props'].values()},KINDS)
                self.assertTrue(all(rule['about'] for rule in book['props'].values()))
                looks.check(name,looks.defaults(name))  # Its own defaults keep its own rules.
                self.assertTrue(0<looks.duration(name,{})<=15)
                with Image.open(looks.FOLDER/name/'still.jpg') as image: self.assertEqual(image.size,(480,270))

    def test_a_retired_look_is_not_offered_but_still_opens(self):
        """Seventeen looks were adapted from others and gave way to our own. Older projects must not break."""
        old=[name for name in looks.every() if name not in looks.names()]
        self.assertEqual(len(old),17)
        self.assertTrue(all(looks.look(name)['source']['repository'] for name in old))
        self.assertFalse(any(looks.look(name)['source']['repository'] for name in looks.names()))
        self.assertTrue(looks.catalog('line_steps')['retired'])
        self.assertNotIn('line_steps',[item['look'] for item in looks.catalog()])
        self.assertEqual(read(save(shot('line_steps'))).layers[0].look,'line_steps')
        with self.assertRaisesRegex(ValueError,'No template or look line_steps'): templates.create('line_steps','x')

    def test_looks_read_no_clock_no_chance_and_no_network(self):
        for path in [*looks.ROOT.rglob('*.html'),*looks.ROOT.rglob('*.js'),*looks.ROOT.rglob('*.css')]:
            if 'vendor' in path.parts: continue
            code=re.sub(r'/\*.*?\*/','',path.read_text(encoding='utf-8'),flags=re.S)
            for word in ('Math.random','Date.now','new Date','performance.now','gsap','https://','XMLHttpRequest'):
                self.assertNotIn(word,code.replace('http://www.w3.org',''),f'{path.name} in {path.parent.name}')

    def test_everything_borrowed_is_named_with_its_license(self):
        notice=(looks.ROOT/'NOTICE.md').read_text(encoding='utf-8')
        for name in looks.every():
            source=looks.look(name)['source']
            if source['repository']:
                self.assertIn(source['repository'],notice)
                self.assertIn(f'`{name}`',notice)
        for path in (looks.ROOT/'fonts').glob('*.*'):
            if path.suffix!='.txt': self.assertIn(path.name,notice)

    def test_a_wrong_prop_is_explained(self):
        for name,props,words in (('bold_words',{'word':['A']},'has no word. It takes words'),('bold_words',{'beat':9},'from 0.3 to 2'),('bold_words',{'words':[]},'list of 1 to 14'),
                                 ('marker_board',{'doodles':['bulb','cat']},'has no cat'),('marker_board',{'board':'black'},'is one of white'),('neon_drive',{'glow':'pink'},'is a color'),
                                 ('app_cards',{'dark':1},'true or false'),('iso_steps',{'title':'x'*50},'up to 34'),('line_graph',{'values':[0,0]},'list|above 0'),
                                 ('paper_map',{'title':['Why ships']},'highlight has to be'),('toy_globe',{'cities':['Atlantis']},'has no Atlantis'),('bar_race',{'first':[0,0,0]},'above 0'),('cubism',{},'No look cubism. There are')):
            with self.subTest(name=name,props=props),self.assertRaisesRegex(ValueError,words): shot(name,props=props)

    def test_a_look_can_follow_its_content(self):
        self.assertEqual(looks.duration('bold_words',{'words':['A']*10,'beat':.5}),5)
        self.assertEqual(looks.duration('marker_board',{'seconds':12}),12)

class LayerTests(Workspace):
    def setUp(self):
        super().setUp()
        Glass.opened,Glass.shots,Glass.live=[],0,0
        for patcher in (mock.patch.object(browser,'Page',Glass),mock.patch.object(browser,'version',lambda:'150')):
            patcher.start()
            self.addCleanup(patcher.stop)

    def second(self,frame_index,**layer): return Look(id='a',kind='look',**layer).second(frame_index,24)

    def test_time_runs_holds_and_follows_keys(self):
        self.assertEqual([self.second(i,look='bold_words') for i in (0,12,84,300)],[0,.5,3.5,3.5])
        self.assertEqual(self.second(300,look='neon_drive'),12.5)  # Endless looks go on.
        keyed=core.Look.model_validate_json('{"id":"a","kind":"look","look":"bold_words","tracks":{"time":[{"frame":0,"value":0,"ease":"linear"},{"frame":48,"value":3.5}]}}')
        self.assertEqual(keyed.second(24,24),1.75)

    def test_a_look_fills_either_shape_under_its_title(self):
        for shape,canvas in CANVAS.items():
            base=edit.migrate(save(shot()),f'show_{shape}')
            doc=read(edits(base,{'op':'set_output','shape':shape})['revision']) if shape=='portrait' else read(base)
            self.assertEqual(doc.shots[0].layers[0].tracks,{})
            with engines.Session() as passes: picture=frame(doc,12,passes)
            self.assertEqual(picture.size,canvas)
            self.assertEqual(picture.getpixel((3,canvas[1]-3)),(20,90,120))
            self.assertEqual(picture.getpixel((canvas[0]//2,canvas[1]//2))==(20,90,120),False)

    def test_opacity_shows_what_is_below(self):
        doc=scene({'id':'under','kind':'disc','color':'#FF0000','tracks':{'x':at(640),'y':at(360),'scale':at(3)}},
                  {'id':'show','kind':'look','look':'line_steps','tracks':{'opacity':at(.5)}})
        with engines.Session() as passes: self.assertEqual(frame(doc,0,passes).getpixel((640,360)),(127,45,60))

    def test_without_an_engine_the_reason_is_named(self):
        with self.assertRaisesRegex(RuntimeError,'look, so it needs a Chrome session'): frame(shot(),0)

    def test_a_new_title_draws_no_look_again(self):
        base=edit.migrate(save(shot()),'show')
        with engines.Session() as passes:
            cache.cached(read(base),5,passes)
            titled=edits(base,{'op':'set','node':'headline','property':'text','value':'Hello'})['revision']
            self.assertFalse(cache.cached(read(titled),5,passes)[1])
            self.assertEqual((Glass.shots,passes.rendered),(1,1))
            self.assertTrue(cache.cached(read(titled),5,passes)[1])
            other=edits(titled,{'op':'set','node':'show','property':'props','value':{'palette':'acid'}})['revision']
            cache.cached(read(other),5,passes)
            self.assertEqual(Glass.shots,2)

    def test_a_job_is_not_reused_after_its_look_was_edited(self):
        def keys(name): return engines.backend(shot(name))
        with mock.patch.object(browser,'version',return_value='150'):
            before=keys('line_steps'),keys('dot_tree')
            real=looks.stamp
            with mock.patch.object(looks,'stamp',lambda name:'edited' if name=='line_steps' else real(name)):
                self.assertNotEqual(keys('line_steps'),before[0])
                self.assertEqual(keys('dot_tree'),before[1])
        self.assertEqual(engines.backend(scene({'id':'headline','kind':'title','text':'Hi','color':'#FFFFFF'},frames=24)),[None,None])

    def test_a_held_look_is_drawn_once(self):
        doc=shot('line_steps',frames=200)
        with engines.Session() as passes:
            for i in (150,170,199): cache.cached(doc,i,passes)
        self.assertEqual(Glass.shots,1)

    def test_two_looks_in_a_crossfade_stay_open(self):
        base=edit.migrate(save(shot(frames=24)),'pair','a')
        base=edits(base,{'op':'add_shot','shot':'b','scene':save(shot('neon_drive',frames=24))},{'op':'set_crossfade','shot':'b','frames':8})['revision']
        with engines.Session() as passes:
            for i in range(read(base).frames): cache.cached(read(base),i,passes)
            self.assertEqual((len(Glass.opened),Glass.live),(2,2))
        self.assertEqual(Glass.live,0)

    def test_typed_edits_reach_props_and_look(self):
        base=edit.migrate(save(shot()),'show')
        change=lambda rev,prop,value: edits(rev,{'op':'set','node':'show','property':prop,'value':value})['revision']
        one=change(base,'props',{'beat':.5,'palette':'ink'})
        self.assertEqual(edit.changes(read(base),read(one)),['main/show.props.beat','main/show.props.palette'])
        two=change(one,'props',{'beat':None})
        self.assertEqual(read(two).shots[0].layers[0].props,{'palette':'ink'})
        three=change(two,'look','neon_drive')
        self.assertEqual((read(three).shots[0].layers[0].look,read(three).shots[0].layers[0].props),('neon_drive',{}))
        slow=change(three,'time',[{'frame':0,'value':0},{'frame':24,'value':3}])
        self.assertEqual(read(change(slow,'time',None)).shots[0].layers[0].tracks,{})
        with self.assertRaisesRegex(ValueError,'has no mood'): change(three,'props',{'mood':'calm'})
        with self.assertRaisesRegex(ValueError,'is a title and has no props'): edits(three,{'op':'set','node':'headline','property':'props','value':{}})

    def test_a_revision_with_a_look_reads_back_the_same(self):
        rev=save(shot('line_graph',props={'values':[1,2.5,9],'labels':['a','b','c']}) if 'labels' in looks.look('line_graph')['props'] else shot('puffy_words',props={'lines':['A','ब']}))
        self.assertEqual(core.revision(read(rev)),rev)

    def test_check_names_a_look_that_is_cut_or_stands_still(self):
        kinds=lambda doc:[item['kind'] for item in quality.inspect(save(doc))['findings'] if item['kind'].startswith('look')]
        self.assertEqual(kinds(shot('line_steps',frames=40)),['look_cut'])
        self.assertEqual(kinds(shot('line_steps',frames=200)),['look_holds'])
        self.assertEqual(kinds(shot('line_steps',frames=110)),[])
        self.assertEqual(kinds(shot('neon_drive',frames=300)),[])
        self.assertEqual(kinds(shot('line_steps',frames=40,tracks={'time':[{'frame':0,'value':1},{'frame':40,'value':2}]})),[])

    def test_a_look_can_start_a_project(self):
        doc=read(templates.create('marker_board','board','portrait'))
        self.assertEqual((doc.size.shape,doc.frames,doc.shots[0].layers[0].look),('portrait',164,'marker_board'))
        with self.assertRaisesRegex(ValueError,'No template or look cubism'): templates.create('cubism','x')

    def test_the_pose_names_the_whole_scene(self):
        pose=poses(shot(props={'beat':.4}),shot(props={'beat':.4}),6)[0]
        self.assertEqual((pose['time'],pose['props']['beat'],pose['props']['palette']),(.25,.4,'sunset'))

@unittest.skipUnless(chrome(),'needs Chrome')
class ChromeTests(Workspace):
    def draw(self,page,name,size,moments,props={}):
        page.open(f'looks/{name}/scene.html',{'props':looks.fill(name,props),'duration':looks.duration(name,props)},size)
        return [page.shoot(t,size).tobytes() for t in moments]

    def page(self):
        page=browser.Page()
        self.addCleanup(lambda:page.process.poll() is None and page.close())
        return page

    def test_a_page_has_no_network_and_reports_its_mistakes(self):
        page,room=self.page(),core.folder('pages')
        for name,body,words in (('far','fetch("https://example.com/x").catch(()=>0);window.draw=()=>0','may not load https://example.com'),
                                ('gone','window.draw=()=>0;document.write("<img src=nothing.png>")','nothing.png is missing'),('bad','window.draw=()=>{throw Error("oh no")}','oh no')):
            path=room/f'{name}.html'
            path.write_text(f'<!doctype html><script src="/base.js"></script><script>{body}</script>')
            with self.subTest(name),self.assertRaisesRegex(RuntimeError,words):
                page.open(f'{name}.html',{'props':{}},(640,360),{f'{name}.html':path})
                page.shoot(0,(640,360))

    def test_nothing_stays_behind_when_the_program_ends_with_an_open_page(self):
        code='from motionforge import browser;page=browser.Page();print(page.room.name,page.process.pid)'
        room,number=subprocess.run([sys.executable,'-c',code],cwd=core.ROOT,capture_output=True,text=True,timeout=60,check=True).stdout.split()
        self.assertFalse(Path(room).exists())
        if system.WINDOWS: self.assertNotIn(number,system.run(['tasklist','/FI',f'PID eq {number}']).stdout)
        else:
            with self.assertRaises(ProcessLookupError): os.kill(int(number),0)

    def test_a_real_look_comes_back_transparent_free_and_cached(self):
        doc=shot('line_steps')
        with engines.Session() as passes:
            first=cache.cached(doc,20,passes)
            self.assertEqual((first[1],passes.rendered),(False,1))
            self.assertEqual(cache.cached(doc,20,passes),(first[0],True))

@unittest.skipUnless(os.getenv('MF_FULL_TEST') and chrome(),'set MF_FULL_TEST to draw every look')
class EveryLookTests(ChromeTests):
    test_a_page_has_no_network_and_reports_its_mistakes=test_a_real_look_comes_back_transparent_free_and_cached=None

    def every(self,size):
        """Frames may be drawn in any order, so a moment has to look the same whatever was drawn before it."""
        page=self.page()
        for name in looks.names():
            with self.subTest(name):
                a,b,c,d,e=[Image.frombytes('RGBA',size,data) for data in self.draw(page,name,size,[looks.duration(name,{})*k for k in (.3,.65,.9,.3,.65)])]
                self.assertGreater(self.gap(a,c),40,'nothing moves')
                self.assertLessEqual(max(self.gap(a,d),self.gap(b,e)),2,'depends on the frame before')
                self.assertEqual(a.getchannel('A').getextrema(),(255,255))

    def gap(self,a,b):
        """How far two pictures are apart in any color, leaving out the 10 pixels that differ most. The graphics card may
        round the edge of a brush stroke differently now and then, which nobody can see."""
        red,green,blue=ImageChops.difference(a.convert('RGB'),b.convert('RGB')).split()
        count,over=ImageChops.lighter(ImageChops.lighter(red,green),blue).histogram(),0
        for shade in range(255,0,-1):
            over+=count[shade]
            if over>10: return shade
        return 0

    def test_two_browsers_agree(self):
        one,two=self.page(),self.page()
        for name in looks.names():
            with self.subTest(name):
                self.assertLessEqual(self.gap(*(Image.frombytes('RGBA',(640,360),self.draw(page,name,(640,360),[looks.duration(name,{})*.6])[0]) for page in (one,two))),2)

    def test_landscape(self): self.every((640,360))
    def test_portrait(self): self.every((360,640))

    def test_hindi_reaches_every_text(self):
        """A missing letter is drawn as an empty box, the same one for every letter."""
        page=self.page()
        for name in looks.names():
            texts={key:rule for key,rule in looks.look(name)['props'].items() if rule['type'] in ('text','lines') and not rule.get('pattern')}
            if not texts: continue
            with self.subTest(name):
                def fill(word): return {key:word if rule['type']=='text' else [word]*rule['max'] for key,rule in texts.items()}
                pictures=[self.draw(page,name,(640,360),[looks.duration(name,fill(word))*.95],fill(word))[0] for word in ('कमल','गजब')]
                self.assertNotEqual(*pictures)

if __name__=='__main__':
    unittest.main()
