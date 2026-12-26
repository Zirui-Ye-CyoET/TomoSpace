import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import io from '../../outputs/modules/02-scientific-io.js';
import sample from '../fixtures/particles.mjs';

const dir=process.env.TS_GOLDEN_DIR;
let ref=sample,name='T001';
if(dir){
  name=fs.readdirSync(dir).find(f=>f.endsWith('_particles.star')).slice(0,-15);
  const read=s=>fs.readFileSync(dir+'/'+name+s,'utf8');
  ref={star:fs.readFileSync(dir+'/particles.star','utf8'),xyz:read('.xyz'),r3:read('_particles.star'),
    motl:read('.csv'),mod:fs.readFileSync(dir+'/'+name+'.mod'),coords:read('_coords.csv'),angles:read('_angles.csv')};
}
const doc=io.relParse(ref.star),pixel=8.096,dims=[1024,1024,500];
const picks=doc.rows.map(row=>{
  const grid=io.relGrid({dims,size:dims,bin:1,pixel,spacing:[pixel,pixel,pixel],name:row.name});
  const {center,r}=grid.decode(row);
  return {grid,row,index:row.index,center,frame:io.relFrame(r,[1,1,1])};
});
const selected=picks.filter(p=>p.row.name===name);
const raw=selected.map(p=>io.convertPick(p));
function compare(title,a,b,limit,angle=false){
  const x=a.flat(Infinity),y=b.flat(Infinity);
  assert.equal(x.length,y.length);
  assert.ok(x.length>0);
  const max=x.reduce((m,v,i)=>Math.max(m,Math.abs(angle?(v-y[i]+540)%360-180:v-y[i])),0);
  console.log(title,max);
  assert.ok(max<=limit,title+' '+max);
}
const csv=s=>s.trim().split(/\r?\n/).map(l=>l.split(',').map(Number));
test('RELION 5 preserves source spans, IDs, visible frames and origins',()=>{
  assert.equal(selected.length,78);
  assert.equal(Object.keys(selected[0].row.rawRow).length,22);
  const out=io.relWrite(doc,picks);
  assert.ok(out.text===ref.star);
  console.log('unchanged rows',picks.length);
  const baked=io.relParse(io.patchParticles(doc,selected,{bake:true}).text).rows;
  compare('baked coordinates in A',baked.map(r=>r.pos),selected.map(({row:r})=>r.pos.map((x,i)=>x-r.origin[i])),1e-6);
  assert.ok(baked.every(r=>r.origin.every(x=>x===0)));
});
test('RELION 3 parsed export against external reference',()=>{
  const actual=io.relParse(io.relion3(raw,String)).rows, expected=io.relParse(ref.r3).rows;
  for(const key of ['pos','b'])compare('R3 '+key,actual.map(r=>r[key]),expected.map(r=>r[key]),1e-6);
  compare('baked voxels',selected.map(p=>io.convertPick(p,true).pos),
    expected.map((r,i)=>r.pos.map((x,j)=>x-selected[i].row.origin[j]/pixel)),1e-6);
});
test('PEET 1.17 and IMOD reference points and frames',async()=>{
  const files=io.peetBundle(raw,selected[0].grid).map(pair=>pair[1]);
  const pts=io.readXYZ(files[0]);
  compare('XYZ',pts,io.readXYZ(ref.xyz),1e-6);
  compare('MOD',io.readPoints(await files[1].arrayBuffer()),io.readPoints(Buffer.from(ref.mod,'base64')),1e-4);
  compare('angles csv',csv(files[3]),csv(ref.angles),1e-6);
  compare('coords csv',csv(files[4]),csv(ref.coords),1e-6);
  const exported=io.readMotl(files[2],pts),gold=io.readMotl(ref.motl,pts);
  const angles=list=>list.map(p=>p.r.peet.slice(16,19));
  compare('MOTL degrees',angles(exported),angles(gold),.001,true);
  compare('matrix elements',selected.map(p=>p.frame),gold.map(p=>io.combined(p.r.rel)),1e-5);
  assert.ok(exported.every(p=>p.r.cls===6&&p.r.peet[4]===0));
  const withOffsets=io.peetBundle(raw,selected[0].grid,{offsets:true})[2][1];
  compare('offset import',io.readMotl(withOffsets,pts,{offsetSign:-1}).map(p=>p.center),selected.map(p=>p.center),1e-6);
});
test('local X flip for single and dual poses; selective patch',()=>{
  for(const a of [null,[31,25,80]]){
    const rel={a,b:[54,27,76]},before=structuredClone(rel);
    const next=io.flipRecord({rel});
    assert.deepEqual(next.beforeFlip,before);
    assert.deepEqual(next.rel.a,a);
    const flipped=frame=>frame.map((v,i)=>v.map(x=>i?-x:x));
    compare('flip',io.combined(next.rel),flipped(io.combined(before)),1e-9);
    assert.deepEqual(rel,before);
  }
  const result=io.patchParticles(doc,picks.map((p,i)=>i===1?{...p,frame:io.combined(io.flipRecord({rel:p.row}).rel)}:p));
  assert.equal(result.angles,1);
  const after=io.relParse(result.text).rows;
  after.forEach((r,i)=>{if(i!==1)assert.deepEqual(r.rawRow,doc.rows[i].rawRow)});
  assert.ok(!after[1].a);
});
test('coordinates-only adapters work without browser globals',async()=>{
  const obj={type:0,items:[[[5,6,7]]],starClass:2};
  const text=await io.encodeStar(5,[obj],[10,10,10],'two words',[2,2,2]).text();
  assert.deepEqual(io.readStar(text).groups.get('two words')[0].xyz,[0,2,4]);
});
test('patch preserves optics, priors, opaque blocks and comments',()=>{
  const extra='data_optics\nloop_\n_rlnOpticsGroup\n_rlnOpticsGroupName\n1 test\n\n';
  const text=extra+sample.star.replace('_rlnNrOfSignificantSamples #22','_rlnNrOfSignificantSamples #22\n_rlnAngleTiltPrior\n_rlnAnglePsiPrior').replace(/^T001 .+$/gm,'$& 34 28 # comment')+'\ndata_unknown\n_other 123\n';
  const d=io.relParse(text);
  assert.equal(+d.rows[0].tiltPrior,34);
  const result=io.relWrite(d,selected.slice(1).map((p,i)=>({...p,index:i+1,grid:{...p.grid,name:'T001'}})),{bake:true});
  assert.equal(result.deleted,1);
  assert.ok(result.text.startsWith(extra)&&result.text.endsWith('_other 123\n'));
  assert.ok(io.relParse(result.text).rows.every(r=>+r.psiPrior===28&&+r.tiltPrior===34));
});
