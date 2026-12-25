"""What Windows does differently from a Mac: locks that a child inherits, pipes with a time limit, and where programs live.
Everything else in this package is the same on both."""
import ctypes
import errno
import os
from pathlib import Path
import queue
import re
import shutil
import signal
import subprocess
import sys
import threading
import time

WINDOWS=sys.platform=='win32'
PYTHON=sys.executable
# Without this, every FFmpeg or Chrome would open a black window if the agent itself has none.
QUIET={'creationflags':subprocess.CREATE_NO_WINDOW} if WINDOWS else {}
if WINDOWS:
    import _winapi
    import msvcrt
else:
    import fcntl

def run(args,**more):
    """Run a program to its end and keep what it said. Programs write UTF-8, whatever the language of the computer."""
    return subprocess.run(args,capture_output=True,text=True,encoding='utf-8',errors='replace',**QUIET,**more)

# Finding programs

def installed(*patterns):
    """Programs in the usual places of Windows, the newest version first."""
    bases=[Path(os.environ[name]) for name in ('ProgramFiles','ProgramFiles(x86)','LOCALAPPDATA','ProgramData','USERPROFILE') if os.environ.get(name)] if WINDOWS else []
    return [str(path) for pattern in patterns for base in bases
            for path in sorted(base.glob(pattern),key=lambda path:[int(n) for n in re.findall(r'\d+',path.parent.name)],reverse=True)]

def tool(name):
    """ffmpeg or ffprobe. An app that was not started from a terminal often has a short PATH, so the usual places count too."""
    return shutil.which(name) or next((path for path in (f'/opt/homebrew/bin/{name}',f'/usr/local/bin/{name}',*installed(
        f'Microsoft/WinGet/Links/{name}.exe',f'chocolatey/bin/{name}.exe',f'scoop/shims/{name}.exe')) if Path(path).is_file()),None)

def release(path):
    """The version of a browser as text. On Windows, asking Chrome for it would open a window, so it is read from the file."""
    if not WINDOWS: return run([path,'--version'],timeout=60).stdout
    library=ctypes.WinDLL('version')
    data=ctypes.create_string_buffer(library.GetFileVersionInfoSizeW(path,None))
    where,length=ctypes.c_void_p(),ctypes.c_uint()
    if not (library.GetFileVersionInfoW(path,0,len(data),data) and library.VerQueryValueW(data,'\\',ctypes.byref(where),ctypes.byref(length))): return ''
    high,low=ctypes.cast(where,ctypes.POINTER(ctypes.c_uint32*4)).contents[2:4]
    return f'{Path(path).stem} {high>>16}.{high&0xFFFF}.{low>>16}.{low&0xFFFF}'

# Files

def replace(source,target):
    """Put a finished file in place. On Windows this is refused while somebody reads the old one, which is over in a moment."""
    for left in reversed(range(40 if WINDOWS else 1)):
        try: return os.replace(source,target)
        except PermissionError:
            if not left: raise
            time.sleep(.05)

def lock(path):
    """Open a file that only one process may have, or return None. The system takes it back when the last process that holds it
    ends, and a child can hold on to it after its parent."""
    if WINDOWS:
        try: handle=_winapi.CreateFile(str(path),_winapi.GENERIC_READ|_winapi.GENERIC_WRITE,0,0,4,0,0)  # Shared with nobody, made if missing.
        except OSError as error:
            if error.winerror==32: return None
            raise
        return adopt(handle)
    file=open(path,'w')
    try: fcntl.flock(file,fcntl.LOCK_EX|fcntl.LOCK_NB)
    except BlockingIOError:
        file.close()
        return None
    return file

def adopt(number):
    """The lock that a parent handed over."""
    if not WINDOWS: return os.fdopen(number,'w')
    os.set_handle_inheritable(number,False)
    return os.fdopen(msvcrt.open_osfhandle(number,os.O_RDWR),'r+')

# Programs that keep running

