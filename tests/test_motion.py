from pathlib import Path
import tempfile, unittest
from types import SimpleNamespace
from unittest.mock import patch
import numpy as np
from test_remote import put
from remote import Stream, motion_texture
from cinema import Rays

class Motion(unittest.TestCase):
    def test_permuted_mask_and_cache(self):
        with tempfile.TemporaryDirectory() as tmp:
            paths=[Path(tmp)/f'{i}.mrc' for i in range(2)]
            v=np.arange(60).reshape(3,4,5)
            put(paths[0],v,order=(3,1,2))
            put(paths[1],v%2,order=(2,3,1))
            server=SimpleNamespace(inputs=paths,library_links={})
            s=Stream(8)
            spec=dict(index=0,axis='texture3d',pos=None,radius=0,quality='display')
            (meta,data),cached=s.read(server,spec)
            self.assertFalse(cached)
            self.assertEqual(meta['grid'],[5,4,3])
            self.assertNotIn(0,data)
            masked=dict(spec,maskIndex=1)
            (_,b),hit=s.read(server,masked)
            self.assertFalse(hit)
            np.testing.assert_array_equal(np.frombuffer(b,'u1').reshape(v.shape)>0,v%2)
            self.assertTrue(s.read(server,masked)[1])
            with self.assertRaisesRegex(ValueError,'Mask changed'):
                s.read(server,dict(masked,maskStamp='stale'))

    def test_budget(self):
        a=np.broadcast_to(np.array([1],dtype='f4'),(512,1024,1024))
        meta,b=motion_texture(a,(None,None,None,(0,1,2)))
        self.assertLessEqual(len(b),24*1024**2)
        self.assertEqual(meta['shape'],[1024,1024,512])
        with self.assertRaises(ValueError):
            motion_texture(a,(None,None,None,(0,1,2)),a[1:])

    @patch.dict('os.environ',TOMOSPACE_GPU='off')
    def test_default_slurm_never_loads_cuda(self):
        with patch('cinema.backend',return_value=(None,None)) as load:
            Rays()
            load.assert_called_once_with('cpu')
