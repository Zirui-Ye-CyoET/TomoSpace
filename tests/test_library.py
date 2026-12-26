"""Exercise on disposable files only. Run python -m unittest discover -s tests."""
import struct
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import TomoSpace
import library_store as lib


def mrc(order='<'):
    data=bytearray(1024+4*3*2)
    for i,v in [(0,3),(1,4),(2,2),(7,4),(8,3),(9,2),(16,2),(17,1),(18,3)]:
        struct.pack_into(order+'i',data,4*i,v)
    data[212]=17 if order=='>' else 68
    data[1024:]=range(24)
    return data


class WorkspaceTest(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name).resolve()
        self.source=self.root/'20261104'/'same.mrc'
        self.source.parent.mkdir()
        self.source.write_bytes(mrc())
        self.server=TomoSpace.serve((self.source,))
        self.addCleanup(self.server.server_close)

    def call(self,action,**item):
        return lib.catalog(self.server,self.root,self.root,action,{'items':[item]})

    def test_mask_header_confirmation_grid_and_undo(self):
        mask=self.root/'mask.mrc'
        original=mrc()
        struct.pack_into('<3f',original,40,8,9,10)
        self.source.write_bytes(original)
        self.server.inputs=(self.source,mask)
        def sync(confirm):
            return lib.catalog(self.server,self.root,self.root,'sync_mask_spacing',
                dict(index=1,source=0,confirmed=confirm,stamp=lib.stamp(mask.stat()),
                     sourceStamp=lib.stamp(self.source.stat())))
        for start,value in [(0,2),(64,1)]:
            data=mrc()
            struct.pack_into('<i',data,start,value)
            mask.write_bytes(data)
            with self.assertRaises(ValueError):sync(True)
            self.assertEqual(mask.read_bytes(),data)
        mask.write_bytes(mrc())
        with self.assertRaises(ValueError):sync(False)
        self.assertEqual(mask.read_bytes(),mrc())
        info=sync(True)
        self.assertEqual(mask.read_bytes()[40:52],original[40:52])
        self.assertEqual(mask.read_bytes()[1024:],original[1024:])
        self.assertEqual(self.source.read_bytes(),original)
        lib.write_spacing(mask,info['stamp'],None,self.root,True)
        self.assertEqual(mask.read_bytes(),mrc())

    def test_registration_repair_and_duplicate(self):
        rec=self.call('register',index=0,project='Virus')[0]
        self.assertEqual(rec['date'],'20261104')
        self.assertEqual(self.call('register',index=0)[0]['id'],rec['id'])
        link=Path(rec['link'])
        self.assertTrue(link.is_symlink() or link.suffix=='.tslink')
        link.unlink()
        self.assertEqual(self.call('list')[0]['status'],'Repair')
        self.call('repair',id=rec['id'])
        self.assertEqual(lib.read_path(self.server,0),self.source)
        self.source.rename(self.root/'other.mrc')
        self.assertEqual(self.call('list')[0]['status'],'Offline')

    def test_collections_and_relink(self):
        def action(op,**kw):
            return lib.catalog(self.server,self.root,self.root,op,kw)
        rec=self.call('register',index=0,project='Test')[0]
        uid=rec['id']
        self.call('update',id=uid,favorite=True,visit=True,review={'decision':'Keep'})
        action('saveFilter',name='Best',query={'project':'Test','scope':'favorites'})
        self.assertEqual(action('collections')[0]['query']['scope'],'favorites')
        self.assertEqual(action('dropFilter',name='Best'),[])
        self.assertEqual(action('thumbnail',id=uid),action('thumbnail',id=uid))
        copy=self.root/'same.mrc'
        self.source.rename(copy)
        self.server.inputs+=(copy,)
        copy.write_bytes(mrc()+b'x')
        with self.assertRaises(ValueError):self.call('relink',id=uid,index=1)
        self.assertEqual(self.call('list')[0]['status'],'Offline')
        copy.write_bytes(mrc())
        self.assertEqual(self.call('relink',id=uid,index=1),1)
        current=self.call('list')[0]
        self.assertEqual(current['label'],str(copy))
        self.assertEqual(current['review']['decision'],'Keep')
        self.assertTrue(current['favorite'] and current['visited'])
        self.assertEqual(self.call('open',id=uid)[0]['index'],1)
        self.assertFalse(Path(rec['link']).is_symlink())

    def test_relink_batch_preflight(self):
        other=self.source.with_name('other.mrc')
        other.write_bytes(mrc())
        self.server.inputs+=(other,)
        records=lib.catalog(self.server,self.root,self.root,'register',{'items':[{'index':0},{'index':1}]})
        self.server.roots=[self.root]
        items=[]
        for r,src in zip(records,(self.source,other)):
            src.rename(self.root/src.name)
            items.append(dict(id=r['id'],root=0,file=src.name))
        target=self.root/other.name
        target.write_bytes(mrc()+b'x')
        with self.assertRaises(ValueError):
            lib.catalog(self.server,self.root,self.root,'relink',{'items':items})
        self.assertTrue(all(r['status']=='Offline' for r in self.call('list')))
        target.write_bytes(mrc())
        self.assertEqual(lib.catalog(self.server,self.root,self.root,'relink',{'items':items}),2)
        self.assertTrue(all(r['status']=='Ready' for r in self.call('list')))

    def test_reference_fallback(self):
        with patch.object(Path,'symlink_to',side_effect=PermissionError('Windows privilege')):
            r=self.call('register',index=0)[0]
            self.assertEqual(r['kind'],'Reference')
            self.assertEqual(lib.read_path(self.server,0),self.source)
            Path(r['link']).write_text('wrong',encoding='utf8')
            with self.assertRaises(ValueError):lib.read_path(self.server,0)

    def test_bad_paths_and_dates(self):
        for name,date in [('../Other','20261104'),('LPT1','20261104'),('abc','20260230')]:
            with self.assertRaises(ValueError):
                self.call('register',index=0,project=name,date=date)
        with self.assertRaises(ValueError):self.call('register',index=-1)
        self.assertEqual(self.source.read_bytes(),mrc())

    def test_in_place_endian_and_restore(self):
        for endian in ('<','>'):
            data=mrc(endian)
            self.source.write_bytes(data)
            before=self.source.stat()
            written=lib.write_spacing(self.source,lib.stamp(before),[2,3,5],self.root)
            saved=self.source.read_bytes()
            self.assertEqual(struct.unpack_from(endian+'3f',saved,40),(8,9,10))
            self.assertEqual(saved[:40]+saved[52:],data[:40]+data[52:])
            self.assertEqual(self.source.stat().st_ino,before.st_ino)
            lib.write_spacing(self.source,written['stamp'],None,self.root,True)
            self.assertEqual(self.source.read_bytes(),data)

    def test_stale_and_unsupported_are_not_written(self):
        stat=self.source.stat()
        for stamp,spacing in [('wrong',[1,2,3]),(lib.stamp(stat),[0,2,3]),(lib.stamp(stat),[1,None,3])]:
            with self.assertRaises(ValueError):
                lib.write_spacing(self.source,stamp,spacing,self.root)
        with self.assertRaises(ValueError):
            lib.write_spacing(self.source,lib.stamp(stat),[1,2,3],self.root,observed='changed')
        self.assertEqual(self.source.read_bytes(),mrc())

    def test_pinned_workdir(self):
        custom=self.root/'workspace'
        custom.mkdir()
        self.server.destinations['x']=custom
        lib.catalog(self.server,self.root,custom,'pin',{})
        with patch.object(TomoSpace,'ROOT',self.root):
            with TomoSpace.serve() as other:
                self.assertEqual(other.destinations[other.pinned],custom)

    def test_folder_collision_and_io_rollback(self):
        import gzip,json
        def op(action,**data):
            return lib.catalog(self.server,self.root,self.root,action,data)
        op('createFolder',name='Old')
        self.assertEqual(op('folders'),['Old'])
        with self.assertRaises(ValueError):op('createFolder',name='../bad')
        row=self.call('register',index=0,project='Old')[0]
        link=Path(row['link'])
        project=self.root/'Project'
        project.mkdir(exist_ok=True)
        original=project/'Old.tsp'
        dest=project/'New.tsp'
        marker=b'TSP2'+b'a'*32+b'\n'
        doc=dict(format='TomoSpace/2',schema=1,id='a'*32,name='Old',
                 data=[['obj',[['id',row['id']],['project','Old'],['note','Old']]]])
        data=marker+gzip.compress(json.dumps(doc).encode())
        original.write_bytes(data)
        dest.write_bytes(b'occupied')
        with self.assertRaises(ValueError):op('renameFolder',old='Old',name='New')
        self.assertEqual(dest.read_bytes(),b'occupied')
        dest.unlink()
        real=Path.replace
        def fail(src,target):
            if target==dest:raise OSError('simulate full disk')
            return real(src,target)
        with patch.object(Path,'replace',fail):
            with self.assertRaises(OSError):op('renameFolder',old='Old',name='New')
        self.assertEqual(original.read_bytes(),data)
        self.assertTrue(link.exists())
        self.assertEqual(op('folders'),['Old'])
        self.assertEqual(lib.read_path(self.server,0),self.source)
        op('renameFolder',old='Old',name='New')
        updated=json.loads(gzip.decompress(dest.read_bytes()[37:]))
        self.assertEqual(updated['name'],'New')
        self.assertEqual(dict(updated['data'][0][1])['note'],'Old')
        self.assertEqual(op('folders'),['New'])
        self.assertEqual(lib.read_path(self.server,0),self.source)
        self.assertEqual(self.source.read_bytes(),mrc())

    def test_rename_date(self):
        import gzip,json
        row=self.call('register',index=0,project='Virus')[0]
        link=Path(row['link'])
        def rename(value):
            return lib.catalog(self.server,self.root,self.root,'renameDate',
                               dict(old='Virus',date='20261104',newDate=value))
        (link.parent.parent/'20261211').mkdir()
        for invalid in ['20261211','20260229','../bad']:
            with self.assertRaises(ValueError):rename(invalid)
            self.assertTrue(link.exists())
        ref=dict(project='Virus',date='20261104')
        data=[['obj',list(r.items())] for r in [ref,dict(ref,id=row['id']),dict(ref,project='Other')]]
        doc=dict(format='TomoSpace/2',schema=1,name='Virus',data=data)
        tsp=self.root/'Project'/'Virus.tsp'
        tsp.parent.mkdir(exist_ok=True)
        tsp.write_bytes(b'TSP2'+b'a'*32+b'\n'+gzip.compress(json.dumps(doc).encode()))
        qc=self.root/'Summary'/'Review.json'
        qc.parent.mkdir(exist_ok=True)
        qc.write_text(json.dumps(dict(format='TomoSpace-QC-1',rows=[dict(library=dict(ref,id=row['id']))])))
        rename('20280229')
        self.assertFalse(link.exists())
        self.assertTrue((link.parent.parent/'20280229'/link.name).exists())
        updated=json.loads(gzip.decompress(tsp.read_bytes()[37:]))
        self.assertEqual([dict(obj)['date'] for _,obj in updated['data']],['20280229','20280229','20261104'])
        self.assertEqual(json.loads(qc.read_text())['rows'][0]['library']['date'],'20280229')
        self.assertEqual(self.call('list')[0]['date'],'20280229')
        self.assertEqual(self.source.read_bytes(),mrc())

    def test_rename_rejects_unmanaged_originals(self):
        rec=self.call('register',index=0,project='Old')[0]
        original=Path(rec['link']).parent/'unmanaged.mrc'
        original.write_bytes(mrc())
        with self.assertRaises(ValueError):
            lib.catalog(self.server,self.root,self.root,'renameFolder',dict(old='Old',name='New'))
        self.assertTrue(original.is_file())
