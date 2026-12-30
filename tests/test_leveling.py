import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
import numpy as np
import leveling as lv


class LevelTests(unittest.TestCase):
    def test_round_trip(self):
        rng = np.random.default_rng(13)
        for dims in [(101,100,57),(1024,1024,512)]:
            g = lv.grid(dims,[8.731,-12.506],[-11,13])
            m,n = np.array(g['forward']),np.array(g['inverse'])
            self.assertAlmostEqual(np.linalg.det(m[:3,:3]),1)
            p = np.vstack((rng.random((3,100))*np.array(dims)[:,None],np.ones(100)))
            np.testing.assert_allclose(n@m@p,p,atol=1e-10)
            np.testing.assert_allclose(n[:3,:3]@m[:3,:3],np.eye(3),atol=1e-12)
            for xy in np.ndindex(2,2,2):
                v = m@np.r_[np.array(xy)*(np.array(dims)-1),1]
                self.assertTrue(np.all(v[:2]>=-1e-8) and np.all(v[:2]<g['shape'][:2]))

    def test_auto(self):
        z,y,x=np.indices((96,128,144))
        rng=np.random.default_rng(31)
        v = rng.normal(size=x.shape)*(.02+(abs(z-48-.125*(x-72)+.094*(y-64))<9))
        v[:,0:15,0:16] *= 100
        a=lv.estimate(v)
        np.testing.assert_allclose(a['angles'],np.degrees(np.arctan([.125,-.094])),atol=.45)
        self.assertEqual(a['confidence'],'High')
        self.assertLess(a['band'][0],-8)
        self.assertGreater(a['band'][1],8)
        with self.assertRaises(ValueError):
            lv.estimate(np.zeros((32,32,32)))

    def test_reslice(self):
        z,y,x = np.indices((24,35,41))
        v = (100*z+10*y+x).astype('<f4')
        g = lv.grid([41,35,24],[3,-8])
        im,mask=lv.sample(v,g['inverse'],[np.arange(32)[None,:],np.arange(33)[:,None],11])
        for j,i in zip(*np.where(mask)):
            p=np.array(g['inverse'])@[i,j,11,1]
            self.assertAlmostEqual(im[j,i],p@[1,10,100,0],delta=.001)
        self.assertTrue((im[~mask]==0).all())

    def test_original_immutable(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d).resolve()
            f=root/'demo.mrc'
            import struct
            header=bytearray(1024)
            struct.pack_into('<10i',header,0,192,192,64,1,0,0,0,192,192,64)
            struct.pack_into('<3f',header,40,768,768,256)
            struct.pack_into('<3i',header,64,1,2,3)
            header[208:214]=b'MAP DA'
            f.write_bytes(header+np.arange(192*192*64,dtype='<i2').tobytes())
            import threading
            server=SimpleNamespace(inputs=[f],library_links={},input_lock=threading.Lock())
            initial=f.read_bytes()
            b=dict(index=0,dims=[192,192,64],angles=[0,0],margin=15,spacing=[4]*3,action='preview')
            p=lv.handle(server,root,b)
            b.update(action='generate',version=p['version'])
            result=lv.handle(server,root,b)
            self.assertEqual(initial,f.read_bytes())
            request=dict(index=0,action='resolve',name=Path(result['path']).name)
            self.assertEqual(lv.handle(server,root,request)['shape'],b['dims'])
            with self.assertRaises(ValueError):
                lv.handle(server,root,dict(request,name='../other_leveled.mrc'))
            data=np.frombuffer(initial,dtype='<i2',offset=1024)
            np.testing.assert_equal(np.fromfile(result['path'],dtype='<f4',offset=1024),data)
            for k,value in [('version','wrong'),('dims',[1]*3),('spacing',[1,1,2])]:
                with self.assertRaises(ValueError):
                    lv.handle(server,root,dict(b,**{k:value}))
