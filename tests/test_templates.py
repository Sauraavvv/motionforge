"""Projects that start from a scene in examples or from a ready-made style."""
import subprocess
import sys
import os
from pathlib import Path
import unittest
from test_edit import edits
from test_jobs import Workspace
from motionforge import core,edit,looks,motion,quality,render,templates
from motionforge.core import read

class TemplateTests(Workspace):
    def test_portrait_templates_need_no_correction(self):
        self.assertEqual(templates.names(),['dawn','lens','walk'])
        for name in templates.names():
            with self.subTest(name):
                rev=templates.create(name,'tall_'+name,'portrait')
                self.assertEqual(quality.inspect(rev)['findings'],[])
                self.assertEqual(read(rev).size.canvas,(720,1280))
        dawn=next(p['revision'] for p in edit.projects() if p['project']=='tall_dawn')
        self.assertEqual(render.frame(read(dawn),46,None,360).size,(360,640))

    def test_a_template_keeps_its_acting(self):
        shot,=read(templates.create('walk','stroll')).shots
        pip=next(layer for layer in shot.layers if layer.id=='pip')
        self.assertTrue(all(motion.contacts(pip.performance(),pip.facing,shot.frames).values()))

    def test_a_style_joins_a_project_and_its_settings_can_be_undone(self):
        base=templates.create('dawn','mixed')
        self.assertEqual(templates.upright('marker_board'),[])
        added=edits(base,{'op':'add_shot','shot':'board','scene':templates.scene('marker_board')})['revision']
        change=lambda base,**props:edits(base,{'op':'set','shot':'board','node':'look','property':'props','value':props})['revision']
        named=change(added,title='नमस्ते')
        self.assertEqual(edit.history(named)[0]['changed'],['board/look.props.title'])
        self.assertEqual(read(named).shots[1].layers[0].props,{'title':'नमस्ते'})
        with self.assertRaisesRegex(ValueError,'marker_board: board is one of white, chalk, kraft'): change(named,board='glass')
        self.assertEqual(read(edit.restore(named,added)['revision']).shots[1].layers[0].props,{})

    def test_the_command_line_starts_a_project(self):
        def run(*words): return subprocess.run([sys.executable,'-m','motionforge',*words],cwd=Path(__file__).resolve().parents[1],
                                               env={**os.environ,'MOTIONFORGE_WORKSPACE':str(core.STORE)},capture_output=True,text=True)
        made=run('new','reel','--template',looks.names()[0],'--shape','portrait')
        self.assertEqual(made.returncode,0,made.stderr)
        self.assertEqual(read(made.stdout.strip()).size.shape,'portrait')
        self.assertIn('No template or look cubism',run('new','x','--template','cubism').stderr)
