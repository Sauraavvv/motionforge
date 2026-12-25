"""Run every test file, a few at a time. Prints one line for each, and everything about those that failed."""
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import subprocess
import sys

HOME=Path(__file__).resolve().parents[1]

def one(path):
    done=subprocess.run([sys.executable,'-m','unittest','discover','-s','tests','-p',path.name],cwd=HOME,capture_output=True,encoding='utf-8',errors='replace',
                        env={**os.environ,'PYTHONIOENCODING':'utf-8'})
    print(path.name,'|',*[line for line in done.stderr.splitlines() if line.startswith(('Ran ','OK','FAILED'))],flush=True)
    return done.returncode,path.name,done.stderr

if __name__=='__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    with ThreadPoolExecutor(3) as lanes: results=list(lanes.map(one,sorted((HOME/'tests').glob('test_*.py'))))
    bad=[result for result in results if result[0]]
    for _,name,said in bad: print(f'\n===== {name}\n{said[-9000:]}')
    sys.exit(bool(bad))
