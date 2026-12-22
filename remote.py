"""Bounded, read-only slice service for launcher-authorized MRC files."""
import json, os, struct, threading, time, sqlite3
from collections import OrderedDict
from pathlib import Path
import numpy as np
import library_store as lib
import volume_source

def layout(f):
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


def review_proxy(f):
    """Bound XY cost, retain every Z plane. Only called for an opened view."""
    shape,dtype,start,perm=layout(f)
    volume=np.memmap(f,dtype=dtype,mode='r',shape=shape,offset=start).transpose(perm)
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


def oblique(f,body):
    """Request a single working plane in original XYZ voxel coordinates."""
    from leveling import sample
    w,h,count=body['w'],body['h'],body['count']
    if any(type(n)!=int for n in (w,h,count)) or not (1<=w<=1800 and 1<=h<=1800 and 1<=count<=99 and w*h*count<=16000000):
        raise ValueError('Reduce the slice depth or zoom out for native refinement')
    basis=np.asarray(body['basis'],dtype=float)
    if basis.shape!=(3,4) or not np.isfinite(basis).all() or np.max(abs(basis))>1e6:
        raise ValueError('Invalid slice transform')
    shape,dtype,start,perm=layout(f)
    v=np.memmap(f,dtype=dtype,mode='r',shape=shape,offset=start).transpose(perm)
    image=np.zeros((h,w),dtype=np.float32)
    for j in range(0,h,96):
        out=image[j:j+96]
        weight=np.zeros_like(out)
        for k in range(count):
            a,valid=sample(v,basis,[np.arange(w)[None,:],np.arange(j,j+len(out))[:,None],k-(count-1)/2])
            out+=a
            weight+=valid
        out[weight==0]=np.nan
        out/=np.maximum(1,weight)
    vals=image[np.isfinite(image)]
    low,high=(float(vals.min()),float(vals.max())) if vals.size else (0.,1.)
    if high<=low:high=low+1
    if body.get("quality")=="float":
        return dict(w=w,h=h,low=low,high=high),image.astype("<f4",copy=False).tobytes()
    # 16-bit display transport, with 65535 reserved for pixels outside the grid.
    valid=np.isfinite(image)
    image[~valid]=low
    pixels=np.clip(np.rint((image-low)*(65534/(high-low))),0,65534).astype('<u2')
    pixels[~valid]=65535
    return dict(w=w,h=h,low=low,high=high),pixels.tobytes()

def section_profile(f):
    """Return two scalar statistics per Z section. No voxels leave the server."""
    shape,dtype,start,perm=layout(f)
    a=np.memmap(f,dtype=dtype,mode='r',shape=shape,offset=start).transpose(perm)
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


def project_frame(proxy,body):
    """Bounded CPU ray compositing. Reuse a private server-side preview across poses."""
    meta,data=proxy
    nx,ny,nz=grid=(meta['w'],meta['h'],meta['shape'][2])
    density=np.frombuffer(data,'u1').reshape(nz,ny,nx)
    matrix=np.asarray(body['camera'],dtype='f4')
    values=np.asarray(body['window'],dtype='f4')
    if matrix.shape!=(3,3) or values.shape!=(4,) or not np.isfinite(matrix).all() or not np.isfinite(values).all():
        raise ValueError('Invalid camera')
    lo,hi,opacity,invert=values
    w,h=int(body['w']),int(body['h'])
    if not (1<=w<=384 and 1<=h<=384 and 0<=opacity<=100 and np.abs(matrix).max()<1e8):
        raise ValueError('Invalid projection')
    y,x=np.ogrid[:h,:w]
    base=[(.5+u*((x+.5)/w-.5)+v*((y+.5)/h-.5)).astype('f4') for u,v,_ in matrix]
    alpha=np.zeros((h,w),'f4')
    light=np.zeros_like(alpha)
    steps=min(192,max(16,int(max(abs(row[2])*n for row,n in zip(matrix,grid)))))
    for j in range(steps):
        pos=[p+row[2]*(.5-(j+.5)/steps) for p,row in zip(base,matrix)]
        ok=np.ones_like(alpha,dtype=bool)
        for a in pos:ok&=(a>=0)&(a<1)
        if not ok.any():continue
        i,k,l=[np.minimum((a[ok]*n).astype('i4'),n-1) for a,n in zip(pos,grid)]
        v=density[l,k,i].astype('f4')
        inc=np.where((v>=lo)&(v<=hi),(opacity/100)**2*(1-alpha[ok])*(1-.92*(v-lo)/max(1,hi-lo)),0)
        light[ok]+=inc*(1-.62*j/steps)
        alpha[ok]+=inc
    return dict(w=w,h=h,grid=grid),np.rint(255*(1-light if invert else light)).clip(0,255).astype('u1').tobytes()


