import unittest
from unittest.mock import patch
import numpy as np
import remote

class ServerSlice(unittest.TestCase):
    def test_projections(self):
        z,y,x=np.indices((5,8,9))
        raw=(x+10*y+100*z).astype('<f4')
        spec=dict(w=10,h=8,count=3,quality='float',rawOnly=True,
                  basis=[[1,0,0,0],[0,1,0,0],[0,0,1,2.25]])
        for backend in [remote._OBLIQUE_SLAB,None]:
            for mode,base in [('Mean',225),('Min',125),('Max',325)]:
                with self.subTest(mode=mode,compiled=bool(backend)),patch.object(remote,'_OBLIQUE_SLAB',backend):
                    def read(quality):
                        return remote.oblique(None,dict(spec,proj=mode,quality=quality),raw,(raw.shape,raw.dtype,0,(0,1,2)))
                    meta,b=read('float')
                    im=np.frombuffer(b,'<f4').reshape(8,10)
                    np.testing.assert_allclose(im[:,:9],raw[0]+base,atol=1e-5)
                    self.assertTrue(np.isnan(im[:,9]).all())
                    meta,b=read('display8')
                    pix=np.frombuffer(b,'u1').reshape(8,10)
                    self.assertTrue((pix[:,9]==255).all())
                    step=(meta['high']-meta['low'])/254
                    np.testing.assert_allclose(pix[:,:9]*step+meta['low'],im[:,:9],atol=.501*step)
