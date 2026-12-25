import json
from pathlib import Path
import os
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
from pydantic import TypeAdapter,ValidationError
from motionforge import core,edit,looks
from motionforge.core import Scene,example,read,save
from motionforge.edit import Conflict,Operations,migrate,patch,projects
from motionforge.render import frame

def short_scene(frames=12,**changes):
    """Dawn cut down to a constant pose, so each test renders only a few frames."""
    scene=example().model_dump()
    for layer in scene['layers']:
        layer['tracks']={name:keys[:1] for name,keys in layer['tracks'].items()}
    return Scene.model_validate({**scene,'frames':frames,**changes})

def edits(base,*operations,branch=None):
    return patch(base,TypeAdapter(Operations).validate_python(list(operations)),branch)

def recolor(value,**extra):
    return {'op':'set','node':'ember','property':'color','value':value,**extra}

class EditTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        store=mock.patch.object(core,'STORE',Path(tmp.name))
        store.start()
        self.addCleanup(store.stop)
        self.scene=save(short_scene())
        self.base=migrate(self.scene,'dawn')

    def snapshots(self):
        return sorted(path.name for path in core.folder('scenes').iterdir())

    def ember(self,rev,shot=0):
        return next(node for node in read(rev).shots[shot].layers if node.id=='ember')

    def test_migration_keeps_the_original(self):
        project=read(self.base)
        self.assertEqual((project.parent,project.frames,str(project.rate)),(self.scene,12,'24/1'))
        self.assertEqual(read(self.scene),short_scene())
        self.assertEqual(frame(project,7).tobytes(),frame(read(self.scene),7).tobytes())
        self.assertEqual(migrate(self.scene,'dawn'),self.base)
        with self.assertRaisesRegex(ValueError,'already exists'): migrate(save(short_scene(frames=6)),'dawn')
        with self.assertRaisesRegex(ValueError,'already a version 2'): migrate(self.base,'again')

    def test_migration_is_not_promoted_when_a_frame_differs(self):
        def drift(doc,index,passes):
            return frame(doc,index,passes).rotate(180 if isinstance(doc,core.Project) else 0)
        with mock.patch.object(edit,'frame',drift), self.assertRaisesRegex(ValueError,'changed during migration'):
            migrate(self.scene,'drifted')
        self.assertEqual([p['project'] for p in projects()],['dawn'])

    def test_set_property(self):
        keys=[{'frame':0,'value':0,'ease':'linear'},{'frame':12,'value':90}]
        result=edits(self.base,recolor('#0088AA'),{'op':'set','node':'ember','property':'yaw','value':keys},
                     {'op':'set','node':'ember','property':'x','value':400})
        self.assertEqual((result['project'],result['shots']),('dawn',['main']))
        ember=self.ember(result['revision'])
        self.assertEqual((ember.color,ember.at('yaw',6,0),ember.at('x',9,0)),('#0088AA',45,400))
        self.assertEqual(self.ember(self.base).color,'#F04A28')
        self.assertEqual(read(result['revision']).parent,self.base)
        self.assertEqual(projects()[0]['revision'],result['revision'])

    def test_stale_edit_conflicts_then_reapplies(self):
        first=edits(self.base,recolor('#0088AA'))['revision']
        before=self.snapshots()
        turn={'op':'set','node':'ember','property':'yaw','value':30}
        with self.assertRaises(Conflict) as caught: edits(self.base,turn)
        self.assertEqual((caught.exception.latest,caught.exception.changed),(first,['main/ember.color']))
        self.assertIn(first,str(caught.exception))
        self.assertEqual(self.snapshots(),before)
        merged=self.ember(edits(first,turn)['revision'])
        self.assertEqual((merged.color,merged.at('yaw',0,0)),('#0088AA',30))

    def test_retry_of_a_committed_edit_is_not_a_conflict(self):
        self.assertEqual(edits(self.base,recolor('#0088AA')),edits(self.base,recolor('#0088AA')))

    def test_branch_keeps_both_versions(self):
        first=edits(self.base,recolor('#0088AA'))['revision']
        other=edits(self.base,recolor('#7A3FB8'),branch='dawn_violet')
        self.assertEqual({p['project']:p['revision'] for p in projects()},{'dawn':first,'dawn_violet':other['revision']})
        self.assertEqual(read(other['revision']).parent,self.base)
        with self.assertRaisesRegex(ValueError,'already exists'): edits(self.base,recolor('#111111'),branch='dawn')

    def test_patch_is_all_or_nothing(self):
        before=self.snapshots()
        for bad in [{'op':'set','node':'nobody','property':'x','value':1},{'op':'set','node':'morning','property':'x','value':1},
                    recolor('teal'),recolor(7),{'op':'set','node':'ember','property':'x','value':'left'},
                    {'op':'set','node':'ember','property':'scale','value':9},{'op':'remove_shot','shot':'main'},
                    {'op':'add_node','shot':'main','node':short_scene().layers[0].model_dump()}]:
            with self.subTest(bad), self.assertRaises(ValueError): edits(self.base,recolor('#0088AA'),bad)
        self.assertEqual((self.snapshots(),projects()[0]['revision']),(before,self.base))
        for bad in [[],[{'op':'explode'}],[{'op':'set','node':'ember','property':'mood','value':1}]]:
            with self.assertRaises(ValidationError): TypeAdapter(Operations).validate_python(bad)
        with self.assertRaisesRegex(ValueError,'Migrate it'): edits(self.scene,recolor('#0088AA'))

    def test_a_project_has_room_for_every_look(self):
        """One movie for each style comes from one project, with a few shots of other kinds."""
        self.assertLess(len(looks.names())+8,next(m.max_length for m in core.Project.model_fields['shots'].metadata if hasattr(m,'max_length')))

    def test_shot_list(self):
        night=save(short_scene(frames=8,layers=[{'id':'ember','kind':'disc','color':'#FFFFFF','tracks':{}}]))
        two=edits(self.base,{'op':'add_shot','shot':'night','scene':night},
                  {'op':'add_shot','shot':'title','scene':night,'before':'main'})['revision']
        def layout(rev): return [(shot.id,shot.start,shot.end) for shot in read(rev).shots]
        self.assertEqual(layout(two),[('title',0,8),('main',8,20),('night',20,28)])
        self.assertEqual(frame(read(two),13).tobytes(),frame(read(self.scene),5).tobytes())
        self.assertEqual(frame(read(two),27).tobytes(),frame(read(night),7).tobytes())
        with self.assertRaises(ValueError): frame(read(two),28)
        with self.assertRaisesRegex(ValueError,'title, main, night'): edits(two,recolor('#0088AA'))
        named=edits(two,recolor('#0088AA',shot='main'))['revision']
        self.assertEqual((self.ember(named,1).color,self.ember(named,2).color),('#0088AA','#FFFFFF'))
        cut=edits(named,{'op':'resize_shot','shot':'title','frames':3},{'op':'remove_shot','shot':'main'})
        self.assertEqual((layout(cut['revision']),cut['shots']),([('title',0,3),('night',3,11)],['title','main']))
        fast=save(short_scene(fps=30))
        with self.assertRaisesRegex(ValueError,'30 fps'): edits(self.base,{'op':'add_shot','shot':'fast','scene':fast})

    def test_shortening_a_shot_needs_its_late_keys_moved(self):
        late=edits(self.base,{'op':'set','node':'ember','property':'x','value':[{'frame':0,'value':1},{'frame':12,'value':2}]})
        cut={'op':'resize_shot','shot':'main','frames':6}
        with self.assertRaisesRegex(ValueError,'ember.x has a key at 12'): edits(late['revision'],cut)
        self.assertEqual(read(edits(late['revision'],cut,{'op':'set','node':'ember','property':'x','value':5})['revision']).frames,6)

    def test_nodes_and_change_names(self):
        moon={'id':'moon','kind':'disc','color':'#FFFFFF','tracks':{}}
        rev=edits(self.base,{'op':'add_node','shot':'main','node':moon,'below':'alps'},
                  {'op':'remove_node','node':'geese'},{'op':'resize_shot','shot':'main','frames':10})['revision']
        self.assertEqual([node.id for node in read(rev).shots[0].layers],['morning','sun','moon','alps','ember','pines'])
        self.assertEqual(edit.changes(read(self.base),read(rev)),['main.end','main/geese','main/moon'])
        front=edits(rev,{'op':'remove_node','node':'moon'},{'op':'add_node','shot':'main','node':moon})['revision']
        self.assertEqual(edit.changes(read(rev),read(front)),['main.order'])

    def test_racing_processes_have_one_winner(self):
        env={**os.environ,'MOTIONFORGE_WORKSPACE':str(core.STORE)}
        racers=[subprocess.Popen([sys.executable,'-B','-m','motionforge','patch',self.base,json.dumps([recolor(color)])],
                                 cwd=core.ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
                for color in ('#111111','#222222','#333333','#444444')]
        results=[(*racer.communicate(),racer.returncode) for racer in racers]
        won=[json.loads(out)['revision'] for out,_,code in results if code==0]
        self.assertEqual((len(won),projects()[0]['revision']),(1,won[0]))
        for _,err,code in results:
            if code: self.assertIn(won[0],err)
