from array import array
from io import BytesIO
import json
from math import sin
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest import mock
import wave
from figures import CHAINS,MIXAMO,PLAIN,RIGIFY,UNREAL,figure,pack
from test_edit import edits
from test_jobs import Workspace
from test_layers import poses
from motionforge import assets,blender,core,edit,motion,rigs
from motionforge.core import Scene,read,save

ACTS=[{'clip':'walk','start':4,'end':64,'distance':1.6},{'clip':'turn','start':66,'end':80,'to':0},{'clip':'wave','start':84,'end':130},
      {'clip':'nod','start':100,'end':130},{'clip':'walk','start':84,'end':120,'distance':-.9}]

class Figures(Workspace):
    def bring(self,data,name='figure.glb'):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/name
            path.write_bytes(data)
            return assets.bring(path)['asset']

    def scene(self,asset,frames=144,**extra):
        return Scene.model_validate({'version':1,'fps':24,'frames':frames,'layers':[
            {'id':'paper','kind':'backdrop','color':'#336677','tracks':{}},{'id':'hero','kind':'model','asset':asset,'color':'#FFFFFF',**extra}]})

class RigTests(Figures):
    def test_common_bone_names_are_recognized(self):
        builds=set()
        for name,style in {'mixamo':MIXAMO,'unreal':UNREAL,'rigify':RIGIFY,'chains':CHAINS}.items():
            with self.subTest(name):
                rig=rigs.read(self.bring(figure(style)))
                self.assertEqual((rig['ready'],rig['why'],rig['missing']),(True,None,[]))
                for role,joint in (('thigh_l','thigh'),('forearm_l','forearm'),('foot_l','foot')):
                    self.assertEqual(rig['bones'][role],style[joint].format(Left='Left',L='L',l='l'))
                builds.add(rig['build'])
        self.assertEqual(len(builds),1)

    def test_proportions_come_from_the_file_at_any_size(self):
        small,large=(rigs.read(self.bring(figure(size=size))) for size in (.01,40))
        for a,b in zip(small['build'],large['build']): self.assertAlmostEqual(a,b,places=4)
        build=small['build']
        self.assertAlmostEqual(build.thigh,.43/1.8,places=3)
        self.assertAlmostEqual(build.upper_arm,.26/1.8,places=3)
        self.assertAlmostEqual(build.neck,1.58/1.8,places=3)
        self.assertAlmostEqual(large['stage']['place']['height'],72,places=2)

    def test_a_figure_that_faces_backward_is_turned_and_swapped_names_are_corrected(self):
        self.assertAlmostEqual(abs(rigs.read(self.bring(figure(turned=True)))['stage']['place']['yaw']),180,places=3)
        swapped=rigs.read(self.bring(figure(mirrored=True)))
        self.assertEqual(swapped['bones']['thigh_l'],'mixamorig:RightUpLeg')
        self.assertAlmostEqual(swapped['stage']['place']['yaw'],0,places=3)

    def test_a_vrm_avatar_brings_its_own_list(self):
        rig=rigs.read(self.bring(figure(PLAIN,vrm=True),'avatar.vrm'))
        self.assertTrue(rig['ready'])
        self.assertEqual(rig['bones']['shin_r'],'Bone.r15')

    def test_bones_can_be_named_one_at_a_time(self):
        asset=self.bring(figure(PLAIN))
        rig=rigs.read(asset)
        self.assertIn('thigh_l',rig['missing'])
        base=edit.migrate(save(self.scene(asset)),'odd')
        named={}
        names={role:f'Bone.{{}}{i:02}' for i,role in enumerate(('collar','upper_arm','forearm','hand','thigh','shin','foot','toe'),10)}
        for role in ('upper_arm','forearm','hand','thigh','shin','foot','toe'):
            for side in 'lr': named[f'{role}_{side}']=names[role].format(side)
        half=dict(list(named.items())[:4])
        base=edits(base,{'op':'set','node':'hero','property':'bones','value':half})['revision']
        with self.assertRaisesRegex(ValueError,'cannot perform.*thigh_l.*Name them in bones'):
            edits(base,{'op':'set_actions','node':'hero','actions':ACTS[:1]})
        with self.assertRaisesRegex(ValueError,'no bone called Nose'):
            edits(base,{'op':'set','node':'hero','property':'bones','value':{'head':'Nose'}})
        base=edits(base,{'op':'set','node':'hero','property':'bones','value':{**named,'head':'Bone.004'}},{'op':'set_actions','node':'hero','actions':ACTS})['revision']
        self.assertEqual(rigs.read(asset,tuple(sorted(read(base).shots[0].layers[1].bones.items())))['build'],rigs.read(self.bring(figure()))['build'])

    def test_other_shapes_are_refused_with_a_reason(self):
        for reason,data in {'could be forearm_l, forearm_r':figure(skip=('forearm','hand')),'stand upright on two legs':figure(crawl=True),
                            'no skeleton':figure(extra={'skins':[]}),'damaged skeleton':figure(extra={'skins':[{'joints':[900],'inverseBindMatrices':700}]})}.items():
            with self.subTest(reason):
                asset=self.bring(data)
                rig=rigs.read(asset)
                self.assertEqual((rig['ready'],reason in rig['why']),(False,True),rig['why'])
                save(self.scene(asset))
                with self.assertRaisesRegex(ValueError,f'cannot perform.*{reason}'): save(self.scene(asset,actions=ACTS[:1]))
                self.assertNotIn('body',poses(self.scene(asset),5)[1])
        self.assertEqual(len(assets.library()),4)

    def test_a_damaged_file_is_reported_and_hides_nothing(self):
        body,block=rigs.parts(figure())
        def broken(change):
            copy=json.loads(json.dumps(body))
            change(copy)
            return pack(copy,block)
        def moved(b,value):  # Without its bind table the skeleton is read from the nodes.
            b['skins'][0].pop('inverseBindMatrices')
            b['nodes'][11].update(translation=[0,value,0])
        changes=[lambda b:b['nodes'][11].update(name=7),lambda b:moved(b,'x'),lambda b:b['nodes'][3].update(children=[0]),
                 lambda b:moved(b,float('nan')),lambda b:b.update(scenes=[None]),lambda b:b['accessors'][0].update(count=10**9),
                 lambda b:b['nodes'][-1].pop('mesh')]
        for number,change in enumerate(changes):
            with self.subTest(number): self.assertRegex(rigs.read(self.bring(broken(change)))['why'],'damaged skeleton|no visible mesh')
        self.assertEqual(len(assets.library()),len(changes))

    def test_rules_for_still_speech_and_step_length(self):
        asset=self.bring(figure())
        for wrong,extra in {'stay still':dict(still=True,actions=ACTS[:1]),'overlaps walk':dict(actions=[ACTS[0],{**ACTS[1],'start':50}])}.items():
            with self.subTest(wrong), self.assertRaisesRegex(ValueError,wrong): self.scene(asset,**extra)
        for extra in ({'still':True},{'bones':{'head':'x'}}):
            with self.assertRaisesRegex(ValueError,'not an imported model'): self.scene('pip',**extra)
        # Longer legs take longer steps, so this walk fits here and not on pip.
        stride=rigs.read(asset)['build'].stride
        self.assertGreater(stride,motion.PIP.stride)
        quick={'clip':'walk','start':0,'end':motion.shortest('walk',2.4,rigs.read(asset)['build']),'distance':2.4}
        save(self.scene(asset,actions=[quick]))
        with self.assertRaisesRegex(ValueError,'feet would slide'): self.scene('pip',actions=[quick])
        with self.assertRaisesRegex(ValueError,'hero at frame 0.*feet would slide'): save(self.scene(asset,actions=[{**quick,'end':quick['end']-1}]))
        with self.assertRaisesRegex(ValueError,'does not belong|no such audio'): save(self.scene(asset,speech='line'))

    def test_empty_fields_stay_out_of_the_file(self):
        layer=self.scene(self.bring(figure())).model_dump()['layers'][1]
        self.assertFalse({'bones','still'}&set(layer))
        self.assertTrue(self.scene(layer['asset'],still=True).model_dump()['layers'][1]['still'])

    def test_faces_and_speech(self):
        talks=self.bring(figure(shapes=('jawOpen','eyeBlinkLeft','eyeBlinkRight')))
        self.assertEqual(rigs.read(talks)['stage']['face'],{'open':['jawOpen'],'blink':['eyeBlinkLeft','eyeBlinkRight']})
        self.assertEqual([item['speaks'] for item in assets.library()],[True])
        line=self.sound()
        for asset,fits in ((talks,True),(self.bring(figure()),False)):
            base=edit.migrate(save(self.scene(asset)),f'talk{fits}'.lower())
            cue={'op':'set_audio','shot':'main','cue':{'id':'line','asset':line,'at':0}}
            words={'op':'set','node':'hero','property':'speech','value':'line'}
            if fits:
                doc=read(edits(base,cue,words)['revision'])
                self.assertGreater(max(poses(doc,i)[1]['mouth'][0] for i in range(0,20,4)),.1)
            else:
                with self.assertRaisesRegex(ValueError,'no shape that opens the mouth'): edits(base,cue,words)

    def sound(self):
        data=BytesIO()
        with wave.open(data,'wb') as out:
            out.setnchannels(1); out.setsampwidth(2); out.setframerate(48000)
            out.writeframes(array('h',[int(12000*sin(i*.03)) for i in range(48000)]).tobytes())
        return self.bring(data.getvalue(),'line.wav')

    def test_planted_feet_and_limb_lengths_fit_the_figure(self):
        for name,data in {'plain':figure(),'long arms':figure(reach=1.7)}.items():
            build=rigs.read(self.bring(data))['build']
            acts=self.scene('pip').layers[1].model_copy(update={'actions':[core.Action(**a) for a in ACTS]}).performance()
            for side,ranges in motion.contacts(acts,25,144,build).items():
                for first,last in ranges:
                    self.assertEqual(len({motion.joints(acts,25,f,24,build)[0][f'ankle_{side}'] for f in range(first,last)}),1)
            for f in range(0,144,3):
                points=motion.joints(acts,25,f,24,build)[0]
                for side in 'lr':
                    for a,b,size in (('hip','knee',build.thigh),('knee','ankle',build.shin),('shoulder','elbow',build.upper_arm),('elbow','hand',build.forearm)):
                        self.assertAlmostEqual(motion.length(motion.minus(points[f'{a}_{side}'],points[f'{b}_{side}'])),size,delta=.001)
                    self.assertGreater(points[f'hand_{side}'][2],.05,name)

    def test_a_waving_hand_clears_a_wide_head(self):
        slim,wide=(rigs.read(self.bring(figure(skull=skull)))['build'] for skull in (1,4))
        self.assertEqual(slim.clear,0)
        half=.09*4/1.8
        for frame in range(20,60):
            points=motion.joints((('wave',0,80,None,None),),0,frame,24,wide)[0]
            # Facing the viewer, the right hand is on the left of the picture.
            self.assertLess(points['hand_r'][0],points['crown'][0]-half,frame)

    def test_tools_report_the_skeleton(self):
        asset=self.bring(figure())
        self.assertEqual(assets.library()[0]['character'],'ready to perform')
        self.assertTrue(assets.skeleton(asset)['ready'])
        self.assertIn('no bone called Tail',assets.skeleton(asset,{'head':'Tail'})['why'])
        rev=edit.migrate(save(self.scene(asset,actions=ACTS)),'hero')
        hero=next(layer for layer in read(rev).shots[0].layers if layer.id=='hero')
        self.assertGreater(len(motion.contacts(hero.performance(),hero.facing,read(rev).shots[0].frames,rigs.figure(hero)[0])['l']),2)
        rev=edits(rev,{'op':'set_actions','node':'hero','actions':[]},{'op':'set','node':'hero','property':'still','value':True})['revision']
        self.assertNotIn('body',poses(read(rev),3)[1])
        rev=edits(rev,{'op':'set','node':'hero','property':'still','value':False})['revision']
        self.assertIn('rig',poses(read(rev),3)[1])

    def test_only_imported_models_depend_on_the_code_that_moves_them(self):
        with mock.patch.object(blender,'backend',lambda:'x'):
            session=blender.Session()
            mine,pip=(poses(self.scene(asset),3)[1] for asset in (self.bring(figure()),'pip'))
            before=session.key(mine,(64,36)),session.key(pip,(64,36))
            other=Path(self.enterContext(tempfile.TemporaryDirectory()))/'cast.py'
            other.write_text('changed')
            with mock.patch.object(blender,'CAST',other): after=session.key(mine,(64,36)),session.key(pip,(64,36))
        self.assertNotEqual(before[0],after[0])
        self.assertEqual(before[1],after[1])

