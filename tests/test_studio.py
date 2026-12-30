import tempfile, unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
import numpy as np
from test_remote import put
from remote import Stream, frame_priority, motion_texture


class Studio(unittest.TestCase):
    def test_quality_tiers(self):
        v=np.broadcast_to(np.float32(1),(16,32,640))
        lay=(None,None,None,(0,1,2))
        meta,data=motion_texture(v,lay,budget=64)
        self.assertEqual(meta['grid'],[640,32,16])
        self.assertEqual(len(data),v.size)
        with self.assertRaises(ValueError):
            motion_texture(v,lay,budget=4096)
        self.assertEqual([frame_priority(x) for x in [
            dict(axis='projection',motion=True),dict(axis='projection'),
            dict(axis='XY',quality='mask'),dict(axis='YZ',ahead=True),
            dict(axis='texture3d'),dict(axis='profile')]],list(range(6)))

    @patch.dict('os.environ',TOMOSPACE_GPU='off')
    def test_style_is_in_cache_key(self):
        with tempfile.TemporaryDirectory() as tmp:
            file=Path(tmp)/'v.mrc'
            put(file,np.arange(4096).reshape(16,16,16))
            server=SimpleNamespace(inputs=[file],library_links={})
            stream=Stream(4)
            style=[0,1,.62,.65,.35,0,1,1,1,1,1]
            args=dict(index=0,axis='projection',quality='display',pos=None,radius=0,
                      w=16,h=16,camera=np.eye(3).tolist(),window=[0,255,30,0],style=style)
            def frame(**kw):
                return stream.read(server,{**args,**kw})[0][1]
            base=frame()
            self.assertGreater(max(base),0)
            self.assertEqual(max(frame(style=style[:6]+[0]*5)),0)
            self.assertNotEqual(base,frame(style=[.4,.6]+style[2:]))
            if stream.rays.cpu:
                self.assertNotEqual(base,frame(method='surface'))
            with self.assertRaises(ValueError):
                frame(style=[.8,.2]+style[2:])
            self.assertEqual(base,frame())
