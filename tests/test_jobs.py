from pathlib import Path
import json
import shutil
import subprocess
import tempfile
import time
import unittest
from unittest import mock
from motionforge import cache,core,export,jobs
from motionforge.core import example,read,save
from motionforge.render import frame

class Workspace(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        store=mock.patch.object(core,'STORE',Path(tmp.name))
        store.start()
        self.addCleanup(store.stop)
        self.rev=save(example())

class CacheTests(Workspace):
    def files(self):
        return list(core.folder('cache').iterdir())

    def test_reuse_follows_pixels(self):
        doc=example()
        data,reused=cache.cached(doc,46)
        self.assertEqual((data,reused),(frame(doc,46).tobytes(),False))
        self.assertEqual(cache.cached(doc,46),(data,True))
        late=doc.model_copy(deep=True)
        late.layers[4].tracks['yaw'].insert(1,core.Key(frame=100,value=62.5))
        late.layers[4].id='renamed'
        late.layers[4].tracks['yaw'][0].ease='linear'
        self.assertFalse(cache.cached(late,120)[1])
        late.layers[4].tracks=doc.layers[4].tracks
        self.assertTrue(cache.cached(late,46)[1])
        late.layers[4].color='#0088AA'
        self.assertFalse(cache.cached(late,46)[1])

    def test_damaged_file_is_rendered_again(self):
        data,_=cache.cached(example(),3)
        path,=self.files()
        path.write_bytes(path.read_bytes()[:500])
        self.assertEqual(cache.cached(example(),3),(data,False))
        self.assertEqual(cache.cached(example(),3),(data,True))

    def test_trim_drops_the_least_recently_used(self):
        for i in (0,1,2): cache.cached(example(),i)
        for path in self.files(): core.os.utime(path,(1,1))
        cache.cached(example(),1)
        keep=max(path.stat().st_size for path in self.files())
        with mock.patch.object(cache,'LIMIT',keep): cache.trim()
        self.assertEqual(len(self.files()),1)
        self.assertTrue(cache.cached(example(),1)[1])

@unittest.skipUnless(shutil.which('ffmpeg'),'needs FFmpeg')
class QueueTests(Workspace):
    """These run the worker loop in this process, so every step is deterministic."""
    def setUp(self):
        super().setUp()
        wake=mock.patch.object(jobs,'wake')
        wake.start()
        self.addCleanup(wake.stop)

    def renders(self):
        return sorted(path.name for path in core.folder('renders').iterdir())

    def test_render_a_range(self):
        job=jobs.submit(self.rev,40,46)
        self.assertEqual((job['status'],job['total'],job['output']),('queued',6,None))
        self.assertEqual(jobs.submit(self.rev,40,46)['job'],job['job'])
        jobs.work()
        done=jobs.status(job['job'])
        self.assertEqual((done['status'],done['done'],done['error']),('succeeded',6,None))
        self.assertEqual(self.renders(),[f'{self.rev}-40-46.mp4'])
        info=json.loads(subprocess.run(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',done['output']],
                                       capture_output=True,check=True).stdout)['streams'][0]
        self.assertEqual((info['nb_read_frames'],info['r_frame_rate'],info['width'],info['color_space']),('6','24/1',1280,'bt709'))
        self.assertEqual(jobs.submit(self.rev,40,46)['job'],job['job'])
        Path(done['output']).unlink()
        self.assertNotEqual(jobs.submit(self.rev,40,46)['job'],job['job'])

    def test_exported_color_survives_an_hd_player(self):
        scene=example().model_dump()
        scene['layers']=[{'id':'fill','kind':'disc','color':'#F04A28','tracks':{'x':[{'frame':0,'value':640}],
                          'y':[{'frame':0,'value':360}],'scale':[{'frame':0,'value':3}]}}]
        movie=export.movie(core.Scene.model_validate({**scene,'frames':1}))
        raw=subprocess.run(['ffmpeg','-v','error','-i',movie,'-vf','scale=in_color_matrix=bt709:out_range=pc,format=rgb24',
                            '-f','rawvideo','pipe:1'],capture_output=True,check=True).stdout
        middle=raw[(360*1280+640)*3:][:3]
        for got,want in zip(middle,(0xF0,0x4A,0x28)): self.assertAlmostEqual(got,want,delta=3)

    def test_bad_requests_never_enter_the_queue(self):
        for start,end in [(-1,5),(5,5),(0,145)]:
            with self.assertRaises(ValueError): jobs.submit(self.rev,start,end)
        with mock.patch.object(export,'RESERVE',1<<60), self.assertRaisesRegex(RuntimeError,'disk'): jobs.submit(self.rev)
        with self.assertRaises(ValueError): jobs.status('missing')
        self.assertIsNone(jobs.waiting())

    def test_failure_keeps_the_previous_output(self):
        target=Path(export.output(read(self.rev),0,4))
        target.write_bytes(b'previous')
        job=jobs.submit(self.rev,0,4)['job']
        with mock.patch.object(export,'COLOR','not_a_filter'), mock.patch('traceback.print_exc'): jobs.work()
        report=jobs.status(job)
        self.assertEqual((report['status'],report['output']),('failed',None))
        self.assertIn('not_a_filter',report['error'])
        self.assertEqual((target.read_bytes(),self.renders()),(b'previous',[target.name]))

    def test_cancel_after_the_last_frame_still_wins(self):
        encode=export.encode
        def cancelled_late(*args):
            encode(*args)
            jobs.cancel(job)
        target=Path(export.output(read(self.rev),0,2))
        target.write_bytes(b'previous')
        job=jobs.submit(self.rev,0,2)['job']
        with mock.patch.object(export,'encode',cancelled_late): jobs.work()
        self.assertEqual((jobs.status(job)['status'],target.read_bytes()),('cancelled',b'previous'))
        self.assertEqual(jobs.cancel(job)['status'],'cancelled')

    def test_queued_job_can_be_cancelled(self):
        first,second=(jobs.submit(self.rev,i,i+1)['job'] for i in (0,1))
        jobs.cancel(first)
        jobs.work()
        self.assertEqual([jobs.status(job)['status'] for job in (first,second)],['cancelled','succeeded'])
        self.assertEqual(jobs.cancel(second)['status'],'succeeded')

    def test_one_worker_at_a_time(self):
        job=jobs.submit(self.rev,0,1)['job']
        with jobs.slot() as mine:
            self.assertTrue(mine)
            jobs.work()
            self.assertEqual(jobs.status(job)['status'],'queued')
        jobs.work()
        self.assertEqual(jobs.status(job)['status'],'succeeded')

    def test_a_worker_with_old_code_hands_over(self):
        first,second=(jobs.submit(self.rev,i,i+1)['job'] for i in (0,1))
        run=jobs.run
        def edit_meanwhile(job):
            run(job)
            stale.start()
        stale=mock.patch.object(jobs,'source',return_value='edited')
        self.addCleanup(stale.stop)
        jobs.wake.reset_mock()
        with mock.patch.object(jobs,'run',edit_meanwhile): jobs.work()
        self.assertEqual([jobs.find(job)['status'] for job in (first,second)],['succeeded','queued'])
        jobs.wake.assert_called_once()

    def test_repeated_crashes_give_up(self):
        job=jobs.submit(self.rev,0,1)['job']
        with core.database() as db: db.execute("UPDATE jobs SET status='running',attempts=?",(jobs.ATTEMPTS,))
        jobs.work()
        self.assertEqual(jobs.status(job)['status'],'failed')

@unittest.skipUnless(shutil.which('ffmpeg'),'needs FFmpeg')
class WorkerTests(Workspace):
    """These start the real detached worker and stop only that process."""
    def setUp(self):
        super().setUp()
        self.addCleanup(self.settle)

    def settle(self):
        for worker in jobs.workers: worker.wait(timeout=30)

    def until(self,job,check):
        deadline=time.monotonic()+45
        while not check(report:=jobs.status(job)):
            self.assertLess(time.monotonic(),deadline,report)
            time.sleep(.05)
        return report

    def test_cancelling_keeps_the_previous_output(self):
        first=self.until(jobs.submit(self.rev,0,6)['job'],lambda r:r['status']=='succeeded')
        kept=Path(first['output']).read_bytes()
        edited=example()
        edited.layers[4].color='#0088AA'
        job=jobs.submit(save(edited))['job']
        self.until(job,lambda r:r['done']>=3)
        self.assertEqual(jobs.cancel(job)['status'],'cancelled')
        self.settle()
        report=jobs.status(job)
        self.assertEqual((report['status'],report['output']),('cancelled',None))
        self.assertLess(report['done'],report['total'])
        self.assertEqual(Path(first['output']).read_bytes(),kept)
        self.assertEqual([path.name for path in core.folder('renders').iterdir()],[Path(first['output']).name])

    def test_polling_during_startup_starts_one_worker(self):
        with mock.patch.object(subprocess,'Popen',wraps=subprocess.Popen) as popen:
            job=jobs.submit(self.rev,0,2)['job']
            for _ in range(10): jobs.status(job)
            self.until(job,lambda r:r['status']=='succeeded')
        self.assertEqual(popen.call_count,1)

    def test_worker_that_cannot_start_is_reported(self):
        with mock.patch.object(jobs.sys,'executable',shutil.which('false') or shutil.which('where')):
            job=jobs.submit(self.rev,0,2)['job']
            for _ in range(jobs.ATTEMPTS):
                self.settle()
                report=jobs.status(job)
        self.assertEqual(report['status'],'failed')
        self.assertIn('worker.log',report['error'])
        self.settle()
        self.until(jobs.submit(self.rev,0,2)['job'],lambda r:r['status']=='succeeded')

    def test_killed_worker_resumes(self):
        job=jobs.submit(self.rev,0,40)['job']
        self.until(job,lambda r:r['done']>=8)
        jobs.workers[-1].kill()
        jobs.workers[-1].wait()
        report=self.until(job,lambda r:r['status'] not in ('queued','running'))
        self.assertEqual((report['status'],report['done'],report['error']),('succeeded',40,None))
        self.assertGreaterEqual(report['reused'],8)
        self.settle()
        self.assertEqual([path.name for path in core.folder('renders').iterdir()],[f'{self.rev}-0-40.mp4'])
