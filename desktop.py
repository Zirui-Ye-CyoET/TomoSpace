"""Start the personal workspace with the active interpreter. No SSH or system install."""
import sys, subprocess, os, runpy
from pathlib import Path

APP=Path(__file__).resolve().parent
if sys.version_info < (3,9):
    raise SystemExit("TomoSpace needs Python 3.9+ (recommended: 64-bit 3.11 or 3.12).")

def start():
    # Do not modify a user's base environment when the optional installer is used.
    if '--classic' not in sys.argv:
        try:
            import numpy
        except ImportError:
            venv=Path(os.environ.get('LOCALAPPDATA',Path.home()))/'TomoSpace'/'python-053'
            py=venv/('Scripts/python.exe' if os.name=='nt' else 'bin/python')
            if not py.is_file() or subprocess.call([str(py),'-c','import numpy'])!=0:
                if input('Install NumPy in an isolated personal Python environment? [y/N] ').strip().lower() not in ('y','yes'):
                    sys.argv.append('--classic')
                else:
                    subprocess.check_call([sys.executable,'-m','venv',str(venv)])
                    subprocess.check_call([str(py),'-m','pip','install','--only-binary=:all:','numpy>=1.23,<3'])
            if '--classic' not in sys.argv:
                raise SystemExit(subprocess.call([str(py),str(APP/'tomospace'),*sys.argv[1:]]))
    runpy.run_path(str(APP/'tomospace'),run_name='__main__')

if __name__=='__main__':start()
