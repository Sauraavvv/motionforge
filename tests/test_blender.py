import os
from pathlib import Path
import shutil
import sys
import unittest
from unittest import mock
from PIL import ImageChops,ImageStat
from test_edit import edits
from test_jobs import Workspace
from test_layers import poses
from motionforge import blender,core,edit,jobs,system
from motionforge.core import Scene,read,save
from motionforge.render import frame,sheet

# Speaks the same protocol as stage.py and logs each launch and pass, so reuse is counted without Blender.
FAKE='''#!{python}
import json,os,sys
from PIL import Image
if '--version' in sys.argv: print('Blender 5.3.1'); sys.exit()
log=open({log!r},'a',buffering=1)
log.write('launch\\n')
print('noise from an add-on')
print('MOTIONFORGE '+json.dumps({{'ready':'5.3.1'}}),flush=True)
for line in sys.stdin:
    request=json.loads(line); pose=request['pose']
    if pose['distance']>30: print('about to crash',flush=True); os._exit(3)
    if pose['distance']>20: print('MOTIONFORGE '+json.dumps({{'error':'ValueError: too far'}}),flush=True); continue
    image=Image.new('RGBA',request['size']); w,h=image.size
    image.paste((*pose['color'],255),(w//4,h//4,w//2,h//2)); image.save(request['path'])
    log.write('pass\\n')
    print('Saved: somewhere'); print('MOTIONFORGE '+json.dumps({{'path':request['path']}}),flush=True)
'''

def product(frames=6,**extra):
    return Scene.model_validate({'version':1,'fps':24,'frames':frames,'layers':[
        {'id':'paper','kind':'backdrop','color':'#1F5561','tracks':{}},
        {'id':'headline','kind':'title','text':'PRIME','color':'#FFFFFF'},
        {'id':'barrel','kind':'model','asset':'lens','color':'#F0643C',
         'tracks':{'orbit':[{'frame':0,'value':0,'ease':'linear'},{'frame':frames,'value':90}]},**extra}]})

class PassTests(Workspace):
    def setUp(self):
        super().setUp()
        self.log=core.folder('fake')/'log.txt'
        fake=core.folder('fake')/'blender'
        fake.write_text(FAKE.format(python=sys.executable,log=str(self.log)),encoding='utf-8')
        fake.chmod(0o755)
        if system.WINDOWS:  # Windows does not read the first line of a script.
            start=fake.with_suffix('.cmd')
            start.write_text(f'@"{sys.executable}" "{fake}" %*\n')
            fake=start
        for patcher in (mock.patch.dict(os.environ,{'MOTIONFORGE_BLENDER':str(fake)}),mock.patch.object(jobs,'wake')):
            patcher.start()
            self.addCleanup(patcher.stop)
        blender.backend.cache_clear()
        self.addCleanup(blender.backend.cache_clear)

    def count(self,word):
        return self.log.read_text().split().count(word) if self.log.exists() else 0

    def finish(self,rev):
        job=jobs.submit(rev)['job']
        jobs.work()
        report=jobs.status(job)
        self.assertEqual((report['status'],report['error']),('succeeded',None))
        return report

    @unittest.skipUnless(shutil.which('ffmpeg'),'needs FFmpeg')
    def test_changing_the_title_reuses_every_3d_frame(self):
        base=edit.migrate(save(product()),'shot')
        base=edits(base,{'op':'set_output','resolution':1080})['revision']
        first=self.finish(base)
        self.assertEqual((first['passes_rendered'],self.count('launch'),self.count('pass')),(6,1,6))
        titled=edits(base,{'op':'set','node':'headline','property':'text','value':'नया नाम'})['revision']
        second=self.finish(titled)
        self.assertEqual((second['reused'],second['passes_rendered'],self.count('launch')),(0,0,1))
        self.assertNotEqual(Path(first['output']).read_bytes(),Path(second['output']).read_bytes())
        recolored=edits(titled,{'op':'set','node':'barrel','property':'color','value':'#0088AA'})['revision']
        self.assertEqual(self.finish(recolored)['passes_rendered'],6)

    @unittest.skipUnless(shutil.which('ffmpeg'),'needs FFmpeg')
    def test_a_crossfade_between_3d_shots_shares_one_blender(self):
        base=edit.migrate(save(product()),'pair','a')
        base=edits(base,{'op':'add_shot','shot':'b','scene':save(product(color='#0088AA'))},{'op':'set_crossfade','shot':'b','frames':3})['revision']
        first=self.finish(base)
        self.assertEqual((first['total'],first['passes_rendered'],self.count('launch')),(9,12,1))
        longer=self.finish(edits(base,{'op':'set_crossfade','shot':'b','frames':5})['revision'])
        self.assertEqual((longer['total'],longer['reused'],longer['passes_rendered']),(7,7,0))

    def test_layers_stack_around_the_pass(self):
        with blender.Session() as passes: picture=frame(product(),0,passes)
        self.assertEqual(picture.getpixel((400,200)),(240,100,60))
        with self.assertRaisesRegex(RuntimeError,'Blender session'): frame(product(),0)

    def test_a_damaged_pass_is_rendered_again(self):
        with blender.Session() as passes:
            before=frame(product(),0,passes)
            path,=core.folder('passes').iterdir()
            path.write_bytes(path.read_bytes()[:80])
            self.assertEqual(frame(product(),0,passes).tobytes(),before.tobytes())
            self.assertEqual(passes.rendered,2)

    def test_draft_and_full_passes_stay_apart(self):
        pose=poses(product(),0)[2]
        keys={blender.Session(draft).key(pose,size) for draft in (False,True) for size in ((1280,720),(640,360))}
        self.assertEqual(len(keys),4)

    def test_errors_and_crashes_are_explained(self):
        far=lambda d:product(tracks={'distance':[{'frame':0,'value':d}]})
        with blender.Session() as passes:
            with self.assertRaisesRegex(RuntimeError,'too far'): frame(far(25),0,passes)
            frame(product(),0,passes)
            with self.assertRaisesRegex(RuntimeError,'stopped unexpectedly.*about to crash'): frame(far(35),0,passes)
            frame(product(),1,passes)
        self.assertEqual(self.count('launch'),2)

    def test_migration_does_not_open_blender(self):
        rev=edit.migrate(save(product()),'quiet')
        self.assertEqual((read(rev).shots[0].layers,self.count('launch')),(product().layers,0))

    def test_missing_blender_is_reported_before_a_job_starts(self):
        blender.backend.cache_clear()
        with mock.patch.object(blender,'binary',side_effect=RuntimeError('3D layers need Blender')), self.assertRaisesRegex(RuntimeError,'need Blender'):
            jobs.submit(save(product()))
        self.assertIsNone(jobs.waiting())

