import test from 'node:test'
import assert from 'node:assert/strict'
import tools from '../../outputs/modules/15-pick-tools.js'
const dims=[30,30,30],s=[1,2,4],opt={length:8,distance:2,offset:2}
const mesh={uid:'m',vertices:[[0,0,8],[24,0,8],[0,24,8],[24,24,8]],faces:[[0,1,2],[1,3,2]]}
test('Surface offsets and reversals respect physical voxel spacing',()=>{
 const p=[5,5,5]
 const a=tools.axis(p,[0,0,2],s,opt,dims)
 assert.deepEqual(a.head,[5,5,6.5])
 assert.deepEqual(a.tail,[5,5,4.5])
 assert.deepEqual(tools.axis(p,[0,0,2],s,{...opt,reverse:true},dims).head,[5,5,3.5])
 assert.equal(tools.axis([0,0,0],[0,0,2],s,opt,dims),null)
})
test('Triangle center candidates respect minimum separation without changing source',()=>{
 const copy=structuredClone(mesh)
 assert.equal(tools.sample(mesh,s,opt,dims,12).length,1)
 assert.equal(tools.sample(mesh,s,opt,dims,10).length,2)
 assert.throws(()=>tools.sample(mesh,s,opt,dims,0))
 assert.deepEqual(mesh,copy)
})
test('Opposite nearby normals flag ambiguity and out-of-range clicks fail',()=>{
 const m={...mesh,faces:[[0,1,2],[0,2,1]]}
 const hit=(_,v)=>({distance:0,unit:[0,0,v[1][0]?1:-1]})
 const r=tools.near(m,[3,3,2],s,opt,dims,hit)
 assert.equal(r.ambiguous,true)
 assert.equal(r.qc,'Uncertain')
 assert.throws(()=>tools.near(m,[3,3,6],s,opt,dims,hit),/No surface/)
})
