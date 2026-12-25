"""Pictures from a web page in a background Chrome: three.js, canvas and CSS, one frame at a time, without Blender.

Chrome runs without a window and with an empty profile of its own, never the user's. It is driven through a pipe, so no
port is opened. Every request is answered from this folder or refused, so a page can reach neither the internet nor
other files. One process serves a whole session, because every launch costs a second."""
import base64
import fcntl
from functools import lru_cache
import io
import json
import os
from pathlib import Path
import re
import select
import shutil
import signal
import subprocess
import tempfile
import time
import weakref
from PIL import Image
from . import looks
from .cache import digest,trim
from .core import folder,publish

WEB=Path(__file__).with_name('web')
FONTS=Path(__file__).with_name('fonts')
HOST='https://motionforge.invalid/'  # Never looked up. Requests are answered before they leave Chrome.
LIMIT=int(os.environ.get('MOTIONFORGE_PASS_CACHE_MB',2048))*1024*1024
PATIENCE=120
TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.ttf':'font/ttf','.png':'image/png',
       '.jpg':'image/jpeg','.svg':'image/svg+xml','.json':'application/json','.glb':'model/gltf-binary'}
# The page itself is painted on the CPU: on the GPU the edge of a rounded box can come out in two ways when the computer is busy.
# WebGL still uses the GPU, and frames do not take longer.
FLAGS=['--headless=new','--remote-debugging-pipe','--no-first-run','--no-default-browser-check','--disable-extensions',
       '--disable-background-networking','--disable-component-update','--disable-sync','--disable-default-apps','--mute-audio',
       '--hide-scrollbars','--force-color-profile=srgb','--disable-lcd-text','--font-render-hinting=none','--password-store=basic',
       '--use-mock-keychain','--disable-gpu-rasterization',
       '--host-resolver-rules=MAP * ~NOTFOUND','--disable-features=Translate,OptimizationHints,MediaRouter']

def binary():
    for path in (os.environ.get('MOTIONFORGE_CHROME'),'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
                 '/Applications/Chromium.app/Contents/MacOS/Chromium','/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
                 '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
                 *map(shutil.which,('google-chrome','chromium','chromium-browser'))):
        if path and Path(path).is_file(): return path
    raise RuntimeError('This style needs Google Chrome, Chromium, Edge or Brave. Install one, or set MOTIONFORGE_CHROME to its executable')

@lru_cache(maxsize=1)
def version():
    """Chrome updates itself, and a new version may draw a hair differently. Its main number retires old passes."""
    text=subprocess.run([binary(),'--version'],capture_output=True,text=True,timeout=60).stdout
    found=re.search(r'(\d+)\.\d+\.\d+',text)
    if not found or int(found[1])<120:
        raise RuntimeError(f'This style needs Chrome 120 or later. Found {text.strip() or "no version"}')
    return found[1]

def stop(process):
    """End Chrome and its helpers at once. Left to end by themselves, they would still save files into the profile."""
    try: os.killpg(process.pid,signal.SIGKILL)
    except (ProcessLookupError,PermissionError): process.kill()
    process.wait()