def detach(args,held,log,env,**more):
    """Start a program that outlives this one, and give it the lock. Its last argument tells it which one."""
    quiet={'stdin':subprocess.DEVNULL,'stdout':log,'stderr':log,**more}
    if not WINDOWS:
        return subprocess.Popen([*args,str(held.fileno())],env=env,pass_fds=[held.fileno()],start_new_session=True,**quiet)
    handle=msvcrt.get_osfhandle(held.fileno())
    os.set_handle_inheritable(handle,True)
    # python.exe of a virtual environment only starts the real one and would keep the lock beside it.
    if args[0]==PYTHON!=sys._base_executable: args,env=[sys._base_executable,*args[1:]],{**env,'__PYVENV_LAUNCHER__':PYTHON}
    # An agent may end all that it started. The render leaves that group where the system allows it.
    for flags in (subprocess.CREATE_BREAKAWAY_FROM_JOB,0):
        try: return subprocess.Popen([*args,str(handle)],env=env,startupinfo=subprocess.STARTUPINFO(lpAttributeList={'handle_list':[handle]}),
                                     creationflags=subprocess.CREATE_NO_WINDOW|subprocess.CREATE_NEW_PROCESS_GROUP|flags,**quiet)
        except PermissionError:
            if not flags: raise

def converse(args):
    """Start Chrome with --remote-debugging-pipe. Returns the process, the end to write to, and a Reader for its answers."""
    ends=[*os.pipe(),*os.pipe()]
    quiet=dict.fromkeys(('stdin','stdout','stderr'),subprocess.DEVNULL)
    if WINDOWS:
        theirs,ours,back,answer=ends
        handles=[msvcrt.get_osfhandle(end) for end in (theirs,answer)]
        for handle in handles: os.set_handle_inheritable(handle,True)
        start=lambda:subprocess.Popen([*args,'--remote-debugging-io-pipes={},{}'.format(*handles)],
                                      startupinfo=subprocess.STARTUPINFO(lpAttributeList={'handle_list':handles}),**QUIET,**quiet)
    else:
        # The shell hands them over as 3 and 4, where Chrome expects them, so none of ours may already be 3 or 4.
        high=[fcntl.fcntl(end,fcntl.F_DUPFD_CLOEXEC,10) for end in ends]
        for end in ends: os.close(end)
        theirs,ours,back,answer=high
        start=lambda:subprocess.Popen(['/bin/sh','-c',f'exec "$0" "$@" 3<&{theirs} 4>&{answer}',*args],pass_fds=[theirs,answer],start_new_session=True,**quiet)
    try: process=start()
    finally:
        os.close(theirs)
        os.close(answer)
    return process,ours,Reader(os.fdopen(back,'rb',0))

def end(process):
    """End a program and its helpers at once."""
    if WINDOWS: subprocess.run(['taskkill','/F','/T','/PID',str(process.pid)],**dict.fromkeys(('stdin','stdout','stderr'),subprocess.DEVNULL),**QUIET)
    else:
        try: os.killpg(process.pid,signal.SIGKILL)
        except (ProcessLookupError,PermissionError): pass
    process.kill()
    process.wait()

class Reader:
    """Reads a pipe in the background, because Windows cannot wait for a pipe with a time limit. It closes the pipe at its end."""
    def __init__(self,stream):
        self.waiting=queue.SimpleQueue()
        threading.Thread(target=self.fill,args=(stream,self.waiting),daemon=True).start()

    @staticmethod
    def fill(stream,waiting):
        with stream:
            while True:
                try: data=os.read(stream.fileno(),1<<20)
                except OSError: data=b''
                waiting.put(data)
                if not data: return

    def get(self,deadline):
        """The next bytes, nothing once the program has ended, or None when the time is up."""
        try: data=self.waiting.get(timeout=max(0,deadline-time.monotonic()))
        except queue.Empty: return None
        if not data: self.waiting.put(data)
        return data

def feed(stream,data=None):
    """Write to a program, or without data close the pipe. BrokenPipeError always means that it has ended."""
    try:
        if data is None: stream.close()
        elif isinstance(stream,int): return os.write(stream,data)
        else:
            stream.write(data)
            stream.flush()
    except OSError as error:
        if WINDOWS and error.errno==errno.EINVAL: raise BrokenPipeError from None
        raise
