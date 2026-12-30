import test from 'node:test'
import assert from 'node:assert/strict'
import W from '../../outputs/modules/02c-workspace.js'
import G from '../../outputs/modules/14-geometry.js'
test('Export uses explicit exclusion, not hidden, locked or rejected status',()=>{
 const base={items:[[[0,0,0]],[[1,1,1]]],records:[{qc:'Rejected'},{excluded:['mask']}],shown:false,locked:true}
 const all=[base,{...base,archived:true},{...base,handoffSource:true}]
 assert.deepEqual(W.exportModels(all).map(o=>o.items),[[base.items[0]]])
 assert.equal(W.audit(all).rejected,1)
 assert.equal(W.audit(all).excluded,1)
 assert.deepEqual(W.exportModels(all,'Accepted'),[])
})
test('New tables keep ordinary particles separate and tube IDs distinct per source',()=>{
 const a={name:'A',tubeId:1,setId:'a',trackLength:0}
 const rows=[{},a,{...a,trackLength:2},{...a,setId:'b'},{...a,name:'B'}]
 const b=W.batches(rows)
 assert.equal(b[0][1].length,1)
 assert.deepEqual(b[1][1].map(x=>x.tubeId),[1,1,2,1])
 assert.throws(()=>W.batches([{tubeId:1}]))
})
test('Exact source and geometry link review without sharing mutable arrays',()=>{
 const a={items:[[[1,2,3]]],records:[{uid:'old',source_instance_uid:'s',qc:'Accepted',excluded:['manual']}]}
 const b={items:a.items,records:[{uid:'new',source_instance_uid:'s'}]}
 assert.equal(W.reconcile(a,b),1)
 assert.equal(b.records[0].previous_uid,'old')
 b.records[0].excluded.pop()
 assert.deepEqual(a.records[0].excluded,['manual'])
 const c={items:[[[1,2,4]]],records:[{uid:'m',source_instance_uid:'s'}]}
 assert.equal(W.reconcile(a,c),0);assert.equal(c.records[0].qc,'Uncertain')
 assert.deepEqual(W.combine([1,2],[2,3],'intersect'),[2])
})
test('Slab union reconciles splits, crop offsets and anisotropic physical faces',()=>{
 const s=[2,3,4],c=G.components([[2,7,4],[6,9,6]],s)
 c.add([1,0,1,0,0,0,0,1],4)
 c.add([1,1,1,0,0,0,0,0],5)
 const r=c.finish()
 assert.deepEqual(r.items.map(i=>i.n),[5,1])
 assert.deepEqual(r.items[0].center,[3,7,4.6])
 assert.equal(r.items[0].volume,120)
 assert.equal(r.items[0].area,5*52-4*12-4*6)
 for(const x of r.items){
  const m=G.mesh(r,x.id,s)
  assert.equal(G.analyse(m).area,x.area)
  assert.equal(G.analyse(G.simplify(m,.1)).area,x.area)
 }
})
test('Parallel transport frames remain right-handed on bent paths',()=>{
 const frames=G.pathFrames([[1,0,0],[1,1,0],[0,0,-1]].map(tangent=>({tangent})))
 for(const [u,v,t] of frames)assert.ok(G.dot(G.cross(u,v),t)>.999999)
})
