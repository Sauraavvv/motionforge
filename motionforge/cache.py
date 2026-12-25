"""Finished frames on disk, keyed by everything that can change a pixel."""
import hashlib
import json
import os
from pathlib import Path
import zlib
import PIL
from PIL import Image
import resvg_py
from . import motion,puppet,render,vector
from .core import folder,publish

LIMIT=int(os.environ.get('MOTIONFORGE_CACHE_MB',1024))*1024*1024

def digest(*parts):
    return hashlib.sha256(json.dumps(parts).encode()).hexdigest()

# Editing a painter or upgrading a drawing library retires old frames. There is no version number to forget.
BACKEND=digest(*(Path(module.__file__).read_text(encoding='utf-8') for module in (render,puppet,vector,motion)),PIL.__version__,resvg_py.__version__)

def cached(doc,index,passes=None,short=None):
    """Return RGB bytes and whether they were reused. A crossfade keeps its two shots apart on disk and blends them
    here, so a new crossfade length draws nothing again."""
    size,reused=doc.size.pixels(short),[]
    def picture(shot,local):
        data,known=still(doc,shot,local,passes,short,size)
        reused.append(known)
        return Image.frombytes('RGB',size,data)
    return render.dissolve(doc,index,picture).tobytes(),all(reused)

def still(doc,shot,local,passes,short,size):
    """One frame of one shot, from disk if possible. An unreadable file counts as a miss."""
    # The pose of a model or a look stands for its picture, whose key also covers the program and the files that draw it.
    poses=[picture_key(pose,size,passes) if passes else pose for pose in render.poses(doc,shot,local)]
    path=folder('cache')/digest(BACKEND,size,poses)
    try:
        data=zlib.decompress(path.read_bytes())
        os.utime(path)
        return data,True
    except (OSError,zlib.error):
        data=render.still(doc,shot,local,passes,short).tobytes()
        publish(path,zlib.compress(data,1))
        return data,False

def picture_key(pose,size,passes):
    if pose['kind']=='model': return passes.key(render.centered(pose,size),size)
    return [passes.key(pose,size),pose['opacity']] if pose['kind']=='look' else pose

def trim(name='cache',limit=None):
    """Delete the least recently used files until the folder fits its limit. Frames and 3D passes have separate limits."""
    limit=LIMIT if limit is None else limit
    files=[]
    for path in folder(name).iterdir():
        try:
            stat=path.stat()
        except FileNotFoundError:
            continue  # Another process trimmed it first.
        files.append((stat.st_mtime,stat.st_size,path))
    size=sum(length for _,length,_ in files)
    for _,length,path in sorted(files):
        if size<=limit:
            break
        try:
            path.unlink(missing_ok=True)
        except PermissionError:
            continue  # On Windows a file stays while somebody reads it.
        size-=length
