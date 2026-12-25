"""Music and sounds made for each ready-made style. Chrome mixes them from the recipes in score.html.

Nothing in it was recorded or sampled, so it is free to use, also in paid work."""
import base64
import json
from pathlib import Path
import tempfile
import wave
from . import assets,browser,looks
from .cache import digest
from .core import database,folder

PAGE=Path(__file__).with_name('score.html')

class Band:
    """Keeps one Chrome open for several pieces."""
    def __enter__(self):
        self.page=browser.Page()
        self.page.open('score.html',{'props':{}},(640,360),{'score.html':PAGE})
        self.names=self.page.run('window.scores')
        return self

    def __exit__(self,*_): self.page.close()

    def write(self,name,seconds,path,props=None):
        data=base64.b64decode(self.page.run(f'window.score({json.dumps(name)},{float(seconds)!r},{json.dumps(props or {})})'))
        with wave.open(str(path),'wb') as sound:
            sound.setparams((2,2,48000,0,'NONE',''))
            sound.writeframes(data)

    def play(self,name,seconds,props=None,source='MotionForge score'):
        """Put the piece into the library and return its asset ID."""
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/f'{name}.wav'
            self.write(name,seconds,path,props)
            return assets.bring(path,f'{name} score','original',source=source)['asset']

def music(name,seconds=None,props=None):
    """Make the sound of one style. Its length and events follow the settings of the scene. Two takes of a piece differ by a
    hair that nobody hears, so asking again returns the first one. Otherwise every request would fill the library and render anew."""
    props=props or {}
    looks.check(name,props)
    seconds=looks.duration(name,props) if seconds is None else seconds
    if not 1<=seconds<=60: raise ValueError('Music takes 1 to 60 seconds')
    source=f'MotionForge score {digest(PAGE.read_text(encoding='utf-8'),looks.stamp(name),json.dumps([name,seconds,looks.fill(name,props)],sort_keys=True))[:16]}'
    with database() as db: known=[row['id'] for row in db.execute('SELECT id FROM assets WHERE source=?',(source,))]
    for asset in known:
        if (folder('assets')/f'{asset}.wav').is_file(): return assets.find(asset)
    with Band() as band:
        if name not in band.names: raise ValueError(f'{name} has no music. These have: {", ".join(item for item in looks.names() if item in band.names)}')
        return assets.find(band.play(name,seconds,looks.fill(name,props),source))
