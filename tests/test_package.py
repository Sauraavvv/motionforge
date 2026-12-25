"""What a person gets who installs MotionForge with one command, without this folder."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import tomllib
import unittest
from test_jobs import Workspace
from motionforge import browser,core,looks,score

HOME=Path(__file__).resolve().parents[1]
BOOK=tomllib.loads((HOME/'pyproject.toml').read_text(encoding='utf-8'))

class PackageTests(unittest.TestCase):
    def test_the_installer_asks_for_the_tested_versions(self):
        self.assertEqual(BOOK['project']['dependencies'],(HOME/'requirements.txt').read_text(encoding='utf-8').split())

    def test_an_installed_copy_works_by_itself(self):
        """Lay the files out as the installer does, and use them with an empty home folder."""
        with tempfile.TemporaryDirectory() as tmp:
            place,home=Path(tmp).resolve()/'site-packages',Path(tmp).resolve()/'home'
            home.mkdir()
            shutil.copytree(HOME/'motionforge',place/'motionforge',ignore=shutil.ignore_patterns('__pycache__'))
            for source,target in BOOK['tool']['hatch']['build']['targets']['wheel']['force-include'].items():
                (place/target).parent.mkdir(parents=True,exist_ok=True)
                (shutil.copytree if (HOME/source).is_dir() else shutil.copyfile)(HOME/source,place/target)
            env={key:value for key,value in os.environ.items() if not key.startswith('MOTIONFORGE_')}
            def run(*words):
                done=subprocess.run([sys.executable,'-B','-m','motionforge',*words],cwd=home,env={**env,'HOME':str(home),'USERPROFILE':str(home),'PYTHONPATH':str(place)},
                                    capture_output=True,encoding='utf-8')
                self.assertEqual(done.returncode,0,done.stderr)
                return done.stdout.strip()
            rev=run('new','first','--template','dawn','--shape','portrait')
            self.assertEqual([item['revision'] for item in json.loads(run('projects'))],[rev])
            picture=Path(run('preview',rev,'--frame','46','--draft').splitlines()[-1])
            self.assertEqual(picture.parent,home/'MotionForge'/'previews')
            self.assertTrue(picture.is_file())
            told=subprocess.run([sys.executable,'-B','-c','from motionforge import core; print(core.guide())'],cwd=home,
                                env={**env,'HOME':str(home),'USERPROFILE':str(home),'PYTHONPATH':str(place)},capture_output=True,encoding='utf-8').stdout.strip()
            self.assertEqual(told,core.guide())
            self.assertFalse(told.startswith('---'))

class MusicTests(Workspace):
    def test_every_style_has_music(self):
        try: browser.version()
        except RuntimeError as error: self.skipTest(str(error))
        with score.Band() as band: self.assertEqual(set(looks.names())-set(band.names),set())

    def test_music_follows_the_scene(self):
        try: browser.version()
        except RuntimeError as error: self.skipTest(str(error))
        plain=score.music('ball_escape')
        self.assertEqual(plain['seconds'],looks.duration('ball_escape',{}))
        self.assertEqual(score.music('ball_escape')['asset'],plain['asset'])
        self.assertNotEqual(score.music('ball_escape',None,{'names':['Aam','Kela','Seb']})['asset'],plain['asset'])
        for wrong in ({'look':'dot_tree'},{'look':'ball_escape','seconds':90},{'look':'ball_escape','props':{'nmaes':[]}}):
            with self.assertRaises(ValueError): score.music(wrong['look'],wrong.get('seconds'),wrong.get('props'))

if __name__=='__main__': unittest.main()
