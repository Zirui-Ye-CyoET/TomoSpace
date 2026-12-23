const assert=require('node:assert/strict')
const test=require('node:test')
const fs=require('node:fs')
const code=fs.readFileSync('src/legacy/32-cinema.js','utf8')
const sequence=new Function(code.slice(code.indexOf('function* cineSequence'),code.indexOf('function cineStart'))+';return cineSequence')()
test('ordered cine timeline',()=>{
 for(let a=0;a<5;a++)for(let b=a;b<33;b++)for(const dir of [1,-1]){
  const p=dir>0?a:b, expected=Array.from({length:b-a+1},(_,i)=>p+dir*i)
  assert.deepEqual([...sequence(a,b,p,dir,'Once')],expected)
  if(a===b)continue
  for(const mode of ['Loop','Ping-pong']){
   const cycle=mode==='Loop'?expected:expected.concat(expected.slice(1,-1).reverse())
   const it=sequence(a,b,p,dir,mode)
   for(let j=0;j<cycle.length*3;j++)assert.equal(it.next().value,cycle[j%cycle.length])
  }
 }
})
