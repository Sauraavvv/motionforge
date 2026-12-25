import json
import unittest
from motionforge import motion
from motionforge.core import Scene

ACTS=(('walk',4,85,1.92,None),('turn',86,102,None,8),('wave',102,142,None,None),('nod',20,50,None,None))

def actor(kind='puppet',**extra):
    return Scene.model_validate({'version':1,'fps':24,'frames':144,'layers':[{'id':'pip','kind':kind,'color':'#F0643C',**extra}]})

class MotionTests(unittest.TestCase):
    def test_planted_feet_never_move(self):
        marks=motion.contacts(ACTS,80,144)
        for side,ranges in marks.items():
            self.assertGreaterEqual(len(ranges),5)
            for first,last in ranges:
                spots={motion.joints(ACTS,80,frame,24)[0][f'ankle_{side}'] for frame in range(first,last)}
                self.assertEqual(len(spots),1,(side,first,last))
        for frame in range(144):
            self.assertTrue(any(a<=frame<b for ranges in marks.values() for a,b in ranges),f'both feet are in the air at {frame}')

    def test_limbs_keep_their_length_and_the_walk_arrives(self):
        for frame in range(0,144,3):
            points,_,_=motion.joints(ACTS,80,frame,24)
            for side in 'lr':
                for a,b,size in (('hip','knee',motion.PIP.thigh),('knee','ankle',motion.PIP.shin),('shoulder','elbow',motion.PIP.upper_arm),('elbow','hand',motion.PIP.forearm)):
                    self.assertAlmostEqual(motion.length(motion.minus(points[f'{a}_{side}'],points[f'{b}_{side}'])),size,delta=.0005)
        self.assertAlmostEqual(motion.joints(ACTS,80,143,24)[0]['pelvis'][0],1.92,places=6)
        self.assertEqual(motion.joints(ACTS,80,143,24)[1],8)

    def test_simulation_is_repeatable_and_survives_storage(self):
        baked=motion.simulate(ACTS,80,60,24)
        self.assertEqual(baked,motion.simulate(ACTS,80,60,24))
        self.assertEqual(baked,json.loads(json.dumps(baked)))
        self.assertEqual(baked[:30],motion.simulate(ACTS,80,30,24))
        self.assertGreater(max(motion.length(motion.minus(a[2],b[2])) for a,b in zip(baked,baked[1:])),.02)

    def test_every_clip_fits_the_rig(self):
        for name,clip in motion.CLIPS.items():
            self.assertLessEqual(clip['joints'],motion.RIGS['pip'],name)

    def test_impossible_performances_are_rejected(self):
        walk={'clip':'walk','start':0,'end':60,'distance':1.2}
        actor(actions=[walk,{'clip':'wave','start':10,'end':50}])
        for wrong,actions in [('feet would slide',[{**walk,'end':20}]),('overlaps walk',[walk,{'clip':'turn','start':50,'end':70,'to':0}]),
                              ('walk needs distance',[{'clip':'walk','start':0,'end':60}]),('beyond the end',[{'clip':'wave','start':130,'end':150}])]:
            with self.subTest(wrong), self.assertRaisesRegex(ValueError,wrong): actor(actions=actions)
        with self.assertRaisesRegex(ValueError,'no such audio'): actor(speech='missing')
        with self.assertRaisesRegex(ValueError,'has no rig'): actor('model',asset='lens',actions=[walk])