@unittest.skipUnless(os.getenv('MF_FULL_TEST') and (shutil.which('blender') or os.getenv('MOTIONFORGE_BLENDER')),'set MF_FULL_TEST to use the real Blender')
class RealBlenderTests(Workspace):
    def test_every_subject_and_style(self):
        walk=[{'clip':'walk','start':0,'end':20,'distance':.48}]
        looks=[product(),product(style='toon'),product(style='real'),
               product(24,asset='pip',style='toon',facing=80,actions=walk),product(24,asset='pip',style='studio',facing=80,actions=walk)]
        with blender.Session(draft=True) as passes:
            for doc in looks:
                pose=poses(doc,3)[2]
                image=passes(pose,(640,360))
                alpha=image.getchannel('A')
                with self.subTest(pose['asset']+' '+pose['style']):
                    self.assertEqual(alpha.getextrema(),(0,255))
                    self.assertLess(alpha.getpixel((2,2)),40)
                    self.assertGreater(len(image.convert('RGB').resize((64,36)).getcolors(9999)),20)
            again=passes(poses(looks[0],3)[2],(640,360))
            self.assertEqual((passes.rendered,again.size),(5,(640,360)))

    def test_portrait_shows_the_same_subject_in_the_middle(self):
        base=edit.migrate(save(product(tracks={'x':[{'frame':0,'value':700}],'y':[{'frame':0,'value':330}]})),'turn')
        tall=edits(base,{'op':'set_output','shape':'portrait'})['revision']
        with blender.Session(draft=True) as passes:
            wide,high=(sheet(poses(doc,3)[2],doc.size.pixels(360),passes) for doc in (read(base),read(tall)))
        self.assertEqual((wide.size,high.size),((640,360),(360,640)))
        # Both canvases share a square of 720 x 720 units around the middle.
        gap=ImageChops.difference(wide.crop((140,0,500,360)).getchannel('A'),high.crop((0,140,360,500)).getchannel('A'))
        self.assertLess(ImageStat.Stat(gap).mean[0],3)
