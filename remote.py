"""Bounded, read-only slice service for launcher-authorized MRC files."""
from contextlib import contextmanager, nullcontext
import heapq, itertools
import json, os, struct, threading, time, sqlite3
from collections import OrderedDict
from pathlib import Path
import numpy as np
import library_store as lib
import volume_source, cinema

def layout(f):
    f.seek(0)
    h=f.read(1024)
    if len(h)!=1024: raise ValueError("Short MRC header")
    for e in ('>','<') if h[212:214]==b'\x11\x11' else ('<','>'):
        x,y,z,mode=struct.unpack_from(e+'4i',h)
        if not all(0<n<=65536 for n in (x,y,z)) or mode not in (0,1,2,6,12):continue
        order=struct.unpack_from(e+'3i',h,64)
        if order==(0,0,0):order=(1,2,3)
        if sorted(order)!=[1,2,3]: continue
        dtype=np.dtype(e+{0:'i1',1:'i2',2:'f4',6:'u2',12:'f2'}[mode])
        start=1024+struct.unpack_from(e+'i',h,92)[0]
        if start<1024 or start+x*y*z*dtype.itemsize>os.fstat(f.fileno()).st_size:continue
        if mode==0 and struct.unpack_from(e+'i',h,152)[0]==1146047817 and not struct.unpack_from(e+'i',h,156)[0]&1:
            dtype=np.dtype('u1')
        return (z,y,x),dtype,start,tuple(order[::-1].index(i) for i in (3,2,1))
    raise ValueError("Unsupported or incomplete MRC")


def texture_tile(raw, lay, body):
    """Bounded XYZ display bricks. Never build a second full volume."""
    grid=raw.transpose(lay[3])
    box=body['tile']
    fmt=body.get('encoding','r8')
    if (not isinstance(box,list) or len(box)!=6 or any(type(x)!=int for x in box)
            or not all(0<=a<b<=n for a,b,n in zip(box,box[3:],grid.shape[::-1]))
            or fmt not in ('r8','f16','mask')):
        raise ValueError('Invalid texture brick')
    x,y,z,X,Y,Z=box
    if (X-x)*(Y-y)*(Z-z)>8388608:
        raise ValueError('Texture brick exceeds 8 M voxels')
    v=grid[z:Z,y:Y,x:X]
    if fmt=='mask':
        out=np.asarray(np.isfinite(v)&(v>0),dtype='u1')*255
    else:
        low,high=cinema.limits(grid)
        with np.errstate(all='ignore'):
            a=(v.astype('f4')-low)/(high-low)
            if fmt=='f16':
                out=np.where(np.isfinite(a),np.clip(a,-65000,65000),-65504).astype('<f2')
            else:
                out=np.where(np.isfinite(a),np.rint(np.clip(a,0,1)*254)+1,0).astype('u1')
    return dict(tile=box,shape=list(grid.shape[::-1]),encoding=fmt),out.tobytes()


def motion_texture(raw, lay, mask=None, budget=24):
    """Bounded, display-only R8 texture. Reserve zero for missing density."""
    a=raw.transpose(lay[3])
    if mask is not None and mask.shape!=a.shape:
        raise ValueError('Mask must match the full XYZ dimensions.')
    if max(a.shape)>16384 or a.size>2**31:
        raise ValueError('Volume exceeds interactive limits')
    low,high=cinema.limits(a)
    if budget not in (24,64,128,512):raise ValueError('Invalid texture budget')
    scale=min(1.,(384 if budget==24 else 2048)/max(a.shape),(budget*1024**2/a.size)**(1/3))
    dims=[max(1,int(n*scale)) for n in a.shape]
    zs,ys,xs=[((np.arange(k)+.5)*n/k).astype(int) for k,n in zip(dims,a.shape)]
    out=np.empty(dims,dtype='u1')
    for i,z in enumerate(zs):
        v=a[z,ys[:,None],xs].astype('f4')
        valid=np.isfinite(v)
        if mask is not None:
            valid &= mask[z,ys[:,None],xs]>0
        out[i]=np.where(valid,np.rint(np.clip((v-low)*(254/(high-low)),0,254))+1,0)
    return dict(grid=dims[::-1],shape=list(a.shape[::-1]),range=[low,high]),out.tobytes()