class Page:
    """One tab of one Chrome."""
    def __init__(self):
        self.room=tempfile.TemporaryDirectory(prefix='motionforge-web-',ignore_cleanup_errors=True)
        self.files,self.count,self.buffer,self.faults,self.loaded={},0,b'',[],None
        ends=[*os.pipe(),*os.pipe()]
        # The shell hands them over as 3 and 4, where Chrome expects them, so none of ours may already be 3 or 4.
        high=[fcntl.fcntl(end,fcntl.F_DUPFD_CLOEXEC,10) for end in ends]
        for end in ends: os.close(end)
        theirs,self.ours,self.back,answer=high
        try:
            self.process=subprocess.Popen(['/bin/sh','-c',f'exec "$0" "$@" 3<&{theirs} 4>&{answer}',binary(),*FLAGS,
                                           f'--user-data-dir={self.room.name}','about:blank'],pass_fds=[theirs,answer],
                                          stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,start_new_session=True)
        finally:
            os.close(theirs)
            os.close(answer)
        # Also runs when the program ends with an open page, and then before the profile is deleted.
        self.stop=weakref.finalize(self,stop,self.process)
        self.session=None
        target=next(t for t in self.call('Target.getTargets')['targetInfos'] if t['type']=='page')['targetId']
        self.session=self.call('Target.attachToTarget',targetId=target,flatten=True)['sessionId']
        for name in ('Page','Runtime'): self.call(f'{name}.enable')
        self.call('Fetch.enable',patterns=[{'urlPattern':'*'}])
        self.call('Emulation.setDefaultBackgroundColorOverride',color={'r':0,'g':0,'b':0,'a':0})

    def send(self,method,**params):
        self.count+=1
        message={'id':self.count,'method':method,'params':params,**({'sessionId':self.session} if self.session else {})}
        data=memoryview(json.dumps(message).encode()+b'\0')
        while data:
            try: data=data[os.write(self.ours,data):]
            except BrokenPipeError: raise RuntimeError('Chrome stopped unexpectedly') from None
        return self.count

    def call(self,method,**params):
        """Send a command and wait for its answer. Whatever happens meanwhile is dealt with on the way."""
        number,deadline=self.send(method,**params),time.monotonic()+PATIENCE
        while True:
            message=self.next(deadline)
            if message.get('id')==number:
                if 'error' in message: raise RuntimeError(f'Chrome refused {method}. {message["error"].get("message","")}')
                return message['result']

    def next(self,deadline):
        while b'\0' not in self.buffer:
            if not select.select([self.back],[],[],max(0,deadline-time.monotonic()))[0]:
                raise RuntimeError(f'Chrome did not answer for {PATIENCE} seconds, so it was stopped')
            data=os.read(self.back,1<<20)
            if not data: raise RuntimeError('Chrome stopped unexpectedly')
            self.buffer+=data
        line,self.buffer=self.buffer.split(b'\0',1)
        message=json.loads(line)
        kind,detail=message.get('method'),message.get('params',{})
        if kind=='Fetch.requestPaused': self.answer(detail)
        elif kind=='Page.loadEventFired': self.loaded=True
        elif kind=='Runtime.exceptionThrown':
            fault=detail['exceptionDetails']
            self.faults.append((fault.get('exception',{}).get('description') or fault.get('text','')).split('\n')[0])
        return message

    def answer(self,detail):
        """Give a file of this project to the page. Anything else fails, as it would without a network."""
        url,data=detail['request']['url'].split('?')[0].split('#')[0],None
        if url.startswith(HOST):
            name=url[len(HOST):]
            path=self.files.get(name) or (WEB/name).resolve()
            if name.endswith('.ttf') and not path.exists(): path=FONTS/Path(name).name  # The fonts of titles.
            if name in self.files or path.is_relative_to(WEB) or path.parent==FONTS:
                try: data=Path(path).read_bytes()
                except OSError: pass
            if data is None and name!='favicon.ico': self.faults.append(f'{name} is missing')
        elif url.startswith(('data:','blob:')):
            self.send('Fetch.continueRequest',requestId=detail['requestId'])
            return
        else: self.faults.append(f'A page may not load {url[:80]}')
        if data is None: self.send('Fetch.failRequest',requestId=detail['requestId'],errorReason='AccessDenied')
        else: self.send('Fetch.fulfillRequest',requestId=detail['requestId'],responseCode=200,body=base64.b64encode(data).decode(),
                        responseHeaders=[{'name':'Content-Type','value':TYPES.get(Path(url).suffix,'application/octet-stream')},
                                         {'name':'Access-Control-Allow-Origin','value':'*'}])

    def open(self,name,setup,size,files={}):
        """Load a page at 1080 CSS pixels on its shorter side. setup becomes window.LOOK before any script runs."""
        self.files,self.faults,self.loaded=files,[],False
        wide,high=(1920,1080) if size[0]>size[1] else (1080,1920)
        self.call('Emulation.setDeviceMetricsOverride',width=wide,height=high,deviceScaleFactor=min(size)/1080,mobile=False)
        if getattr(self,'script',None): self.call('Page.removeScriptToEvaluateOnNewDocument',identifier=self.script)
        text=json.dumps({**setup,'width':wide,'height':high})
        self.script=self.call('Page.addScriptToEvaluateOnNewDocument',source=f'window.LOOK={text}')['identifier']
        self.call('Page.navigate',url=HOST+name)
        deadline=time.monotonic()+PATIENCE
        while not self.loaded and not self.faults: self.next(deadline)
        # A module may still be loading its data after the page has loaded, so wait for what it has to define.
        while not self.run('typeof window.draw==="function"'):
            if time.monotonic()>deadline: raise RuntimeError('The page never defined window.draw')
            time.sleep(.01)
        self.run('fonts().then(()=>window.ready).then(()=>0)')

    def run(self,code):
        result=self.call('Runtime.evaluate',expression=code,awaitPromise=True,returnByValue=True)
        if 'exceptionDetails' in result:
            fault=result['exceptionDetails']
            self.faults.append((fault.get('exception',{}).get('description') or fault.get('text','')).split('\n')[0])
        if self.faults: raise RuntimeError(f'The page has a mistake. {self.faults[0][:300]}')
        return result['result'].get('value')

    def shoot(self,seconds,size):
        """The page at one moment. Two animation frames pass first, so that what was drawn has reached the screen."""
        self.run(f'(async()=>{{await window.draw({seconds!r});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))}})()')
        data=base64.b64decode(self.call('Page.captureScreenshot',format='png',optimizeForSpeed=True)['data'])
        with Image.open(io.BytesIO(data)) as image: image=image.convert('RGBA')
        return image if image.size==tuple(size) else image.resize(size,Image.Resampling.LANCZOS)

    def close(self):
        self.stop()
        for end in (self.ours,self.back): os.close(end)
        for _ in range(40):
            self.room.cleanup()
            if not Path(self.room.name).exists(): break
            time.sleep(.05)