class Stripe:
    """The fastest file axis can require every disk page. Reuse adjacent planes."""
    def __init__(self, budget):
        self.lock=threading.Lock()
        self.budget=budget
        self.key=None
        self.start=0

    def read(self,planes,version,first,last):
        count=min(64,self.budget//planes[0].nbytes)
        if count<last-first:return planes[first:last]
        with self.lock:
            if self.key!=version or first<self.start or last>self.start+len(self.data):
                start=max(0,min(len(planes)-count,(first+last-count)//2))
                # Copy in file row order, preserving the original element precision.
                data=np.array(planes[start:start+count],order='K',copy=True)
                self.data,self.key,self.start=data,version,start
            return self.data[first-self.start:last-self.start]

def render(f,body,stripe=None,version=None):
    shape,dtype,start,perm=layout(f)
    axis=body['axis']
    a=['XY','XZ','YZ'].index(axis)
    dims=tuple(shape[i] for i in perm)
    n=dims[a]
    mid=n//2 if body['pos'] is None else int(body['pos'])
    radius=int(body['radius'])
    if not 0<=mid<n or not 0<=radius<=10:raise ValueError("Slice out of bounds")
    first,last=max(0,mid-radius),min(n,mid+radius+1)
    size=np.prod(dims,dtype=np.int64)//n
    if size>16777216 or size*(last-first)>64000000:raise ValueError("Plane or slab too large")
    raw=np.memmap(f,dtype=dtype,mode='r',shape=shape,offset=start)
    # Avoid pulling the entire volume into the OS read-ahead cache on strided reads.
    if perm[a]==1:
        import mmap
        if hasattr(raw._mmap,'madvise'):raw._mmap.madvise(mmap.MADV_RANDOM)
    planes=np.moveaxis(raw.transpose(perm),a,0)
    slab=stripe.read(planes,version,first,last) if stripe and perm[a]==2 else planes[first:last]
    pixels=np.array(slab[0],dtype=np.float32,copy=True,order='C')
    for plane in slab[1:]:pixels+=plane
    if last-first>1:pixels/=last-first
    depth=body['quality']
    if depth not in ('tiny','quick','display','float'):raise ValueError("Unknown resolution")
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
    else:
        with np.errstate(all='ignore'):
            pixels-=low
            pixels*=255/max(high-low,1e-30)
            np.clip(pixels,0,255,out=pixels)
            data=np.rint(pixels).astype('u1').tobytes()
    return dict(shape=dims[::-1],pos=mid,w=pixels.shape[1],h=pixels.shape[0],width=width,height=height,
                step=step,low=low,high=high,first=first,last=last-1),data

class Stream:
    def __init__(self,mb,backend=None):
        self.backend=backend or volume_source.CpuBackend(render)
        self.hits=self.loads=self.evictions=0
        self.capacity=mb*1024**2
        self.stripe=Stripe(self.capacity//4)
        self.capacity-=self.stripe.budget
        self.cache=OrderedDict()
        # Leave a foreground slot available during expensive secondary reads.
        self.background=threading.BoundedSemaphore(1)
        self.preview=None
        self.digests=OrderedDict()
        self.used=0
        self.lock=threading.Lock()
        self.slots=threading.BoundedSemaphore(2)

    def read(self,server,body):
        i=body['index']
        from contextlib import nullcontext
        gate=self.background if body['axis'] in ('projection','profile','proxy','YZ') else nullcontext()
        with gate, self.slots, volume_source.open_volume(server,i) as (f,info,version):
            if body.get('stamp') and body['stamp']!=lib.stamp(info):raise ValueError('Source changed. Reload the volume.')
            key=(i,version,body['axis'],body['pos'],body['radius'],body['quality'])
            if body['axis']=='projection':
                key+=(body['w'],body['h'],json.dumps(body['camera']),json.dumps(body['window']))
            if body['axis']=='oblique':
                key+=(body['w'],body['h'],body['count'],json.dumps(body['basis']))
            with self.lock:
                if key in self.cache:
                    self.hits+=1
                    self.cache.move_to_end(key)
                    return self.cache[key],True
                self.loads+=1
            if body['axis']=='proxy':result=review_proxy(f)
            elif body['axis']=='profile':result=section_profile(f)
            elif body['axis']=='projection':
                if not self.preview or self.preview[0]!=(i,version):
                    self.preview=((i,version),review_proxy(f))
                result=project_frame(self.preview[1],body)
                if not self.capacity:self.preview=None
            elif body['axis']=='oblique':result=oblique(f,body)
            else:result=self.backend.render(f,body,self.stripe,version)
            result[0]['version']=version
            if lib.identity(os.fstat(f.fileno()))!=version:raise ValueError('File changed during read')
            with self.lock:
                if key not in self.cache:
                    self.cache[key]=result
                    self.used+=len(result[1])
                    while self.used>self.capacity:
                        self.evictions+=1
                        self.used-=len(self.cache.popitem(last=False)[1][1])
            return result,False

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

def post(handler,app):
    server=handler.server
    if (handler.headers.get('Origin')!='http://'+server.host or handler.headers.get('Host')!=server.host
        or handler.headers.get('X-TomoSpace')!=app.TOKEN):
        return handler.send_error(403)
    try:
        count=int(handler.headers['Content-Length'])
        if not 0<count<=524288:raise ValueError("Bad request")
        body=json.loads(handler.rfile.read(count))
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
            with volume_source.open_volume(server,index) as (f,info,version):
                shape,dtype,start,perm=layout(f)
                voxels=int(np.prod(shape,dtype=np.int64))
                meta=dict(index=index,size=info.st_size,version=version,shape=[shape[j] for j in reversed(perm)],
                          canAnalyze=max(shape)<=16384 and voxels<=2**32 and voxels*dtype.itemsize<=8*2**30 and voxels//min(shape)<=16777216)
            return handler.reply(json.dumps(meta),'application/json')
        if handler.path=='/stream/stats':
            s=server.stream
            with s.lock:
                counts=dict(rss=resident_bytes(),engine=s.backend.name,used=s.used,stripe=getattr(s.stripe,'data',np.empty(0)).nbytes,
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
