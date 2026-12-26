import unittest,tempfile
from pathlib import Path
from types import SimpleNamespace
import numpy as np
import library_store
from test_remote import put
from remote import Stream

class Advanced(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.p=Path(tmp.name)/'test.mrc'
        self.server=SimpleNamespace(inputs=(self.p,),library_links={})
        self.stream=Stream(1)
        self.arr=np.arange(60).reshape(3,4,5)
        put(self.p,self.arr,order=(3,1,2),endian='>')
        self.spec=dict(index=0,stamp=library_store.stamp(self.p.stat()),shape=[5,4,3])

    def test_sparse_read_and_order(self):
        b=self.stream.sample_points(self.server,dict(self.spec,xyz=[[4,3,2],[1,0,0],[4,3,2]]))
        np.testing.assert_equal(np.frombuffer(b,'<f4'),[59,1,59])
        for args in [dict(stamp='stale'),dict(shape=[3,4,5]),dict(xyz=[[-1,1,1]]),dict(xyz=[[1.1,0,2]])]:
            spec=dict(self.spec,xyz=[[1,2,2]])
            spec.update(args)
            with self.assertRaises(ValueError): self.stream.sample_points(self.server,spec)
    def test_box_stamp_and_permutation(self):
        spec=dict(self.spec,x0=1,x1=3,y0=1,y1=3,z0=0,z1=2)
        _,b=self.stream.read_subvolume(self.server,spec)
        np.testing.assert_equal(np.frombuffer(b,'<f4').reshape(2,2,2),self.arr[:2,1:3,1:3])
        with self.assertRaises(ValueError): self.stream.read_subvolume(self.server,dict(spec,stamp='stale'))
    def test_shared_cache_and_slab_limit(self):
        spec=dict(index=0,pos=1,axis='XY',quality='display8',radius=50)
        a,hit=self.stream.read(self.server,spec)
        self.assertFalse(hit)
        b,hit=self.stream.read(self.server,dict(spec,quality='display'))
        self.assertTrue(hit)
        self.assertEqual(a,b)
