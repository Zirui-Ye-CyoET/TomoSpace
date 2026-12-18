"""One identity and authorization check for header, region, slice and full reads."""
from contextlib import contextmanager
import os
import library_store as lib

@contextmanager
def open_volume(server,index):
    source=lib.input_path(server,index)
    if lib.read_path(server,index)!=source:raise ValueError('Link no longer matches source')
    with source.open('rb') as f:
        info=os.fstat(f.fileno())
        version=lib.identity(info)
        if hasattr(server,'library_identity'):server.library_identity[index]=version
        yield f,info,version

def metadata(server,index):
    with open_volume(server,index) as (f,info,version):
        return {'index':index,'size':info.st_size,'version':version}

class CpuBackend:
    name='NumPy CPU'
    def __init__(self,renderer):
        self.render=renderer
