import unittest
from pydantic import ValidationError
from motionforge.core import Scene,example,read
from motionforge.render import frame

class CoreTests(unittest.TestCase):
    def test_ease_and_hold(self):
        layer=example().layers[4]
        self.assertEqual(layer.at('yaw',72,0),45)
        self.assertEqual(layer.at('x',36,0),776)
        self.assertEqual(layer.at('x',180,0),728)
        self.assertEqual(layer.at('x',18,0),743)
    def test_invalid_scenes(self):
        for change in [{'fps':0},{'unknown':1},{'layers':[]},{'frames':10}]:
            with self.assertRaises(ValidationError):
                Scene.model_validate({**example().model_dump(),**change})
    def test_duplicate_and_track_validation(self):
        for bad in ['duplicate','track','order','inf']:
            scene=example().model_dump()
            if bad=='duplicate': scene['layers'][0]['id']='sun'
            if bad=='track': scene['layers'][0]['tracks']={'yaw':[{'frame':0,'value':3}]}
            if bad=='order': scene['layers'][4]['tracks']['x'].reverse()
            if bad=='inf': scene['layers'][4]['tracks']['x'][0]['value']=float('inf')
            with self.assertRaises(ValidationError):
                Scene.model_validate(scene)
    def test_frames(self):
        s=example()
        with self.assertRaises(ValueError): frame(s,144)
        with self.assertRaises(ValueError): frame(s,-1)
        self.assertEqual(frame(s,3).tobytes(),frame(s,3).tobytes())
        self.assertNotEqual(frame(s,3).tobytes(),frame(s,67).tobytes())
    def test_revision_paths(self):
        with self.assertRaises(ValueError): read('../../test')
        with self.assertRaisesRegex(ValueError,'No revision'): read('0'*24)
