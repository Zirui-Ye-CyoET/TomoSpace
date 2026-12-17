"""Bounded read-only MRC plane service. Array indices here are always X,Y,Z."""
import os
import json
import threading
import struct
from collections import OrderedDict
import numpy as np

slots = threading.BoundedSemaphore(4)
cache = OrderedDict()
lock = threading.Lock()
MODES = {0:'i1',1:'i2',2:'f4',6:'u2',12:'f2'}


def volume(path, stamp):
    stat = path.stat()
    if stamp != f'{stat.st_size},{stat.st_mtime_ns//1000000}':
        raise ValueError('File changed. Reopen this volume.')
    key = (path,stat.st_ino,stat.st_mtime_ns,stat.st_size)
    with lock:
        if key in cache:
            cache.move_to_end(key)
            return cache[key]
        with path.open('rb') as f:
            h = f.read(1024)
        if len(h)!=1024:
            raise ValueError('Short header')
        endian = '>' if h[212]==17 else '<'
        v = struct.unpack(endian+'256i',h)
        dims,mode,order = v[:3],v[3],v[16:19]
        if order==(0,0,0):
            order=(1,2,3)
        if sorted(order)!=[1,2,3] or min(dims)<1 or max(dims)>16384 or v[23]<0:
            raise ValueError('Invalid volume')
        dtype = 'u1' if mode==0 and v[38]==1146047817 and not v[39]&1 else MODES[mode]
        m = np.memmap(path,mode='r',dtype=endian+dtype,offset=1024+v[23],shape=dims,order='F')
        result = m.transpose(tuple(order.index(i) for i in (1,2,3)))
        cache[key]=result
        while len(cache)>6:
            cache.popitem(last=False)
        return result


def xyz(values,shape):
    if len(values)!=3 or any(type(i)!=int or i<0 or i>n for i,n in zip(values,shape)):
        raise ValueError('Invalid coordinates')
    return values


def tilted(a,s):
    w,h,n = (int(s[k]) for k in ('w','h','count'))
    if min(w,h,n)<1 or max(w,h)>16384 or w*h>16777216 or w*h*n>128*1024**2:
        raise ValueError('Reduce slice size or depth')
    lo,hi = xyz(s['lo'],a.shape),xyz(s['hi'],a.shape)
    if any(x>=y for x,y in zip(lo,hi)):
        raise ValueError('Empty crop')
    matrix=np.asarray(s['matrix'],dtype=float)
    if matrix.shape!=(4,3) or not np.isfinite(matrix).all() or abs(matrix).max()>1e7:
        raise ValueError('Invalid pose')
    origin,u,v,normal=matrix
    out=np.empty((h,w),dtype='<f4')
    x=np.arange(w)[None,:]
    mode=s['mode']
    interp=s['interp']
    for start in range(0,h,32):
        y=np.arange(start,min(start+32,h))[:,None]
        base=[origin[i]+x*u[i]+y*v[i] for i in range(3)]
        total=np.zeros((len(y),w),dtype=float)
        hits=np.zeros_like(total)
        for j in range(n):
            pos=[base[i]+normal[i]*(j-(n-1)/2) for i in range(3)]
            valid=np.logical_and.reduce([(p>=l-.5)&(p<r-.5) for p,l,r in zip(pos,lo,hi)])
            point=[np.clip(p,l,r-1) for p,l,r in zip(pos,lo,hi)]
            idx=[np.floor(p+(0 if interp=='linear' else .5)).astype(np.intp) for p in point]
            value=a[tuple(idx)].astype(float)
            if interp=='linear':
                value.fill(0)
                for corner in range(8):
                    weight=1
                    addr=[]
                    for k,b in enumerate(idx):
                        delta=point[k]-b
                        high=(corner>>k)&1
                        weight=weight*(delta if high else 1-delta)
                        addr.append(np.minimum(b+high,hi[k]-1))
                    value+=a[tuple(addr)]*weight
            elif interp=='hq':
                mid=value.copy()
                for k,b in enumerate(idx):
                    addr=idx.copy()
                    addr[k]=np.maximum(lo[k],b-1)
                    left=a[tuple(addr)].astype(float)
                    addr[k]=np.minimum(hi[k]-1,b+1)
                    right=a[tuple(addr)].astype(float)
                    d=point[k]-b
                    value+=.5*d*((right-left)+d*(right+left-2*mid))
            if mode=='Mean':
                total+=np.where(valid,value,0)
            else:
                combine=np.maximum if mode=='Max' else np.minimum
                total=np.where(valid,np.where(hits,combine(total,value),value),total)
            hits+=valid
        if mode=='Mean':
            total=(total+(n-hits)*float(s['fill']))/n if 'fill' in s else total/np.maximum(1,hits)
        out[start:start+len(y)]=np.where(hits,total,np.nan)
    return out


