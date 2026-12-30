import unittest, tempfile, struct
from pathlib import Path
from types import SimpleNamespace
import numpy as np
import scientific_files, session_store, library_store, mask_distance
from native_web import Roots


class PersonalDeployment(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base=Path(tmp.name).resolve()
        self.work=self.base/'work'
        self.data=self.base/'data'
        self.work.mkdir()
        self.data.mkdir()
        guard=Roots(self.work,[self.data])
        self.server=SimpleNamespace(guard=guard,web_owner=True,roots=guard.all,inputs=(),library_links={})

    def test_annotation(self):
        for name in ['file.mod','sample.star','other.csv','key.pem','.private.star']:
            (self.data/name).write_bytes(b'file')
        (self.base/'hidden.star').write_bytes(b'private')
        (self.data/'link.star').symlink_to(self.base/'hidden.star')
        result=scientific_files.present(self.server,dict(path=self.data,types=['.mod','.star','.pem']))
        self.assertEqual([f['name'] for f in result['items']],['file.mod','sample.star'])
        with self.assertRaises(ValueError):scientific_files.resolve(self.server,self.base)

    def test_session_tree(self):
        def request(action,day='2026-11-04',**data):
            return session_store.operate(self.server,dict(path=self.work,project='Mito',date=day,action=action,**data))
        one=request('create',label='First')
        two=request('duplicate',id='First',label='Second')
        cross=request('create','',label='Combined')
        for ws in [one,two,cross]:
            self.assertEqual(library_store._library_parent(Path(ws['path'])),self.work/'Mito')
        def doc(ws):return (Path(ws['path'])/'Project'/ws['name']).read_bytes()
        self.assertNotEqual(doc(one)[:37],doc(two)[:37])
        self.assertEqual(doc(one)[37:],doc(two)[37:])
        request('rename',id='First',label='Renamed')
        request('archive',id='First')
        self.assertTrue(any(r['label']=='Renamed' and r['archived'] for r in request('list')))
        request('restore',id='First')
        self.assertFalse(any(r['archived'] for r in request('list')))
        with self.assertRaises(ValueError):request('create',label='../outside')

    def test_mask_projection(self):
        arr=np.zeros((5,7,9),np.uint8)
        arr[:,:,0:4]=1
        header=bytearray(1024)
        struct.pack_into('<4i',header,0,9,7,5,0)
        struct.pack_into('<3i3f',header,28,9,7,5,9,7,5)
        path=self.data/'mask.mrc'
        path.write_bytes(header+arr.tobytes())
        self.server.inputs=(path,)
        stamp=library_store.stamp(path.stat())
        body=dict(index=0,stamp=stamp,dims=[9,7,5],pos=2,inverse=np.eye(3,4).tolist())
        for axes in [(0,1,2),(0,2,1),(1,2,0)]:
            buf,_=mask_distance.overlay(self.server,dict(body,axes=axes))
            self.assertEqual(buf,np.take(arr,2,axis=2-axes[-1]).tobytes())
        body['inverse'][0][3]=1
        buf,_=mask_distance.overlay(self.server,dict(body,axes=(0,1,2)))
        self.assertEqual(list(buf[:9]),[1]*3+[0]*6)
        surface,_=mask_distance.overlay(self.server,dict(body,mode='surface'))
        self.assertTrue(np.frombuffer(surface,dtype='<f4').reshape(-1,3)[:,0].max()==3)
        query=dict(source=0,sourceStamp=stamp,index=0,stamp=stamp,spacing=[1]*3,allowUnknown=True,
                   xyz=[[3,2,2],[4,2,2],[10,2,2]])
        self.assertEqual([x['dist_to_mask_A'] for x in mask_distance.query(self.server,query)],[-1,1,None])
