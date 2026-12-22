import itertools, tempfile, unittest, struct
from pathlib import Path
from types import SimpleNamespace
import numpy as np
from remote import render, Stream

def put(path,data,mode=2,order=(1,2,3),endian='<'):
    raw=data.transpose(tuple(3-i for i in order[::-1]))
    header=bytearray(1024)
    struct.pack_into(endian+'4i',header,0,*raw.shape[::-1],mode)
    struct.pack_into(endian+'3i',header,64,*order)
    struct.pack_into(endian+'i',header,92,128)
    dtype=endian+{0:'i1',1:'i2',2:'f4',6:'u2',12:'f2'}[mode]
    path.write_bytes(header+bytes(128)+raw.astype(dtype).tobytes())

class Remote(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.p=Path(tmp.name).resolve()/'file.mrc'
        self.data=np.arange(60).reshape(3,4,5)
        self.server=SimpleNamespace(inputs=(self.p,),library_links={})
        self.args=dict(index=0,axis='XY',pos=0,quality='float',radius=0)

    def test_permutations_and_slab(self):
        for order in itertools.permutations([1,2,3]):
            for endian in ('>','<'):
                for mode in [0,1,2,6,12]:
                    put(self.p,self.data,mode,order,endian)
                    stream=Stream(4)
                    for a,axis in enumerate(('XY','XZ','YZ')):
                        for pos in [0,1]:
                            args=dict(self.args,axis=axis,pos=pos,radius=1)
                            (meta,data),hit=stream.read(self.server,args)
                            self.assertFalse(hit)
                            expected=np.moveaxis(self.data,a,0)[:pos+2].mean(0)
                            np.testing.assert_array_equal(expected,np.frombuffer(data,'<f4').reshape(meta['h'],meta['w']))
                            self.assertTrue(stream.read(self.server,args)[1])

    def test_server_profile_and_projection(self):
        for order in itertools.permutations([1,2,3]):
            put(self.p,self.data,order=order,endian='>')
            stream=Stream(1)
            (_,raw),_=stream.read(self.server,dict(self.args,axis='profile'))
            np.testing.assert_allclose(np.frombuffer(raw,'<f4').reshape(2,3),
                [self.data.mean((1,2)),self.data.std((1,2))])
            job=dict(self.args,axis='projection',camera=[[1,0,0],[0,-1,0],[0,0,1]],
                     window=[0,255,50,0],w=5,h=4)
            (meta,frame),hit=stream.read(self.server,job)
            self.assertEqual(len(frame),20)
            self.assertTrue(stream.read(self.server,job)[1])
            self.assertGreater(frame[-5],frame[4])
            with self.assertRaises(ValueError):stream.read(self.server,dict(job,w=5000))

    def test_invalid_and_replaced(self):
        stream=Stream(1)
        put(self.p,self.data)
        stream.read(self.server,self.args)
        alt=self.p.with_suffix('.new')
        put(alt,self.data+10)
        alt.replace(self.p)
        (_,data),hit=stream.read(self.server,self.args)
        self.assertFalse(hit)
        self.assertEqual(np.frombuffer(data,'<f4')[0],10)
        for args in [dict(pos=-1),dict(radius=11),dict(index=2),dict(axis='XX')]:
            with self.assertRaises(ValueError):stream.read(self.server,dict(self.args,**args))
        self.p.write_bytes(self.p.read_bytes()[:-1])
        with self.assertRaises(ValueError):stream.read(self.server,self.args)

    def test_odd_preview_and_zero_budget(self):
        put(self.p,np.zeros((1,513,1025)))
        stream=Stream(0)
        (meta,data),_=stream.read(self.server,dict(self.args,quality='quick'))
        self.assertEqual((meta['w'],meta['h'],len(data)),(257,129,257*129))
        self.assertEqual(stream.used,0)

    def test_lru_and_backend(self):
        import volume_source
        put(self.p,np.zeros((4,256,256)))
        stream=Stream(1,volume_source.CpuBackend(render))
        for n in [0,1,2,0,3]:
            result,hit=stream.read(self.server,dict(self.args,pos=n))
        self.assertEqual(stream.evictions,1)
        self.assertEqual(stream.hits,1)
        self.assertEqual([k[3] for k in stream.cache],[2,0,3])
        self.assertEqual(volume_source.metadata(self.server,0)['version'],result[0]['version'])
        self.assertLessEqual(stream.used,stream.capacity)
        (meta,data),_=stream.read(self.server,dict(self.args,quality='tiny'))
        self.assertEqual(len(data),256*256)

class StreamDetails(unittest.TestCase):
    def test_both_hashes(self):
        import io,hashlib,remote
        sha=lambda b:hashlib.sha256(b).digest()
        raw=bytes(range(256))*32769
        r=remote.source_digest(io.BytesIO(raw))
        def digest(b):
            return sha(sha(b[:8388608])+sha(b[8388608:])).hex()
        self.assertEqual(r['hash'],digest(raw))
        self.assertEqual(r['contentHash'],digest(raw[:40]+bytes(12)+raw[52:]))

    def test_stream_interpolation(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp).resolve()/'demo.mrc'
            put(path,np.arange(60).reshape(3,4,5),order=(2,3,1))
            server=SimpleNamespace(inputs=(path,),library_links={})
            args=dict(index=0,axis='oblique',pos=None,quality='display',radius=0,
                basis=[[1,0,0,0],[0,1,0,0],[0,0,1,.5]],w=5,h=4,count=1)
            stream=Stream(8)
            (m,b),_=stream.read(server,args)
            values=np.frombuffer(b,'<u2')*((m['high']-m['low'])/65534)+m['low']
            np.testing.assert_allclose(values,np.arange(20)+10,atol=.001)
            with self.assertRaises(ValueError):stream.read(server,dict(args,stamp='changed'))
