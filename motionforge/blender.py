"""3D passes from a background Blender. One process serves a whole session, because every launch costs seconds."""
from contextlib import suppress
from functools import lru_cache
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time
from PIL import Image
from . import motion,system
from .assets import locate
from .cache import digest,trim
from .core import folder,publish

STAGE=Path(__file__).with_name('stage.py')
CAST=Path(__file__).with_name('cast.py')
MARK='MOTIONFORGE '
LIMIT=int(os.environ.get('MOTIONFORGE_PASS_CACHE_MB',2048))*1024*1024
PATIENCE=900  # The first Cycles frame on a Mac compiles GPU kernels, which took 166 seconds when measured.

def binary():
    for path in (os.environ.get('MOTIONFORGE_BLENDER'),shutil.which('blender'),'/opt/homebrew/bin/blender',
                 '/Applications/Blender.app/Contents/MacOS/Blender',*system.installed('Blender Foundation/Blender */blender.exe')):
        if path and Path(path).is_file():
            return path
    raise RuntimeError('3D layers need Blender 5.0 or later. Install it, or set MOTIONFORGE_BLENDER to its executable')

@lru_cache(maxsize=1)
def backend():
    """Identify everything that shapes a pass besides its pose. A new Blender or a changed stage retires old passes."""
    text=system.run([binary(),'--version'],timeout=120).stdout
    version=re.search(r'Blender (\d+)\.(\d+)\S*',text)
    if not version or int(version[1])<5:
        raise RuntimeError(f'3D layers need Blender 5.0 or later. Found {text.splitlines()[0] if text else "no version"}')
    return digest(version[0],STAGE.read_text(encoding='utf-8'),Path(motion.__file__).read_text(encoding='utf-8'))

def own(asset):
    """Whether a subject is an imported file and not a built-in one."""
    return re.fullmatch('[a-f0-9]{24}',asset) is not None

class Session:
    """Call it with a pose to get a transparent image. Blender starts at the first pass that is not cached."""
    def __init__(self,draft=False):
        self.draft,self.process,self.rendered=draft,None,0

    def __enter__(self): return self
    def __exit__(self,*_): self.close()

    def key(self,pose,size):
        # Only imported models depend on the code that moves them.
        extra=[CAST.read_text(encoding='utf-8')] if own(pose['asset']) else []
        return digest(backend(),pose,list(size),self.draft,*extra)

    def __call__(self,pose,size):
        path=folder('passes')/f'{self.key(pose,size)}.png'
        for fresh in (False,True):
            if fresh: self.render(pose,size,path)
            try:
                with Image.open(path) as image:
                    image.load()
                    if image.size==tuple(size) and image.mode=='RGBA':
                        os.utime(path)
                        return image.copy()
            except (OSError,SyntaxError):
                pass  # A missing or damaged pass is rendered again.
        raise RuntimeError('Blender finished but its pass is unreadable')

    def render(self,pose,size,path):
        if not self.process: self.launch()
        draft=Path(self.room.name)/'pass.png'
        draft.unlink(missing_ok=True)
        file=locate(pose['asset'],'glb') if own(pose['asset']) else None
        request={'pose':pose,'size':list(size),'draft':self.draft,'path':str(draft),'file':file}
        try:
            system.feed(self.process.stdin,json.dumps(request).encode()+b'\n')
        except BrokenPipeError:
            pass  # reply explains how Blender ended.
        self.reply()
        publish(path,draft.read_bytes())
        self.rendered+=1
        if self.rendered%60==0: trim('passes',LIMIT)

    def launch(self):
        self.room=tempfile.TemporaryDirectory(prefix='motionforge-')
        self.noise,self.buffer=[],b''
        # Factory startup keeps add-ons and embedded scripts out of a render.
        self.process=subprocess.Popen([binary(),'-b','--factory-startup','--disable-autoexec','--python-exit-code','1','-P',str(STAGE)],
                                      stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,**system.QUIET)
        self.reader=system.Reader(self.process.stdout)
        self.reply()

    def reply(self):
        """Wait for the next marked line. Everything else Blender prints is kept only to explain a failure."""
        deadline=time.monotonic()+PATIENCE
        while True:
            while b'\n' in self.buffer:
                line,self.buffer=self.buffer.split(b'\n',1)
                line=line.decode(errors='replace')
                if line.startswith(MARK):
                    message=json.loads(line[len(MARK):])
                    if 'error' in message: raise RuntimeError(f'Blender could not render this pass. {message["error"]}')
                    return message
                self.noise=[*self.noise[-30:],line]
            data=self.reader.get(deadline)
            if data is None:
                self.close()
                raise RuntimeError(f'Blender did not answer for {PATIENCE} seconds, so it was stopped')
            if not data:
                tail=' '.join(line for line in self.noise if line.strip())[-500:]
                self.close()
                raise RuntimeError(f'Blender stopped unexpectedly. {tail}')
            self.buffer+=data

    def close(self):
        process,self.process=self.process,None
        if process:
            process.kill()
            process.wait()
            with suppress(BrokenPipeError): system.feed(process.stdin)
            self.room.cleanup()
            trim('passes',LIMIT)
