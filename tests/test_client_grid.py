from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
import numpy as np
import cinema, library_store, remote
from test_remote import put


class ClientGrid(unittest.TestCase):
    def setUp(self):
        tmp=TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.a=np.arange(7*9*11,dtype='f4').reshape(7,9,11)-100
        path=Path(tmp.name)/'grid.mrc'
        put(path,self.a,order=(2,3,1))
        self.stream=remote.Stream(8)
        self.server=SimpleNamespace(inputs=[path],library_links={})
        self.spec=dict(index=0,stamp=library_store.stamp(path.stat()),axis='texture3d',
                       quality='display',pos=None,radius=0,tile=[1,2,3,11,8,7])

    def test_permuted_tiles(self):
        expected=self.a[3:,2:8,1:]
        lo,hi=cinema.limits(self.a)
        norm=(expected-lo)/(hi-lo)
        for fmt,values in [('r8',np.rint(np.clip(norm,0,1)*254)+1),
                           ('f16',norm.astype('<f2')),('mask',(expected>0)*255)]:
            (hdr,data),cached=self.stream.read(self.server,dict(self.spec,encoding=fmt))
            self.assertFalse(cached)
            self.assertEqual(hdr['shape'],[11,9,7])
            actual=np.frombuffer(data,'<f2' if fmt=='f16' else 'u1')
            np.testing.assert_array_equal(actual.reshape(expected.shape),values)

    def test_guarded(self):
        for bad in [dict(tile=[0,0,0,12,9,7]),dict(tile=[1]*6),dict(tile=[True]*6),
                    dict(stamp='stale'),dict(stamp=None),dict(encoding='bogus')]:
            with self.assertRaises(ValueError):
                self.stream.read(self.server,{**self.spec,**bad})