class Session:
    """Call it with the pose of a scene to get a transparent image. Chrome starts at the first picture that is not cached."""
    def __init__(self,draft=False):
        self.pages,self.rendered=[],0  # Up to two open scenes, so that a crossfade between looks does not load them in turn.

    def __enter__(self): return self
    def __exit__(self,*_): self.close()

    def key(self,pose,size):
        return digest('web',version(),FLAGS,looks.stamp(pose['look']),pose['look'],pose['props'],pose['time'],list(size))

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
                pass  # A missing or damaged picture is drawn again.
        raise RuntimeError('Chrome finished but its picture is unreadable')

    def render(self,pose,size,path):
        try:
            scene=[pose['look'],pose['props'],list(size)]
            tab=next((tab for tab in self.pages if tab[0]==scene),None)
            if tab: self.pages.remove(tab)
            else:
                tab=[scene,self.pages.pop(0)[1] if len(self.pages)==2 else Page()]
                self.pages.append(tab)  # close has to find it if the scene does not open.
                setup={'props':pose['props'],'duration':looks.duration(pose['look'],pose['props'])}
                tab[1].open(f'looks/{pose["look"]}/scene.html',setup,size)
                self.pages.remove(tab)
            self.pages.append(tab)
            image=tab[1].shoot(pose['time'],size)
        except BaseException:
            self.close()  # The next picture gets a fresh Chrome.
            raise
        store=io.BytesIO()
        image.save(store,'PNG',compress_level=1)
        publish(path,store.getvalue())
        self.rendered+=1
        if self.rendered%60==0: trim('passes',LIMIT)

    def close(self):
        pages,self.pages=self.pages,[]
        for _,page in pages: page.close()
        if pages: trim('passes',LIMIT)