def review_proxy(f, mapped_raw=None, lay=None):
    """Bound XY cost, retain every Z plane. Only called for an opened view."""
    shape,dtype,start,perm=lay or layout(f)
    raw=mapped_raw if mapped_raw is not None else np.memmap(f,dtype=dtype,mode='r',shape=shape,offset=start)
    volume=raw.transpose(perm)
    nz,ny,nx=volume.shape
    scale=min(1.,128/max(nx,ny),(6*1024**2/(nx*ny*nz))**.5)
    w,h=max(1,int(nx*scale)),max(1,int(ny*scale))
    if nz>16384:raise ValueError('Too many sections')
    x=((np.arange(w)+.5)*nx/w).astype(int)
    y=((np.arange(h)+.5)*ny/h).astype(int)
    sample=volume[:,y[:,None],x].astype(np.float32)
    finite=sample.ravel()[::max(1,sample.size//160000)]
    finite=finite[np.isfinite(finite)]
    low,high=map(float,np.percentile(finite,[.1,99.9])) if finite.size else (0.,1.)
    if high<=low:low,high=low-.5,low+.5
    sample-=low
    sample*=255/(high-low)
    np.clip(sample,0,255,out=sample)
    return dict(w=w,h=h,shape=[nx,ny,nz],low=low,high=high),np.ascontiguousarray(sample,dtype='u1').tobytes()


def remembered_digest(root, path, version, result=None):
    """Reuse verification across restarts only for an unchanged Linux file."""
    if os.name!='posix':return None
    import hashlib, re, tempfile
    try:
        folder=lib.safe_dir(lib.safe_dir(root,'Project'),'.fingerprints')
        entry=folder/hashlib.sha256(os.fsencode(path)).hexdigest()
        if result is None:
            if entry.is_symlink() or not entry.is_file() or entry.stat().st_size>1024:return None
            row=json.loads(entry.read_text(encoding='ascii'))
            if row['version']!=list(version):return None
            data=row['digest']
            if all(re.fullmatch('[0-9a-f]{64}',data[k]) for k in ('hash','contentHash')):
                return {k:data[k] for k in ('hash','contentHash')}
        else:
            with tempfile.NamedTemporaryFile(dir=folder,delete=False,mode='w') as out:
                tmp=Path(out.name)
                json.dump(dict(version=version,digest=result),out)
            try:tmp.replace(entry)
            finally:tmp.unlink(missing_ok=True)
    except (OSError,ValueError,KeyError,TypeError):
        pass
    return None

def source_digest(f):
    # Match fingerprint() byte-for-byte, including the CELLA-independent digest.
    import hashlib
    normal,content=hashlib.sha256(),hashlib.sha256()
    first=True
    while True:
        buf=f.read(8*1024**2)
        if not buf:break
        h=hashlib.sha256(buf).digest()
        normal.update(h)
        if first:
            h=hashlib.sha256(buf[:40]+bytes(12)+buf[52:]).digest()
            first=False
        content.update(h)
    return dict(hash=normal.hexdigest(),contentHash=content.hexdigest())


_OBLIQUE_SLAB = _PACK8 = None
_OBLIQUE_DTYPES = {np.dtype('float32'): 0, np.dtype('int8'): 1, np.dtype('uint8'): 2, np.dtype('int16'): 3, np.dtype('uint16'): 4}
try:
    import ctypes as _ct
    _ray_so = _ct.CDLL(str(Path(__file__).with_name('ray_cpu.so')))
    _fn = getattr(_ray_so, 'oblique_project', None)
    if _fn is not None:
        _fn.argtypes = [
            _ct.c_void_p, _ct.c_int, _ct.POINTER(_ct.c_int), _ct.POINTER(_ct.c_int64), _ct.POINTER(_ct.c_double),
            _ct.c_int, _ct.c_int, _ct.c_int, _ct.c_void_p, _ct.c_int, _ct.c_int,
        ]
        _fn.restype = _ct.c_int
        _OBLIQUE_SLAB = _fn
        _PACK8 = getattr(_ray_so, 'pack_slice8', None)
        if _PACK8:
            _PACK8.argtypes=[_ct.c_void_p,_ct.c_int,_ct.c_void_p,_ct.POINTER(_ct.c_double),_ct.c_int]
            _PACK8.restype=_ct.c_int
except OSError:
    _OBLIQUE_SLAB = None


def oblique(f,body,mapped_raw=None,lay=None):
    """Request a single working plane in original XYZ voxel coordinates."""
    from leveling import sample
    w,h,count=body['w'],body['h'],body['count']
    if any(type(n)!=int for n in (w,h,count)) or not (1<=w<=1800 and 1<=h<=1800 and 1<=count<=99 and w*h*count<=16000000):
        raise ValueError('Reduce the slice depth or zoom out for native refinement')
    basis=np.asarray(body['basis'],dtype=np.float64)
    if basis.shape!=(3,4) or not np.isfinite(basis).all() or np.max(abs(basis))>1e6:
        raise ValueError('Invalid slice transform')
    shape,dtype,start,perm=lay or layout(f)
    raw=mapped_raw if mapped_raw is not None else np.memmap(f,dtype=dtype,mode='r',shape=shape,offset=start)
    v=raw.transpose(perm)
    image=np.empty((h,w),dtype=np.float32)
    projection=['Mean','Max','Min'].index(body.get('proj','Mean'))
    dt_code=_OBLIQUE_DTYPES.get(v.dtype) if (_OBLIQUE_SLAB is not None and v.dtype.isnative) else None
    used_cpp=False
    if dt_code is not None:
        nz,ny,nx=v.shape
        itemsize=v.dtype.itemsize
        if all(s % itemsize == 0 for s in v.strides):
            n_arr=(_ct.c_int * 3)(nx, ny, nz)
            s_arr=(_ct.c_int64 * 3)(v.strides[2]//itemsize, v.strides[1]//itemsize, v.strides[0]//itemsize)
            inv_arr=(_ct.c_double * 12)(*basis.ravel())
            nthreads=cinema.cpu_threads()
            rc=_OBLIQUE_SLAB(
                _ct.c_void_p(v.ctypes.data), dt_code, n_arr, s_arr, inv_arr,
                w, h, count, _ct.c_void_p(image.ctypes.data), nthreads, projection
            )
            used_cpp=(rc == 0)
    if not used_cpp:
        image.fill([0.,-np.inf,np.inf][projection])
        for j in range(0,h,96):
            out=image[j:j+96]
            weight=np.zeros_like(out)
            for k in range(count):
                a,valid=sample(v,basis,[np.arange(w)[None,:],np.arange(j,j+len(out))[:,None],k-(count-1)/2])
                if projection:
                    (np.maximum if projection==1 else np.minimum)(out,a,out=out,where=valid)
                else:out+=a
                weight+=valid
            out[weight==0]=np.nan
            if not projection:out/=np.maximum(1,weight)
    engine="OpenMP" if used_cpp else "NumPy"
    if body.get("quality")=="float" and body.get("rawOnly") is True:
        return dict(w=w,h=h,renderer=engine),image.astype("<f4",copy=False).tobytes()
    if used_cpp and _PACK8 and body.get("quality")=="display8":
        pixels=np.empty((h,w),dtype=np.uint8)
        bounds=(_ct.c_double*2)()
        if not _PACK8(image.ctypes.data,w*h,pixels.ctypes.data,bounds,nthreads):
            return dict(w=w,h=h,low=bounds[0],high=bounds[1],bits=8,renderer=engine),pixels.tobytes()
    vals=image[np.isfinite(image)]
    low,high=(float(vals.min()),float(vals.max())) if vals.size else (0.,1.)
    if high<=low:high=low+1
    q=body.get("quality")
    if q=="float":
        return dict(w=w,h=h,low=low,high=high),image.astype("<f4",copy=False).tobytes()
    valid=np.isfinite(image)
    image[~valid]=low
    if q=="display8":
        # 8-bit fast display transport, with 255 reserved for pixels outside the grid.
        pixels=np.clip(np.rint((image-low)*(254/(high-low))),0,254).astype(np.uint8)
        pixels[~valid]=255
        return dict(w=w,h=h,low=low,high=high,bits=8,renderer=engine),pixels.tobytes()
    # 16-bit display transport, with 65535 reserved for pixels outside the grid.
    pixels=np.clip(np.rint((image-low)*(65534/(high-low))),0,65534).astype('<u2')
    pixels[~valid]=65535
    return dict(w=w,h=h,low=low,high=high,bits=16),pixels.tobytes()

def section_profile(f,mapped_raw=None,lay=None):
    """Return two scalar statistics per Z section. No voxels leave the server."""
    shape,dtype,start,perm=lay or layout(f)
    raw=mapped_raw if mapped_raw is not None else np.memmap(f,dtype=dtype,mode='r',shape=shape,offset=start)
    a=raw.transpose(perm)
    z,y,x=a.shape
    dy,dx=(y+55)//56,(x+55)//56
    if z>16384:raise ValueError('Too many sections')
    out=np.empty((2,z),'<f4')
    for b in range(0,z,32):
        values=a[b:b+32,dy//2::dy,dx//2::dx].astype('f8')
        valid=np.isfinite(values)
        count=valid.sum((1,2)).clip(min=1)
        mean=np.where(valid,values,0).sum((1,2))/count
        delta=np.where(valid,values-mean[:,None,None],0)
        out[0,b:b+len(values)]=mean
        out[1,b:b+len(values)]=np.sqrt((delta**2).sum((1,2))/count)
    return dict(w=z,h=2),out.tobytes()


class Stripe:
    """Multi-segment LRU cache for the fastest file axis to avoid thrashing across volumes."""
    BLOCK=32
    def __init__(self, budget):
        self.lock=threading.Lock()
        self.budget=max(0,int(budget))
        self.blocks=OrderedDict()
        self.used=0

    def read(self,planes,version,first,last):
        if self.budget<=0 or not len(planes):
            return planes[first:last]
        plane_bytes=planes[0].nbytes
        if plane_bytes<=0:
            return planes[first:last]
        block_len=min(self.BLOCK,max(1,self.budget//plane_bytes))
        if block_len<last-first or block_len*plane_bytes>self.budget:
            return planes[first:last]
        b0=first//block_len
        b1=(last-1)//block_len
        parts=[]
        for b in range(b0,b1+1):
            start=b*block_len
            end=min(len(planes),start+block_len)
            key=(version,start,end)
            with self.lock:
                data=self.blocks.get(key)
                if data is not None:
                    self.blocks.move_to_end(key)
            if data is None:
                data=np.array(planes[start:end],order='K',copy=True)
                with self.lock:
                    if key not in self.blocks:
                        self.blocks[key]=data
                        self.used+=data.nbytes
                        while self.used>self.budget and self.blocks:
                            _,evicted=self.blocks.popitem(last=False)
                            self.used-=evicted.nbytes
                    else:
                        data=self.blocks[key]
                        self.blocks.move_to_end(key)
            lo=max(first,start)-start
            hi=min(last,end)-start
            parts.append(data[lo:hi])
        return parts[0] if len(parts)==1 else np.concatenate(parts,axis=0)


class MemmapPool:
    """Thread-safe LRU pool of open MRC file handles and numpy memmaps verified by stat identity."""
    def __init__(self, maxsize=8):
        self.maxsize=max(1,int(maxsize))
        self.lock=threading.Lock()
        self.entries=OrderedDict()

    @staticmethod
    def _close_entry(entry):
        try:
            mm=entry['raw']
            if mm is not None and getattr(mm,'_mmap',None) is not None:
                mm._mmap.close()
        except Exception:
            pass
        try:
            entry['f'].close()
        except Exception:
            pass

    @contextmanager
    def acquire(self,server,index):
        source=lib.input_path(server,index)
        if lib.read_path(server,index)!=source:
            raise ValueError('Link no longer matches source')
        st=os.stat(source)
        version=lib.identity(st)
        entry=None
        to_close=[]
        with self.lock:
            cached=self.entries.get(index)
            if cached is not None and cached['path']==source and cached['version']==version:
                self.entries.move_to_end(index)
                cached['refs']+=1
                entry=cached
            elif cached is not None:
                self.entries.pop(index)
                cached['evicted']=True
                if cached['refs']==0:
                    to_close.append(cached)
        for old in to_close:
            self._close_entry(old)
        if entry is None:
            f=source.open('rb')
            try:
                info=os.fstat(f.fileno())
                version=lib.identity(info)
                lay=layout(f)
                shape,dtype,start,_=lay
                raw=np.memmap(f,dtype=dtype,mode='r',shape=shape,offset=start)
            except Exception:
                f.close()
                raise
            entry=dict(path=source,f=f,info=info,version=version,layout=lay,raw=raw,refs=1,evicted=False)
            evicted=[]
            with self.lock:
                prev=self.entries.pop(index,None)
                if prev is not None:
                    prev['evicted']=True
                    if prev['refs']==0:evicted.append(prev)
                self.entries[index]=entry
                while len(self.entries)>self.maxsize:
                    _,old=self.entries.popitem(last=False)
                    old['evicted']=True
                    if old['refs']==0:evicted.append(old)
            for old in evicted:
                self._close_entry(old)
        if hasattr(server,'library_identity'):
            server.library_identity[index]=entry['version']
        try:
            yield entry['f'],entry['info'],entry['version'],entry['layout'],entry['raw']
        finally:
            close_now=False
            with self.lock:
                entry['refs']-=1
                if entry['evicted'] and entry['refs']==0:
                    close_now=True
            if close_now:
                self._close_entry(entry)

    def __del__(self):
        try:self.close_all()
        except Exception:pass

    def close_all(self):
        with self.lock:
            items=list(self.entries.values())
            self.entries.clear()
            to_close=[]
            for e in items:
                e['evicted']=True
                if e['refs']==0:to_close.append(e)
        for e in to_close:
            self._close_entry(e)


def render(f,body,stripe=None,version=None,mapped_raw=None,lay=None):
    shape,dtype,start,perm=lay or layout(f)
    axis=body['axis']
    a=['XY','XZ','YZ'].index(axis)
    dims=tuple(shape[i] for i in perm)
    n=dims[a]
    mid=n//2 if body['pos'] is None else int(body['pos'])
    radius=int(body['radius'])
    if not 0<=mid<n or not 0<=radius<=50:raise ValueError("Slice out of bounds")
    first,last=max(0,mid-radius),min(n,mid+radius+1)
    size=np.prod(dims,dtype=np.int64)//n
    if size>16777216 or size*(last-first)>160000000:raise ValueError("Plane or slab too large")
    raw=mapped_raw if mapped_raw is not None else np.memmap(f,dtype=dtype,mode='r',shape=shape,offset=start)
    # Avoid pulling the entire volume into the OS read-ahead cache on strided reads.
    if perm[a]==1:
        import mmap
        if hasattr(raw._mmap,'madvise'):raw._mmap.madvise(mmap.MADV_RANDOM)
    planes=np.moveaxis(raw.transpose(perm),a,0)
    slab=stripe.read(planes,version,first,last) if stripe and perm[a]==2 else planes[first:last]
    proj=body.get('proj','Mean')
    pixels=np.array(slab[0],dtype=np.float32,copy=True,order='C')
    if proj=='Min':
        for plane in slab[1:]:np.minimum(pixels,plane,out=pixels)
    elif proj=='Max':
        for plane in slab[1:]:np.maximum(pixels,plane,out=pixels)
    else:
        for plane in slab[1:]:pixels+=plane
        if last-first>1:pixels/=last-first
    depth=body['quality']
    if depth not in ('tiny','quick','display','display8','float','mask'):raise ValueError("Unknown resolution")
    height,width=pixels.shape
    step=1
    if depth in ('quick','tiny'):
        while max(pixels.shape)>(256 if depth=='tiny' else 512):
            h,w=pixels.shape
            if h%2 or w%2:pixels=np.pad(pixels,((0,h%2),(0,w%2)),mode='edge')
            pixels=(pixels[::2,::2]+pixels[1::2,::2]+pixels[::2,1::2]+pixels[1::2,1::2])*.25
            step*=2
    sample=pixels.ravel()[::max(1,(pixels.size//65536)|1)]
    sample=sample[np.isfinite(sample)]
    low,high=map(float,np.percentile(sample,[.1,99.9])) if sample.size else (0.,1.)
    if high<=low:
        finite=pixels[np.isfinite(pixels)]
        if finite.size:low,high=float(finite.min()),float(finite.max())
        if high<=low:low,high=low-0.5,high+0.5
    if depth=='float':
        data=pixels.astype('<f4',copy=False).tobytes()
    elif depth=='mask':
        data=np.where(np.isfinite(pixels)&(pixels>0),255,0).astype('u1').tobytes()
    else:
        with np.errstate(all='ignore'):
            pixels-=low
            pixels*=255/max(high-low,1e-30)
            np.clip(pixels,0,255,out=pixels)
            data=np.rint(pixels).astype('u1').tobytes()
    return dict(shape=dims[::-1],pos=mid,w=pixels.shape[1],h=pixels.shape[0],width=width,height=height,
                step=step,low=low,high=high,first=first,last=last-1),data

class FrameSlots:
    """Keep one slot free for direct interaction. FIFO among peers."""
    def __init__(self,count):
        self.count=count
        self.lock=threading.Condition()
        self.ids=itertools.count()
        self.queue=[]
        self.used=0

    @contextmanager
    def enter(self,priority):
        with self.lock:
            ticket=(priority,next(self.ids))
            heapq.heappush(self.queue,ticket)
            ceiling=self.count-int(priority>0)
            self.lock.wait_for(lambda:self.queue[0]==ticket and self.used<ceiling)
            heapq.heappop(self.queue)
            self.used+=1
            self.lock.notify_all()
        try:
            yield
        finally:
            with self.lock:
                self.used-=1
                self.lock.notify_all()


def frame_priority(body):
    axis=body['axis']
    if axis in ('proxy','profile') or body.get('quality') in ('tiny','quick'):return 5
    if axis=='texture3d':return 4
    if body.get('ahead'):return 3
    if body.get('quality')=='mask':return 2
    if axis=='projection' and not body.get('preview') and not body.get('motion'):return 1
    return 0


class Stream:
    def __init__(self,mb,backend=None):
        self.backend=backend or volume_source.CpuBackend(render)
        self.hits=self.loads=self.evictions=0
        self.capacity=mb*1024**2
        self.stripe=Stripe(self.capacity//4)
        self.capacity-=self.stripe.budget
        self.cache=OrderedDict()
        # Separate heavy operations from interactive XY/XZ/YZ slicing.
        self.background=threading.BoundedSemaphore(1)
        self.rays=cinema.Rays()
        self.motion=cinema.Rays(idle_seconds=15)
        self.movies=cinema.Movies()
        self.pool=MemmapPool(int(os.getenv('TOMOSPACE_MMAP_POOL','8')))
        self.digests=OrderedDict()
        self.used=0
        self.lock=threading.Lock()
        count=max(2,int(os.getenv('TOMOSPACE_SLOTS','4')))
        self.slots=threading.BoundedSemaphore(count)
        self.frames=FrameSlots(count)

    def read(self,server,body):
        i=body['index']
        gate=self.background if body['axis'] in ('profile','proxy','texture3d') else nullcontext()
        with gate, self.frames.enter(frame_priority(body)), self.slots, self.pool.acquire(server,i) as (f,info,version,lay,raw):
            if body.get('stamp') and body['stamp']!=lib.stamp(info):raise ValueError('Source changed. Reload the volume.')
            quality=body['quality']
            if body['axis'] in ('XY','XZ','YZ') and quality=='display8':
                quality='display'
            key=(i,version,body['axis'],body['pos'],body['radius'],quality,body.get('proj','Mean'))
            if body['axis'] in ('projection','texture3d'):
                key+=(body.get('maskIndex'),body.get('budget',24),json.dumps(body.get('style')))
                if body.get('maskIndex') is not None:
                    with self.pool.acquire(server,int(body['maskIndex'])) as (_,mask_info,mask_version,_,_):
                        if body.get('maskStamp') and body['maskStamp']!=lib.stamp(mask_info):
                            raise ValueError('Mask changed. Reload the mask.')
                        key+=(mask_version,)
            if body['axis']=='texture3d' and 'tile' in body:
                if not body.get('stamp') or body.get('maskIndex') is not None:
                    raise ValueError('A versioned source is required for texture bricks')
                result=texture_tile(raw,lay,body)
                if lib.identity(os.fstat(f.fileno()))!=version:
                    raise ValueError('File changed during read')
                return result,False
            if body['axis']=='projection':
                key+=(body.get('preview') is True,body.get('method','volume'),body['w'],body['h'],json.dumps(body['camera']),json.dumps(body['window']),json.dumps(body.get('rawBand')),json.dumps(body.get('origin')),json.dumps(body.get('bounds')),body.get('maskIndex'),body.get('weight',-1))
            if body['axis']=='oblique':
                key+=(body.get('rawOnly') is True,body['w'],body['h'],body['count'],json.dumps(body['basis']))
            with self.lock:
                if key in self.cache:
                    self.hits+=1
                    self.cache.move_to_end(key)
                    return self.cache[key],True
                self.loads+=1
            if body['axis']=='proxy':result=review_proxy(f,raw,lay)
            elif body['axis']=='profile':result=section_profile(f,raw,lay)
            elif body['axis']=='texture3d':
                mi=body.get('maskIndex')
                if mi is None:
                    result=motion_texture(raw,lay,budget=body.get('budget',24))
                else:
                    with self.pool.acquire(server,int(mi)) as (_,_,mv,ml,mr):
                        if mv!=mask_version:raise ValueError('Mask changed. Reload the mask.')
                        result=motion_texture(raw,lay,mr.transpose(ml[3]),body.get('budget',24))
            elif body['axis']=='projection':
                mi=body.get('maskIndex')
                # A small interactive request need not wait for a CPU refinement.
                separate=(body.get('preview') is True and not self.rays.cuda and mi is None
                          and max(int(body['w']),int(body['h']))<=320)
                engine=self.motion if separate else self.rays
                if mi is not None:
                    with self.pool.acquire(server,int(mi)) as (mf,minfo,mver,_,_):
                        if mver!=mask_version:raise ValueError('Mask changed. Reload the mask.')
                        result=self.rays.frame(f,(i,version),body,mask_file=mf,mask_key=(int(mi),mver))
                else:
                    result=engine.frame(f,(i,version),body)
            elif body['axis']=='oblique':result=oblique(f,body,raw,lay)
            else:
                if self.backend.render is render:
                    result=render(f,body,self.stripe,version,raw,lay)
                else:
                    result=self.backend.render(f,body,self.stripe,version)
            result[0]['version']=version
            if lib.identity(os.fstat(f.fileno()))!=version:raise ValueError('File changed during read')
            with self.lock:
                if key not in self.cache and len(result[1])<=self.capacity:
                    self.cache[key]=result
                    self.used+=len(result[1])
                    while self.used>self.capacity:
                        self.evictions+=1
                        self.used-=len(self.cache.popitem(last=False)[1][1])
            return result,False

    def sample_points(self, server, body):
        # Only authorized, version-matched grids. Gather in physical disk order.
        pts = np.asarray(body['xyz'])
        if (pts.ndim != 2 or pts.shape[1] != 3 or not 1 <= len(pts) <= 8192
                or pts.dtype.kind not in 'iu'):
            raise ValueError('Expected 1-8192 integer XYZ coordinates')
        with self.slots, self.pool.acquire(server, body['index']) as (f,info,version,lay,raw):
            if body.get('stamp') != lib.stamp(info):
                raise ValueError('Map changed. Relink the file.')
            grid = raw.transpose(lay[3])
            if list(grid.shape[::-1]) != body['shape'] or (pts<0).any() or (pts>=grid.shape[::-1]).any():
                raise ValueError('Map grid mismatch or out-of-range point')
            idx = pts[:, ::-1].astype(np.intp)
            order = np.argsort(idx @ np.asarray(grid.strides))
            out = np.empty(len(idx), dtype='<f4')
            out[order] = grid[tuple(idx[order].T)]
            if lib.identity(os.fstat(f.fileno())) != version:
                raise ValueError('Map changed during sampling')
            return out.tobytes()

    def read_subvolume(self,server,body):
        index=int(body['index'])
        x0,x1=int(body['x0']),int(body['x1'])
        y0,y1=int(body['y0']),int(body['y1'])
        z0,z1=int(body['z0']),int(body['z1'])
        with self.slots, self.pool.acquire(server,index) as (f,info,version,lay,raw):
            if body.get('stamp') and body['stamp']!=lib.stamp(info):
                raise ValueError('Source changed. Reload the volume.')
            shape,dtype,start,perm=lay
            vol=raw.transpose(perm) # (Z, Y, X)
            nz,ny,nx=vol.shape
            x0=max(0,min(nx,x0)); x1=max(x0,min(nx,x1))
            y0=max(0,min(ny,y0)); y1=max(y0,min(ny,y1))
            z0=max(0,min(nz,z0)); z1=max(z0,min(nz,z1))
            bx,by,bz=x1-x0,y1-y0,z1-z0
            if bx<=0 or by<=0 or bz<=0:
                raise ValueError("Empty subvolume box")
            if bx*by*bz>16777216:
                raise ValueError("Subvolume too large (max 256^3)")
            cube=vol[z0:z1,y0:y1,x0:x1].astype('<f4',copy=False)
            meta=dict(x0=x0,x1=x1,y0=y0,y1=y1,z0=z0,z1=z1,shape=[bx,by,bz])
            return meta,cube.tobytes()

def resident_bytes():
    try:
        if os.name=='nt':
            import ctypes
            class Counters(ctypes.Structure):
                _fields_=[('cb',ctypes.c_uint32),('faults',ctypes.c_uint32),('peak',ctypes.c_size_t),('working',ctypes.c_size_t),('rest',ctypes.c_size_t*6)]
            data=Counters()
            data.cb=ctypes.sizeof(data)
            if ctypes.windll.psapi.GetProcessMemoryInfo(ctypes.c_void_p(-1),ctypes.byref(data),data.cb):return data.working
        else:
            return int(Path('/proc/self/statm').read_text().split()[1])*os.sysconf('SC_PAGE_SIZE')
    except (ValueError,IndexError,AttributeError,OSError):pass
    return None


def _prefs_path():
    p = Path.home() / '.tomospace' / 'prefs.json'
    p.parent.mkdir(parents=True, exist_ok=True)
    return p

def read_prefs():
    try:
        p = _prefs_path()
        if p.is_file():
            d = json.loads(p.read_text('utf-8'))
            if isinstance(d, dict): return d
    except Exception:
        pass
    return {}

def write_prefs(patch):
    try:
        cur = read_prefs()
        if isinstance(patch, dict):
            for k, v in patch.items():
                if k in ('theme',) and isinstance(v, str) and len(v) <= 32:
                    cur[k] = v
        _prefs_path().write_text(json.dumps(cur), 'utf-8')
        return cur
    except Exception:
        return {}


def post(handler,app):
    server=handler.server
    if (handler.headers.get('Origin')!='http://'+server.host or handler.headers.get('Host')!=server.host
        or handler.headers.get('X-TomoSpace')!=app.TOKEN):
        return handler.send_error(403)
    try:
        count=int(handler.headers['Content-Length'])
        if not 0<count<=524288:raise ValueError("Bad request")
        body=json.loads(handler.rfile.read(count))
        if handler.path in ('/stream/files','/stream/annotation'):
            import scientific_files
            return scientific_files.handle(handler,body)
        if handler.path=='/stream/frames':return cinema.send_frames(handler,body)
        if handler.path=='/stream/movie':
            root=server.destinations[handler.headers.get('X-Directory',server.pinned)]
            result=server.stream.movies.request(server,app,root,body)
            return handler.reply(json.dumps(result),'application/json')
        if handler.path=='/stream/choose-root' and server.desktop and not server.guard:
            selected=app.pick_local('output')
            if not selected:return handler.reply('null','application/json')
            root=Path(selected).resolve(strict=True)
            if not root.is_dir() or root.parent==root:raise ValueError('Choose a data folder below the drive root')
            with server.input_lock:
                if root not in server.roots:server.roots.append(root)
                return handler.reply(json.dumps(server.roots.index(root)),'application/json')
        if handler.path in ('/stream/roots','/stream/browse','/stream/import','/stream/relink'):
            import browser_files
            result=browser_files.handle(server,app.ROOT,handler.path.split('/')[-1],body,handler.headers.get('X-Directory'))
            return handler.reply(json.dumps(result),'application/json')
        if handler.path=='/stream/recent' and server.roots:
            uid=body['id']
            if not isinstance(uid,str) or not app.re.fullmatch('[a-f0-9]{32}',uid):
                raise ValueError('Unknown volume')
            with server.project_lock:
                tmp=app.ROOT/('.recent-'+app.secrets.token_hex(12))
                with tmp.open('x',encoding='ascii') as out:out.write(uid)
                tmp.replace(app.ROOT/'.last-volume')
            return handler.reply('true','application/json')
        if handler.path=='/stream/digest':
            with server.stream.slots, volume_source.open_volume(server,body['index']) as (f,info,version):
                if body['stamp']!=lib.stamp(info):raise ValueError('Source changed before verification')
                cache=server.stream.digests
                key=(version,info.st_ctime_ns)
                with server.stream.lock:
                    data=cache.get(key)
                if not data:data=remembered_digest(app.ROOT,f.name,key)
                fresh=not data
                if fresh:data=source_digest(f)
                after=os.fstat(f.fileno())
                if (lib.identity(after),after.st_ctime_ns)!=key:raise ValueError('Source changed during verification')
                if fresh:remembered_digest(app.ROOT,f.name,key,data)
                with server.stream.lock:
                    cache[key]=data
                    if len(cache)>512:cache.popitem(last=False)
            return handler.reply(json.dumps(data),'application/json')
        if handler.path=='/stream/meta':
            index=body['index']
            with server.stream.pool.acquire(server,index) as (f,info,version,lay,_):
                shape,dtype,start,perm=lay
                voxels=int(np.prod(shape,dtype=np.int64))
                meta=dict(index=index,stamp=lib.stamp(info),size=info.st_size,version=version,shape=[shape[j] for j in reversed(perm)],
                          canAnalyze=max(shape)<=16384 and voxels<=2**32 and voxels*dtype.itemsize<=8*2**30 and voxels//min(shape)<=16777216)
            return handler.reply(json.dumps(meta),'application/json')
        if handler.path=='/stream/stats':
            s=server.stream
            with s.lock, s.stripe.lock:
                counts=dict(rss=resident_bytes(),engine=s.backend.name,used=s.used,stripe=s.stripe.used,
                            budget=s.capacity+s.stripe.budget,hits=s.hits,loads=s.loads,evictions=s.evictions)
            return handler.reply(json.dumps(counts),'application/json')
        if handler.path=='/stream/catalog':
            with server.project_lock:
                work=server.destinations[handler.headers.get('X-Directory',server.pinned)]
                if server.initial_count:
                    rows=lib.catalog(server,app.ROOT,work,'register',dict(items=[dict(index=i) for i in range(server.initial_count)]))
                else:
                    rows=lib.catalog(server,app.ROOT,work,'list',{'lazy':True})
            return handler.reply(json.dumps(rows),'application/json')
        if handler.path=='/prefs':
            return handler.reply(json.dumps(write_prefs(body)),'application/json')
        if handler.path=='/stream/mask-overlay':
            import mask_distance
            data,step=mask_distance.overlay(server,body)
            handler.send_response(200)
            handler.send_header('Content-Length',str(len(data)))
            handler.send_header('X-Mask-Step',str(step))
            handler.send_header('Content-Type','application/octet-stream')
            handler.send_header('Cache-Control','no-store')
            handler.end_headers()
            handler.wfile.write(data)
            return
        if handler.path=='/stream/mask-distance':
            import mask_distance
            return handler.reply(json.dumps(mask_distance.query(server,body),allow_nan=False),'application/json')
        if handler.path=='/stream/points':
            data=server.stream.sample_points(server,body)
            handler.send_response(200)
            handler.send_header('Content-Type','application/octet-stream')
            handler.send_header('Cache-Control','no-store')
            handler.send_header('Content-Length',str(len(data)))
            handler.end_headers()
            handler.wfile.write(data)
            return
        if handler.path=='/stream/subvolume':
            t=time.perf_counter()
            meta,data=server.stream.read_subvolume(server,body)
            handler.send_response(200)
            handler.send_header('Content-Type','application/octet-stream')
            handler.send_header('Cache-Control','no-store')
            handler.send_header('X-Box',json.dumps(dict(meta,ms=round((time.perf_counter()-t)*1000,1))))
            handler.send_header('Content-Length',str(len(data)))
            handler.end_headers()
            handler.wfile.write(data)
            return
        if handler.path!='/stream/slice':return handler.send_error(404)
        t=time.perf_counter()
        (meta,data),hit=server.stream.read(server,body)
        handler.send_response(200)
        handler.send_header('Content-Type','application/octet-stream')
        handler.send_header('Cache-Control','no-store')
        handler.send_header('X-Plane',json.dumps(dict(meta,hit=hit,ms=round((time.perf_counter()-t)*1000,1))))
        handler.send_header('Content-Length',str(len(data)))
        handler.end_headers()
        handler.wfile.write(data)
    except (BrokenPipeError,ConnectionResetError):pass
    except (ValueError,TypeError,KeyError,IndexError,OSError,OverflowError,sqlite3.Error) as e:
        handler.reply(str(e),code=400)
