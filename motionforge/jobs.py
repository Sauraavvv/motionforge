"""Local render queue. One worker drains it in its own process, so a render outlives the client that asked for it."""
from contextlib import contextmanager
import fcntl
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import traceback
import uuid
from . import audio,cache,core,engines,export
from .cache import BACKEND,digest
from .core import database,folder,read

ATTEMPTS=3
ENGINE=digest(BACKEND,*(Path(module.__file__).read_text() for module in (export,audio,cache,core)))

def source():
    """Everything this package is made of right now, to notice an edit while a worker is running."""
    return digest(*(path.read_text() for path in sorted(Path(__file__).parent.glob('*.py'))))

LOADED=source()

class Cancelled(Exception):
    pass

def submit(rev,start=0,end=None):
    """Queue a frozen revision. An identical request returns the job that is already queued, running or done."""
    doc=read(rev)
    end=doc.frames if end is None else end
    target=export.output(doc,start,end)
    export.ffmpeg()
    core.save(doc)  # Checks that every asset is still here, before the job is accepted.
    key=digest(ENGINE,rev,start,end,*engines.backend(doc,start,end))
    with database() as db:
        rows=db.execute("SELECT id,status FROM jobs WHERE key=? AND status IN ('queued','running','succeeded') "
                        'ORDER BY rowid DESC',(key,)).fetchall()
        job=next((row['id'] for row in rows if row['status']!='succeeded' or target.is_file()),None)
        if not job:
            job=uuid.uuid4().hex[:12]
            db.execute('INSERT INTO jobs(id,key,revision,first,stop,output) VALUES(?,?,?,?,?,?)',
                       (job,key,rev,start,end,str(target)))
    return status(job)

def status(job):
    """Report a job. Asking about unfinished work also restarts a worker that died."""
    row=find(job)
    if row['status'] in ('queued','running'):
        wake()
        row=find(job)
    clock=(row['finished'] or time.time())-row['started'] if row['started'] else 0
    return {'job':job,'revision':row['revision'],'start':row['first'],'end':row['stop'],'status':row['status'],
            'done':row['done'],'total':row['stop']-row['first'],'reused':row['reused'],
            'passes_rendered':row['passes'],'seconds':round(clock,1),
            'output':row['output'] if row['status']=='succeeded' else None,'error':row['error']}

def find(job):
    with database() as db:
        row=db.execute('SELECT * FROM jobs WHERE id=?',(job,)).fetchone()
    if not row:
        raise ValueError(f'No job {job}')
    return row

def cancel(job):
    """Stop a queued or running job. The worker notices before its next frame. A finished job stays finished."""
    with database() as db:
        finish(db,job,'cancelled',states="'queued','running'")
    return status(job)

def finish(db,job,state,error=None,states="'running'"):
    return db.execute(f'UPDATE jobs SET status=?,finished=?,error=? WHERE id=? AND status IN ({states})',
                      (state,time.time(),error,job)).rowcount

@contextmanager
def slot(inherited=None):
    """Yield whether this process now owns the only worker slot. The system releases it if the process dies."""
    with open(folder('')/'worker.lock','w') if inherited is None else os.fdopen(inherited,'w') as handle:
        try:
            fcntl.flock(handle,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:
            yield None
        else:
            yield handle

workers=[]

def wake():
    """Start a detached worker unless one owns the slot. The lock is taken here and handed over, so polling
    during startup cannot start a second one. Output goes to a log because stdout may carry MCP."""
    with slot() as handle, open(folder('')/'worker.log','ab') as log:
        if not handle:
            return
        with database() as db:
            # A worker clears this count when it starts, so the limit means that none can, such as after a bad edit.
            db.execute("UPDATE jobs SET status='failed',finished=?,error=? "
                       "WHERE status IN ('queued','running') AND starts>=?",
                       (time.time(),f'The render worker cannot start. See {log.name}',ATTEMPTS))
            if not db.execute("UPDATE jobs SET starts=starts+1 WHERE status IN ('queued','running')").rowcount:
                return
        workers[:]=[old for old in workers if old.poll() is None]
        workers.append(subprocess.Popen(
            [sys.executable,'-m','motionforge','worker','--slot',str(handle.fileno())],
            cwd=core.ROOT,env={**os.environ,'MOTIONFORGE_WORKSPACE':str(core.STORE)},
            pass_fds=[handle.fileno()],start_new_session=True,stdin=subprocess.DEVNULL,stdout=log,stderr=log))

def work(inherited=None):
    """Drain the queue and exit. The loop looks again after release, so a job submitted during exit is not lost.
    A worker that outlived an edit to the code hands the remaining jobs to a fresh one."""
    while inherited is not None or waiting():
        with slot(inherited) as mine:
            inherited=None
            if not mine:
                return
            recover()
            while source()==LOADED and (job:=claim()):
                run(job)
        if source()!=LOADED:
            return wake()

def waiting():
    with database() as db:
        return db.execute("SELECT 1 FROM jobs WHERE status IN ('queued','running')").fetchone()

def recover():
    """The slot is ours, so a job still marked running lost its worker. Cached frames make the retry a resume."""
    for draft in folder('renders').glob('job-*'):
        shutil.rmtree(draft,ignore_errors=True)
    with database() as db:
        db.execute("UPDATE jobs SET status='failed',finished=?,error=? WHERE status='running' AND attempts>=?",
                   (time.time(),f'The worker stopped {ATTEMPTS} times during this job. See worker.log',ATTEMPTS))
        db.execute("UPDATE jobs SET status='queued',starts=0 WHERE status IN ('queued','running')")

def claim():
    with database() as db:
        rows=db.execute("UPDATE jobs SET status='running',attempts=attempts+1,started=?,done=0,reused=0,passes=0 WHERE rowid="
                        "(SELECT rowid FROM jobs WHERE status='queued' ORDER BY rowid LIMIT 1) RETURNING *",
                        (time.time(),)).fetchall()
    return rows[0] if rows else None

def run(job):
    def tick(done,reused,passes):
        with database() as db:
            if not db.execute("UPDATE jobs SET done=?,reused=reused+?,passes=? WHERE id=? AND status='running'",
                              (done,reused,passes,job['id'])).rowcount:
                raise Cancelled
    try:
        with tempfile.TemporaryDirectory(dir=folder('renders'),prefix='job-') as tmp:
            draft=Path(tmp)/'draft.mp4'
            export.encode(read(job['revision']),job['first'],job['stop'],draft,tick)
            with database() as db:
                # One transaction decides and publishes, so a cancel lands before it or after it.
                if finish(db,job['id'],'succeeded'):
                    os.replace(draft,job['output'])
    except Cancelled:
        pass
    except Exception as error:
        traceback.print_exc()
        with database() as db:
            finish(db,job['id'],'failed',str(error))
