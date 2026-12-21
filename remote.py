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
        return (z,y,x),dtype,start,tuple(order[::-1].index(i) for i in (3,2,1))
    raise ValueError("Unsupported or incomplete MRC")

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
        self.used=0
        self.lock=threading.Lock()
        self.slots=threading.BoundedSemaphore(2)

    def read(self,server,body):
        i=body['index']
        with self.slots, volume_source.open_volume(server,i) as (f,info,version):
            key=(i,version,body['axis'],body['pos'],body['radius'],body['quality'])
            with self.lock:
                if key in self.cache:
                    self.hits+=1
                    self.cache.move_to_end(key)
                    return self.cache[key],True
                self.loads+=1
            result=self.backend.render(f,body,self.stripe,version)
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
        if handler.path in ('/stream/roots','/stream/browse','/stream/import'):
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
        if handler.path=='/stream/meta':
            index=body['index']
            with volume_source.open_volume(server,index) as (f,info,version):
                shape,dtype,start,perm=layout(f)
                voxels=int(np.prod(shape,dtype=np.int64))
                meta=dict(index=index,size=info.st_size,version=version,shape=[shape[j] for j in reversed(perm)],
                          canAnalyze=max(shape)<=16384 and voxels*dtype.itemsize<=2**31 and voxels//min(shape)<=16777216)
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
