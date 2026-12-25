"""Shared export path, including graceful failure and atomic publication."""
from contextlib import suppress
from pathlib import Path
import shutil
import subprocess
import tempfile
from . import audio,engines,quality,system
from .cache import cached,trim
from .core import folder,revision

RESERVE=1024**3
# FFmpeg's default here is an untagged BT.601 matrix. Players decode HD as BT.709, which shifts every hue.
COLOR=('scale=out_color_matrix=bt709:out_range=tv,'
       'setparams=colorspace=bt709:color_primaries=bt709:color_trc=iec61966-2-1')

def ffmpeg():
    """Check what an export needs before it starts, not halfway through."""
    binary=system.tool('ffmpeg')
    if not binary:
        raise RuntimeError(f'MP4 export needs FFmpeg with libx264. Install it, for example with {"winget install Gyan.FFmpeg" if system.WINDOWS else "brew install ffmpeg"}')
    if shutil.disk_usage(folder('renders')).free<RESERVE:
        raise RuntimeError('Export needs at least 1 GB of free disk space')
    return binary

def output(doc,start,end):
    if not 0<=start<end<=doc.frames:
        raise ValueError(f'Range must satisfy 0 <= start < end <= {doc.frames}')
    part='' if (start,end)==(0,doc.frames) else f'-{start}-{end}'
    return folder('renders')/f'{revision(doc)}{part}.mp4'

def encode(doc,start,end,path,tick=lambda done,reused,passes:None):
    """Write frames [start, end) to path. tick runs after each frame and may raise to stop the export."""
    sound=path.with_suffix('.wav')
    heard=audio.mix(doc,start,end,sound)
    args=[ffmpeg(),'-v','error','-f','rawvideo','-pixel_format','rgb24',
          '-video_size',f'{doc.size.width}x{doc.size.height}','-framerate',str(doc.rate),'-i','pipe:0',
          *(['-i',str(sound)] if heard else []),'-vf',COLOR,
          *(['-c:a','aac','-b:a','192k'] if heard else ['-an']),
          '-c:v','libx264','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',str(path)]
    log=path.with_suffix('.log')
    with engines.Session() as passes, open(log,'wb') as errors, subprocess.Popen(args,stdin=subprocess.PIPE,stderr=errors,**system.QUIET) as proc:
        try:
            for i in range(start,end):
                data,reused=cached(doc,i,passes)
                system.feed(proc.stdin,data)
                tick(i+1-start,reused,passes.rendered)
                if i%240==239:
                    trim()
        except BrokenPipeError:
            pass  # FFmpeg stopped early. Its exit status and log explain why.
        except BaseException:
            system.end(proc)  # Together with its helpers, because FFmpeg from Chocolatey or Scoop is only a starter for the real one.
            raise
        finally:
            with suppress(BrokenPipeError):
                system.feed(proc.stdin)
        status=proc.wait()
    trim()
    if status!=0:
        raise RuntimeError(f'FFmpeg export failed: {log.read_text(encoding="utf-8",errors="replace").strip()[-400:]}')
    quality.check_file(doc,start,end,path,heard)

def movie(doc):
    target=output(doc,0,doc.frames)
    with tempfile.TemporaryDirectory(dir=folder('renders')) as tmp:
        draft=Path(tmp)/'draft.mp4'
        encode(doc,0,doc.frames,draft)
        system.replace(draft,target)
    return str(target)
