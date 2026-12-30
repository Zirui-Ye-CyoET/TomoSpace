import gzip
import io
import json
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace
import session_store as store


def packet(value, uid='a'*32):
    doc = {'format':'TomoSpace/2','schema':1,'id':uid,'name':'Test',
           'data':[['obj',[['entries',[1]],['value',value]]],['list',[]]]}
    return b'TSP2'+uid.encode()+b'\n'+gzip.compress(json.dumps(doc).encode())


class SafeStore(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name).resolve()
        self.archive = self.folder/'.recovery'
        self.archive.mkdir()
        self.path = self.folder/'Test.tsp'
        self.token = self.save(packet(0))['revision']
        self.initial = self.path.read_bytes()

    def save(self, data, base='new', auto=False):
        return store.commit(self.folder,self.archive,'Test.tsp',io.BytesIO(data),len(data),base,auto)

    def test_faults_keep_main(self):
        for data in (self.initial[:-1], self.initial[:37]+b'broken', b'TSP2'+b'b'*32+self.initial[36:]):
            with self.assertRaises(ValueError):
                self.save(data,self.token)
        with patch('session_store.shutil.copyfileobj',side_effect=OSError('Disk full')):
            with self.assertRaises(OSError):
                self.save(packet(3), self.token)
        self.assertEqual(self.path.read_bytes(),self.initial)
        self.assertFalse(list(self.archive.iterdir()))

    def test_no_clobber(self):
        def run(i):
            try:
                self.save(packet(i),self.token)
                return True
            except store.Conflict:
                return False
        with ThreadPoolExecutor(max_workers=3) as pool:
            self.assertEqual(sum(pool.map(run,range(1,4))),1)
        self.assertEqual(next(self.archive.glob('*.tsp')).read_bytes(),self.initial)
        with self.assertRaises(store.Conflict):
            self.save(packet(11))

    def test_separate_retention(self):
        legacy=self.archive/'Test-20260101-020202.tsp'
        legacy.write_bytes(self.initial)
        for n in range(8):
            self.save(packet(n),'new',True)
        self.assertTrue(store.newer_copy(self.archive,self.path,self.path.stat()))
        for n in range(7):
            self.token=self.save(packet(n),self.token)['revision']
        for kind in ('prev','auto'):
            self.assertEqual(len(store.snapshots(self.archive,'Test',kind)),5)
        self.assertFalse(store.newer_copy(self.archive,self.path,self.path.stat()))
        self.assertTrue(legacy.exists())

    def test_duplicate_rekeys_inner_document(self):
        s=SimpleNamespace(guard=None)
        request=dict(path=self.folder,project='Set')
        first=store.operate(s,dict(request,action='create',label='Test'))
        main=Path(first['path'])/'Project'/first['name']
        main.write_bytes(packet(2,first['uid']))
        copy=store.operate(s,dict(request,action='duplicate',id='Test',label='Copy'))
        uid,doc=store.read_doc(Path(copy['path'])/'Project'/copy['name'])
        self.assertNotEqual(uid,first['uid'])
        self.assertEqual((uid,'Copy'),(doc['id'],doc['name']))
        self.assertEqual(doc['data'],store.read_doc(main)[1]['data'])
