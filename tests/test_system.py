"""The parts that work differently on Windows and on a Mac. Both have to pass the same tests."""
from pathlib import Path
import os
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from motionforge import core,system

HOLD='import sys,time\nfrom motionforge import system\nheld=system.adopt(int(sys.argv[1]))\nsys.stdin.read()\ntime.sleep(float({0}))\n'

class SystemTests(unittest.TestCase):
    def setUp(self):
        room=tempfile.TemporaryDirectory()
        self.addCleanup(room.cleanup)
        self.room=Path(room.name)

    def test_a_lock_belongs_to_one_and_can_be_handed_over(self):
        path=self.room/'worker.lock'
        mine=system.lock(path)
        self.assertIsNone(system.lock(path))
        with open(self.room/'log','wb') as log:
            child=system.detach([sys.executable,'-c',HOLD.format(1.5)],mine,log,{**os.environ},cwd=core.ROOT)
        mine.close()
        self.assertIsNone(system.lock(path),(self.room/'log').read_text())  # The child has it, although we let go.
        self.assertEqual(child.wait(timeout=30),0,(self.room/'log').read_text())
        with system.lock(path) as again: self.assertIsNotNone(again)

    def test_a_lock_ends_with_its_owner(self):
        path=self.room/'worker.lock'
        mine=system.lock(path)
        with open(self.room/'log','wb') as log: child=system.detach([sys.executable,'-c',HOLD.format(60)],mine,log,{**os.environ},cwd=core.ROOT)
        mine.close()
        child.kill()
        child.wait()
        with system.lock(path) as again: self.assertIsNotNone(again)

    def test_a_file_can_be_replaced_while_somebody_reads_it(self):
        old,new=self.room/'old',self.room/'new'
        old.write_bytes(b'old')
        new.write_bytes(b'new')
        reader=open(old,'rb')
        threading.Timer(.3,reader.close).start()
        system.replace(new,old)
        self.assertEqual(old.read_bytes(),b'new')

    def test_reading_has_a_time_limit_and_an_end(self):
        code='import sys,time;sys.stdout.write("one");sys.stdout.flush();time.sleep(.8);sys.stdout.write("two")'
        child=subprocess.Popen([sys.executable,'-c',code],stdout=subprocess.PIPE,**system.QUIET)
        reader,long=system.Reader(child.stdout),time.monotonic()+20
        self.assertEqual(reader.get(long),b'one')
        self.assertIsNone(reader.get(time.monotonic()+.1))
        self.assertEqual([reader.get(long) for _ in range(3)],[b'two',b'',b''])
        child.wait()

    def test_writing_to_a_program_that_ended_is_a_broken_pipe(self):
        child=subprocess.Popen([sys.executable,'-c','pass'],stdin=subprocess.PIPE,**system.QUIET)
        child.wait()
        with self.assertRaises(BrokenPipeError): system.feed(child.stdin,b'x'*(1<<20))
        try: system.feed(child.stdin)
        except BrokenPipeError: pass

if __name__=='__main__': unittest.main()