def compute(path,s):
    a=volume(path,s['stamp'])
    op=s['op']
    if op in ('overview','cover'):
        limit=min(160 if op=='overview' else 512,max(8,int(s['limit'])))
        scale=min(1,limit/max(a.shape if op=='overview' else a.shape[:2]))
        axes=[((np.arange(max(1,round(d*scale)))+.5)*d/max(1,round(d*scale))).astype(int) for d in a.shape]
        if op=='cover':
            axes[2]=[a.shape[2]//2]
        block=a[np.ix_(*axes)].T.astype('<f4')
        valid=block[np.isfinite(block)]
        if not valid.size:
            raise ValueError('No finite densities')
        low,high=np.percentile(valid,[.5,99.5])
        span=float(high-low) or float(valid.max()-valid.min()) or 1.
        data=np.clip(np.rint((block-low)*(255/span)),0,255).astype('u1')
        if op=='overview':
            # Same 56x56 sampling lattice on every original Z as the desktop QC tool.
            sx,sy=[max(1,(n+55)//56) for n in a.shape[:2]]
            slab=a[sx//2::sx,sy//2::sy,:]
            means,spreads=[],[]
            for z in range(0,a.shape[2],128):
                points=slab[:,:,z:z+128].astype(float)
                ok=np.isfinite(points)
                counts=np.maximum(1,ok.sum(axis=(0,1)))
                avg=np.where(ok,points,0).sum(axis=(0,1))/counts
                sd=np.sqrt(np.where(ok,(points-avg)**2,0).sum(axis=(0,1))/counts)
                means.extend(avg)
                spreads.extend(sd)
            grid=list(data.shape[::-1])
            profile=np.array([means,spreads],dtype='<f8').view('u1').ravel()
            return np.concatenate([data.ravel(),profile]),dict(grid=grid,low=float(low),span=span,
                         minimum=float(valid.min()),maximum=float(valid.max()))
        return data,dict(grid=list(data.shape[::-1]),low=float(low),span=span,
                         minimum=float(valid.min()),maximum=float(valid.max()))
    if op=='grid':
        lo,hi=xyz(s['lo'],a.shape),xyz(s['hi'],a.shape)
        size=xyz(s['size'],a.shape)
        if min(size)<1 or max(size)>256 or np.prod(size)>4194304 or any(l>=r for l,r in zip(lo,hi)):
            raise ValueError('Invalid preview bounds')
        axes=[l+((np.arange(n)+.5)*(r-l)/n).astype(int) for l,r,n in zip(lo,hi,size)]
        return a[np.ix_(*axes)].T.astype('<f4'),{}
    if op=='plane':
        i,j,k=s['axes']
        start,end=s['range']
        if sorted([i,j,k])!=[0,1,2] or not 0<=start<end<=a.shape[k] or end-start>101 or a.shape[i]*a.shape[j]>16777216:
            raise ValueError('Invalid section')
        b=a.transpose(j,i,k)[::-1,:,start:end]
        raw=b[:,:,0] if end-start==1 else (b.mean(axis=2,dtype=np.float64) if s['mode']=='Mean' else
              {'Min':np.min,'Max':np.max}[s['mode']](b,axis=2))
        return np.asarray(raw,dtype='<f4'),{}
    if op=='tilt':
        return tilted(a,s),{}
    if op=='block':
        lo,hi=xyz(s['lo'],a.shape),xyz(s['hi'],a.shape)
        if any(l>=r for l,r in zip(lo,hi)):
            raise ValueError('Empty block')
        block=a[tuple(slice(l,r) for l,r in zip(lo,hi))]
        if s.get('storage'):
            with path.open('rb') as f:
                header=f.read(1024)
            order=struct.unpack_from(('>' if header[212]==17 else '<')+'3i',header,64)
            if order!=(0,0,0):
                block=block.transpose(tuple(i-1 for i in order))
        block=block.T
        if block.nbytes>64*1024**2:
            raise ValueError('Block exceeds 64 MiB')
        return block.astype(block.dtype.newbyteorder('<'),copy=False),{}
    raise ValueError('Unknown operation')


def respond(handler,path,s):
    with slots:
        result,meta=compute(path,s)
        payload=result.tobytes()
        handler.send_response(200)
        handler.send_header('Content-Type','application/octet-stream')
        handler.send_header('Cache-Control','no-store')
        handler.send_header('Content-Length',str(len(payload)))
        handler.send_header('X-Grid',json.dumps(meta,allow_nan=False))
        handler.end_headers()
        handler.wfile.write(payload)
