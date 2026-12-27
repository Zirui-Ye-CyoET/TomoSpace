"""Synthetic independent geometry, anisotropic field and provenance controls."""
import json
import subprocess
import tempfile
import struct
from pathlib import Path
import unittest
import numpy as np
import TomoSpace
import library_store
import mask_distance
try:
    from scipy.spatial import cKDTree
    from scipy.spatial.transform import Rotation
    from scipy.ndimage import distance_transform_edt
except ImportError:
    raise unittest.SkipTest('Install SciPy to check geometry')


class Cleaning(unittest.TestCase):
    def test_independent_geometry(self):
        rng=np.random.default_rng(897)
        pts=rng.uniform(-140,140,(320,3))
        angles=rng.uniform(-175,175,pts.shape)
        rows=[dict(point=p,uid=str(i),score=i,rel=dict(b=a)) for i,(p,a) in enumerate(zip(pts.tolist(),angles.tolist()))]
        js="""const g=require('./outputs/modules/02b-geometry');
        const rows=JSON.parse(require('fs').readFileSync(0,'utf8'));
        console.log(JSON.stringify(['directed','axial'].map(mode=>g.preview(rows,{mode,k:8,radiusAngst:70,minDist:25}))))"""
        result=json.loads(subprocess.check_output(['node','-e',js],input=json.dumps(rows),text=True))
        tree=cKDTree(pts)
        axes=Rotation.from_euler('ZYZ',angles,degrees=True).inv().apply([0,0,1])
        keep=set()
        for i in reversed(range(len(rows))):
            if not keep.intersection(tree.query_ball_point(pts[i],25)):
                keep.add(i)
        for axial,metrics in enumerate(result):
            self.assertEqual({i for i,m in enumerate(metrics) if not m['duplicate']},keep)
            for i,m in enumerate(metrics):
                ds,ids=tree.query(pts[i],k=9)
                z=axes[ids[1:]]
                ref=np.linalg.eigh(z.T@z)[1][:,-1] if axial else z.sum(axis=0)
                cos=axes[i]@ref/np.linalg.norm(ref)
                angle=np.degrees(np.arccos(abs(cos) if axial else cos))
                count=len(tree.query_ball_point(pts[i],70))-1
                self.assertEqual(m['neighborCount'],count)
                self.assertAlmostEqual(m['localDensity'],count*1e12/(4*np.pi/3*70**3),delta=1e-6)
                self.assertAlmostEqual(m['nnDistAngst'],ds[1],delta=1e-6)
                self.assertAlmostEqual(m['angleDevDeg'],angle,delta=1e-6)

    def test_calibrated_mask_query(self):
        with tempfile.TemporaryDirectory() as td:
            src,mask=[Path(td)/(n+'.mrc') for n in ('input','mask')]
            arr=np.zeros((6,7,8),dtype='u1')
            arr[1:4,2:5,3:7]=1
            def write(path,step):
                h=bytearray(1024)
                struct.pack_into('<3i',h,0,8,7,6)
                struct.pack_into('<3i',h,28,8,7,6)
                struct.pack_into('<3f',h,40,*np.multiply([8,7,6],step))
                struct.pack_into('<3i',h,64,1,2,3)
                path.write_bytes(h+arr.tobytes())
            write(src,[2,3,4])
            write(mask,[1,1,1])
            server=TomoSpace.serve((src,mask))
            self.addCleanup(server.server_close)
            xyz=np.indices(arr.shape).reshape(3,-1).T[:,::-1]
            req=dict(index=1,source=0,xyz=xyz.tolist(),spacing=[2,3,4],
                     stamp=library_store.stamp(mask.stat()),sourceStamp=library_store.stamp(src.stat()))
            with self.assertRaisesRegex(ValueError,'Calibrate'):
                mask_distance.query(server,req)
            req['override']=dict(shape=[8,7,6],spacing=req['spacing'],disk=[1]*3,order=[1,2,3])
            out=mask_distance.query(server,req)
            self.assertEqual(out,mask_distance.query(server,req))
            expected=distance_transform_edt(arr==0,sampling=(4,3,2))-distance_transform_edt(arr,sampling=(4,3,2))
            for p,d,r in zip(xyz,expected.flat,out):
                inside=arr[tuple(p[::-1])]
                opposite=xyz[arr.ravel()!=inside]
                independent=np.linalg.norm((opposite-p)*[2,3,4],axis=1).min()
                self.assertEqual(r['inside_mask'],bool(inside))
                self.assertAlmostEqual(r['dist_to_mask_A'],d,delta=1e-6)
                self.assertAlmostEqual(abs(d),independent,delta=1e-6)

    def test_manifest(self):
        try:
            from scripts.verify_sta import verify_changes
        except ImportError:
            self.skipTest('Install STA dependencies')
        with tempfile.TemporaryDirectory() as td:
            left,right=Path(td)/'a.star',Path(td)/'b.star'
            header='data_particles\nloop_\n'+''.join('_rln'+s+'\n' for s in [
                'TomoName','ParticleID','RandomSubset','CenteredCoordinateXAngst','CenteredCoordinateYAngst',
                'CenteredCoordinateZAngst','AngleRot','AngleTilt','AnglePsi'])
            left.write_text(header+'A 1 1 0 0 0 0 0 0\nA 2 2 0 0 0 0 0 0\n')
            right.write_text(header+'A 2 2 0 0 0 90 180 -90\n')
            spec=dict(version=1,source_rows=2,bake=False,excluded=[0],flipped=[1])
            verify_changes(left,right,spec)
            with self.assertRaises((ValueError,AssertionError)):
                verify_changes(left,right,{**spec,'flipped':[]})
            right.write_text(right.read_text().replace('A 2 2','A 2 1'))
            with self.assertRaises(AssertionError):
                verify_changes(left,right,spec)
