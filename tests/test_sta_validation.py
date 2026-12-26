"""Optional independent validation. Run from the repository root."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
import numpy as np
import leveling
try:
    import mrcfile
    from scripts import verify_sta as sta
    from scipy.spatial.transform import Rotation
except ModuleNotFoundError as exc:
    if exc.name not in ('starfile','scipy','mrcfile','pandas'):
        raise
    raise unittest.SkipTest('Install the optional STA verification dependencies')


class IndependentSTA(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)

    def test_dual_pose_crop_and_level(self):
        names=['TomoName','ParticleID']+['CenteredCoordinate'+k+'Angst' for k in 'XYZ']
        names+=['Origin'+k+'Angst' for k in 'XYZ']
        names+=[prefix+k for prefix in ['TomoSubtomogram','Angle'] for k in ['Rot','Tilt','Psi']]
        names+=['TomoTiltSeriesPixelSize']
        star='# version 50001\ndata_particles\nloop_\n'+''.join('_rln'+k+'\n' for k in names)
        star+='T 1 25 -15 7 1 2 -3 21 43 -55 12 70 16 2.024\nT 2 -15 7 0 2 4 1 -20 80 21 41 33 92 2.024\n'
        dims=[40,34,26]
        cfg=dict(name='T',dims=dims,bin=4,size=[200,180,140],spacing=[8.096]*3,
                 pixel=2.024,offset=[21,12,14],confirmed=True)
        variant=leveling.grid(dims,[14,-9],[-5,6],10)
        result=json.loads(subprocess.check_output(['node','tests/sta_probe.cjs'],
            input=json.dumps(dict(star=star,config=cfg,variant=variant)),text=True))
        self.assertEqual(star,result['patch'])
        def read(text):
            path=self.root/'table.star'
            path.write_text(text)
            return sta.particles(path)
        before=read(star)
        rotation,xyz=sta.physical(before)
        pos=(xyz/cfg['pixel']+np.array(cfg['size'])/2-cfg['offset'])/4
        matrix=np.array(variant['forward'])
        for i,p in enumerate(result['probes']):
            np.testing.assert_allclose(p['point'],pos[i],atol=1e-9,rtol=0)
            np.testing.assert_allclose(p['leveled'],(matrix@np.r_[pos[i],1])[:3],atol=1e-9,rtol=0)
            np.testing.assert_allclose(np.transpose(p['axes']),matrix[:3,:3]@rotation[i].as_matrix(),atol=1e-9,rtol=0)
        for key in ['fresh','bake']:
            sta.verify(before,read(result[key]))
        flip=read(result['flip'])
        flipped,_=sta.physical(flip)
        expected=rotation[0]*Rotation.from_euler('X',180,degrees=True)
        np.testing.assert_allclose(expected.as_matrix(),flipped[0].as_matrix(),atol=1e-9,rtol=0)
        with self.assertRaisesRegex(ValueError,'Pose'):
            sta.verify(before,flip)
        with self.assertRaisesRegex(ValueError,'RandomSubset'):
            sta.verify(before,before,True)

    def test_half_map_checks(self):
        rng=np.random.default_rng(24)
        a,b=rng.normal(size=(2,16,16,16)).astype('f4')
        np.testing.assert_allclose(sta.fsc(a,a),1,atol=1e-6)
        np.testing.assert_allclose(sta.fsc(a,-a),-1,atol=1e-6)
        for path in ['ref','same','wrong']:
            (self.root/path).mkdir()
            for i,v in enumerate([a,b if path!='wrong' else -b],1):
                with mrcfile.new(self.root/path/f'half{i}.mrc') as f:
                    f.set_data(v)
                    f.voxel_size=2
        def compare(key):
            sta.compare_maps(self.root/'ref',self.root/key,self.root/(key+'.csv'),.9999,.001)
        compare('same')
        with self.assertRaisesRegex(ValueError,'outside'):
            compare('wrong')
