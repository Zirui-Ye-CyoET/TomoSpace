"""Interactive single-user launcher inside a JupyterLab terminal."""
import os
import sys
from pathlib import Path
from urllib.parse import urlsplit

def main():
    if sys.version_info<(3,8):
        raise SystemExit('Python 3.8 or newer required.')
    for var in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS'):
        os.environ[var]='1'
    try:
        import numpy
    except ImportError:
        raise SystemExit('NumPy missing. Choose a Python environment with NumPy.')
    data=Path(os.environ['DATA']).expanduser() if os.environ.get('DATA') else None
    work=Path(os.environ.get('WORK',str(Path.home()/'tomospace-work'))).expanduser()
    print('TomoSpace 0.2.7 | CPU stream | NumPy',numpy.__version__)
    print('Data:',data or 'Select a directory','\nWork:',work)
    if not data or not data.is_dir():
        data=Path(input('Enter the mounted MRC directory: ').strip()).expanduser()
    if not data.is_absolute() or not data.is_dir() or not os.access(data,os.R_OK|os.X_OK):
        raise SystemExit('Data directory unavailable. Check the shared storage mount.')
    print('Paste the external JupyterLab URL ending in /lab, without token, query or fragment.')
    base=input('JupyterLab URL: ').strip()
    url=urlsplit(base)
    if url.query or url.fragment or url.username or not url.hostname or url.scheme not in ('https','http'):
        raise SystemExit('Invalid URL. Do not include credentials.')
    if url.scheme!='https' and url.hostname not in ('localhost','127.0.0.1'):
        raise SystemExit('Use the HTTPS address of your JupyterLab.')
    if not url.path.rstrip('/').endswith('/lab'):
        raise SystemExit('Use the URL ending in /lab. For a custom base use TomoSpace_HPC.py --jupyter-base.')
    import TomoSpace_HPC
    sys.argv=['TomoSpace_HPC.py','--stream','--data-root',str(data),'--work-root',str(work),'--jupyter-base',base]
    TomoSpace_HPC.main()

if __name__=='__main__':
    main()