PROBE='''
import json,sys
import bpy
sys.path.insert(0,sys.argv[-2])
import cast,motion
from mathutils import Vector
for job in json.load(open(sys.argv[-1])):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene,build,bones=bpy.context.scene,motion.Build(*job['build']),job['rig']['bones']
    perform=cast.character(scene,job['file'],job['rig'])
    body=next(o for o in scene.objects if o.type=='ARMATURE')
    mesh=next(o for o in scene.objects if o.type=='MESH' and len(o.data.vertices)>20)
    acts=tuple(map(tuple,job['acts']))
    spots,low,high,legs,arms={},9,0,0,0
    for f in range(140):
        state=motion.skeleton(acts,25,f,24,None,build)
        perform({'body':state,'mouth':(0,.5)})
        bpy.context.view_layer.update()
        for side in 'lr':
            for part,joint in (('foot','ankle'),('shin','knee'),('forearm','elbow'),('hand','hand')):
                spot=body.matrix_world@body.pose.bones[f"node_{bones[part+'_'+side]}"].matrix.translation
                off=(spot-Vector(state['joints'][f'{joint}_{side}'])).length
                if part in ('foot','shin'): legs=max(legs,off)
                else: arms=max(arms,off)
                if part=='foot': spots[f,side]=spot
        if f%5==0:
            shape=mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
            tall=[(shape.matrix_world@v.co).z for v in shape.data.vertices]
            low,high=min(low,min(tall)),max(high,max(tall))
    marks=motion.contacts(acts,25,140,build)
    slide=max((spots[f,s]-spots[a,s]).length for s in 'lr' for a,b in marks[s] for f in range(a,b))
    print('PROBE '+json.dumps([slide,legs,arms,low,high]))
'''

