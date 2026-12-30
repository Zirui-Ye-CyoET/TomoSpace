import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const moduleText=name=>readFileSync('outputs/modules/'+name+'.js','utf8')
const part=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)))
const format=new Function(part(moduleText('05-slicer-filters'),'function formatGalleryLabel','function galleryTitle')+';return formatGalleryLabel')()
const [choice,header]=new Function(part(moduleText('10-compare'),'async function maskChoice','function auxLink')+';return [maskChoice,calibratedHeader]')()
const mask={shape:[10,20,30],order:[1,2,3],spacing:[1,1,1],origin:[0,0,0]}
const original={...mask,spacing:[4,4,4]}
const apply=(m=mask,root=original)=>choice({}, {},m,root,{all:true})
test('short labels unchanged',()=>assert.equal(format('A.mrc'),'A.mrc'))
test('long similar labels retain volume numbers',()=>{
 const a='sample'.repeat(8)
 assert.notEqual(format(a+'001.mrc'),format(a+'002.mrc'))
 assert.equal(format(a+'001.mrc').length,24)
})
test('each mask inherits its own physical sampling without mutation',async()=>{
 for(const spacing of [[2,2,3],[5,5,5]]){
  const c=await apply(mask,{...original,spacing})
  assert.deepEqual(header(mask,c).spacing,spacing)
  assert.notEqual(c.spacing,spacing)
 }
 assert.deepEqual(mask.spacing,[1,1,1])
})
test('no override for incompatible axis order',async()=>assert.equal(await apply({...mask,order:[2,1,3]}),null))
test('no override for different shape',async()=>assert.equal(await apply({...mask,shape:[10,20,31]}),null))
test('no override when already aligned',async()=>assert.equal(await apply(original),null))
test('invalid original spacing rejected',async()=>assert.equal(await apply(mask,{...original,spacing:[0,1,2]}),null))
test('relinked mask cannot use stale override',async()=>{
 const c=await apply()
 assert.throws(()=>header({...mask,spacing:[3,3,3]},c),/changed/)
})
