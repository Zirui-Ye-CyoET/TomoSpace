"""Session-local signed voxel-center EDT for authorized MRC inputs."""
from collections import OrderedDict
import os
import struct
import threading
import numpy as np
import library_store as lib
from volume_source import open_volume

_LOCK = threading.Lock()
_CACHE = OrderedDict()
_BUDGET = 5 * 1024**3
_MISMATCH = 'Grid mismatch. Calibrate the mask in Segment before filtering.'


def _header(f, spacing):
    f.seek(0)
    h = f.read(1024)
    endian = '>' if h[212] == 17 else '<'
    axes = struct.unpack_from(endian+'3i', h, 64)
    if not any(axes):
        axes = (1, 2, 3)
    origin = struct.unpack_from(endian+'3f', h, 196)
    if not any(origin):
        start = struct.unpack_from(endian+'3i', h, 16)
        origin = [start[axes.index(i+1)] * spacing[i] for i in range(3)]
    return origin


def signed_field(volume, spacing):
    try:
        from scipy.ndimage import distance_transform_edt
    except ImportError as exc:
        raise ValueError('Install python3-scipy in the launcher environment.') from exc
    if not all(np.isfinite(plane).all() for plane in volume):
        raise ValueError('Non-finite mask values')
    mask = volume != 0
    if not mask.any() or mask.all():
        raise ValueError('Mask needs both foreground and background.')
    dist = distance_transform_edt(~mask, sampling=spacing[::-1])
    dist -= distance_transform_edt(mask, sampling=spacing[::-1])
    return dist


def _available():
    limits = []
    try:
        with open('/proc/meminfo') as f:
            limits.append(next(int(line.split()[1])*1024 for line in f if line.startswith('MemAvailable:')))
    except (OSError, StopIteration):
        pass
    try:
        with open('/sys/fs/cgroup/memory.max') as cap, open('/sys/fs/cgroup/memory.current') as used:
            limits.append(int(cap.read())-int(used.read()))
    except (OSError, ValueError):
        pass
    return min(limits, default=8*1024**3)


def query(server, body):
    from remote import layout
    pts = np.asarray(body['xyz'], dtype=float)
    step = np.asarray(body['spacing'], dtype=float)
    if (pts.ndim != 2 or pts.shape[1]!=3 or not 1<=len(pts)<=8192 or
            not np.isfinite(pts).all() or step.shape!=(3,) or not np.isfinite(step).all() or (step<=0).any()):
        raise ValueError('Expected finite XYZ points and calibrated spacing')
    with _LOCK, open_volume(server,body['source']) as (src,si,sv), open_volume(server,body['index']) as (f,mi,mv):
        if body['stamp']!=lib.stamp(mi) or body['sourceStamp']!=lib.stamp(si):
            raise ValueError('Files changed. Reopen the data.')
        shape,dtype,start,perm=layout(f)
        layout(src)
        a,original,_=lib.mask_grid(lib.input_path(server,body['source']),body['sourceStamp'])
        b,disk,_=lib.mask_grid(lib.input_path(server,body['index']),body['stamp'])
        override=body.get('override')
        calibrated=(isinstance(override,dict) and override.get('order')==list(a[1])
                    and override.get('shape')==[shape[j] for j in reversed(perm)]
                    and np.allclose(override['disk'],disk,atol=.001,rtol=0)
                    and np.allclose(override['spacing'],step,atol=.001,rtol=0))
        if (a!=b or not np.allclose(step,original,atol=.001,rtol=0)
                or not (calibrated or np.allclose(step,disk,atol=.001,rtol=0))
                or not np.allclose(_header(f,step),_header(src,step),atol=.0001,rtol=0)):
            raise ValueError(_MISMATCH)
        dims = [shape[j] for j in reversed(perm)]
        if (pts<-.5).any() or (pts>=np.array(dims)-.5).any():
            raise ValueError('Point outside mask')
        key=(str(f.name),mi.st_mtime_ns,mi.st_ctime_ns,mv,tuple(step),tuple(perm))
        field=_CACHE.get(key)
        if field is None:
            size=int(np.prod(shape))
            if size*8>_BUDGET:
                raise ValueError('Mask exceeds the 5 GiB field budget')
            while _CACHE and sum(x.nbytes for x in _CACHE.values())+size*8>_BUDGET:
                _CACHE.popitem(last=False)
            if size*90>_available():
                raise ValueError('Insufficient memory for full 3D EDT. Free memory and retry.')
            try:
                raw=np.memmap(f,dtype=dtype,mode='r',offset=start,shape=shape)
                field=signed_field(raw.transpose(perm),step)
            except MemoryError as exc:
                raise ValueError('Insufficient memory for mask distances') from exc
        if mv!=lib.identity(os.fstat(f.fileno())) or sv!=lib.identity(os.fstat(src.fileno())):
            raise ValueError('Files changed during mask query')
        _CACHE[key]=field
        _CACHE.move_to_end(key)
        idx=np.floor(pts+.5).astype(np.intp)
        return [dict(dist_to_mask_A=float(d),inside_mask=bool(d<0)) for d in field[tuple(idx[:,::-1].T)]]