@unittest.skipUnless(os.getenv('MF_FULL_TEST') and (shutil.which('blender') or os.getenv('MOTIONFORGE_BLENDER')),'set MF_FULL_TEST to use the real Blender')
class RealCharacterTests(Figures):
    def test_feet_stay_planted_and_above_the_floor(self):
        kinds={'mixamo':figure(),'tiny and turned':figure(UNREAL,size=.01,turned=True),'long arms':figure(RIGIFY,reach=1.7),'swapped names':figure(CHAINS,mirrored=True,size=30)}
        jobs=[]
        for data in kinds.values():
            asset=self.bring(data)
            rig=rigs.read(asset)
            jobs.append({'file':assets.locate(asset,'glb'),'build':rig['build'],'rig':rig['stage'],
                         'acts':self.scene(asset,actions=ACTS).layers[1].performance()})
        room=core.folder('probe')
        (room/'probe.py').write_text(PROBE)
        (room/'jobs.json').write_text(json.dumps(jobs))
        done=subprocess.run([blender.binary(),'-b','--factory-startup','--python-exit-code','1','-P',str(room/'probe.py'),'--',
                             str(Path(blender.__file__).parent),str(room/'jobs.json')],capture_output=True,text=True,timeout=300)
        found=[json.loads(line[6:]) for line in done.stdout.splitlines() if line.startswith('PROBE ')]
        self.assertEqual(len(found),len(kinds),done.stdout[-1500:]+done.stderr[-1500:])
        for name,(slide,legs,arms,low,high) in zip(kinds,found):
            with self.subTest(name):
                self.assertLess(slide,.0002)
                self.assertLess(legs,.0005)
                self.assertLess(arms,.02)  # Arms hang on the real chest, which bends in several places.
                self.assertGreater(low,-.01)
                self.assertTrue(.95<high<1.4,high)

    def test_a_character_is_drawn_and_its_stored_pose_too(self):
        asset=self.bring(figure(shapes=('jawOpen',)))
        with blender.Session(draft=True) as passes:
            walking,still=(passes(poses(self.scene(asset,**extra),f)[1],(320,180)) for extra,f in (({'actions':ACTS},30),({'still':True},0)))
        # Arms hang down while it walks, and stick out in the T pose of the file.
        wide=[image.getchannel('A').point(lambda v:255*(v>250)).getbbox() for image in (walking,still)]
        self.assertGreater(wide[1][2]-wide[1][0],(wide[0][2]-wide[0][0])*1.3)
