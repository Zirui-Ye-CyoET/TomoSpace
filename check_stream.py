"""Synthetic MRC tests for the node-side reader."""
import itertools,struct,tempfile
from pathlib import Path
import numpy as np
import streaming

def check():
    tests=0
    with tempfile.TemporaryDirectory() as tmp:
        for order in itertools.permutations((1,2,3)):
            for mode,endian in itertools.product(streaming.MODES,('<','>')):
                h=bytearray(1024)
                xyz=np.arange(315).reshape(9,7,5).astype(endian+streaming.MODES[mode])
                axes=tuple(i-1 for i in order)
                disk=xyz.transpose(axes)
                struct.pack_into(endian+'4i',h,0,*disk.shape,mode)
                struct.pack_into(endian+'3i',h,64,*order)
                struct.pack_into(endian+'i',h,92,128)
                h[212]=17 if endian=='>' else 68
                path=Path(tmp)/('%d.mrc'%tests)
                path.write_bytes(h+bytes(128)+disk.tobytes(order='F'))
                stat=path.stat()
                stamp=f'{stat.st_size},{stat.st_mtime_ns//1000000}'
                def run(op,**kw):
                    return streaming.compute(path,dict(op=op,stamp=stamp,**kw))[0]
                for i,j,k in [(0,1,2),(0,2,1),(1,2,0)]:
                    for name,reduce in [('Mean',np.mean),('Max',np.max),('Min',np.min)]:
                        result=run('plane',axes=[i,j,k],range=[1,4],mode=name)
                        ref=xyz.transpose(j,i,k)[::-1,:,1:4].astype(float)
                        np.testing.assert_allclose(result,reduce(ref,axis=2))
                block=run('block',lo=[2,1,0],hi=[7,6,3],storage=True)
                np.testing.assert_array_equal(block,xyz[2:7,1:6,:3].transpose(axes).T)
                profile=run('overview',limit=144)[xyz.size:].copy().view('<f8')
                np.testing.assert_allclose(profile[:5],xyz.astype(float).mean(axis=(0,1)))
                result=run('tilt',lo=[0,0,0],hi=[9,7,5],matrix=[[1,5,1.5],[1,0,0],[0,-1,0],[0,0,1]],
                           mode='Mean',count=1,w=4,h=4,interp='linear')
                np.testing.assert_allclose(result,xyz[1:5,5:1:-1,1:3].astype(float).mean(axis=2).T)
                tests+=1
        streaming.cache.clear()
        try:
            streaming.volume(path,'old')
            raise AssertionError('Old stamp accepted')
        except ValueError:
            pass
    print('PASS:',tests,'axis, mode, endianness combinations. Projection, slab, ROI and interpolation.')

if __name__=='__main__':
    check()
