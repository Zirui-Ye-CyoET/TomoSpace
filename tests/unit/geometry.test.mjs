import {test} from 'node:test';
import assert from 'node:assert/strict';
import g from '../../outputs/modules/02b-geometry.js';
test('exact spatial hash across negative bins, ties and sparse boundaries',()=>{
  const pts=Array.from({length:513},(_,i)=>[(i*11)%29-14,(i*31)%43-21,i%17]);
  const index=g.buildSpatialIndex(pts,3);
  for(const p of [[0,0,0],[-12,3,7],[300,1,1]]){
    const sorted=pts.map((q,index)=>({index,distance:Math.sqrt(q.reduce((n,v,i)=>n+(v-p[i])**2,0))})).sort((a,b)=>a.distance-b.distance);
    assert.deepEqual(g.queryKNearest(index,p,12),sorted.slice(0,12));
    assert.deepEqual(g.queryRadius(index,p,5),sorted.filter(h=>h.distance<=5));
  }
});
test('dedup is permutation invariant and does not cross volumes',()=>{
  const rows=[['a',0],['b',1],['c',2],['d',0]].map(([uid,x])=>({uid,tomo:uid==='d'?'B':'A',point:[x,0,0]}));
  for(const order of [rows,[...rows].reverse()]){
    const keep=g.deduplicateByDistance(order,2);
    assert.deepEqual(order.filter((_,i)=>keep[i]).map(r=>r.uid).sort(),['a','c','d']);
  }
});
test('axial consensus survives opposite polarity and unknown axes never flip',()=>{
  assert.equal(g.computeAxisVectors({rel:{a:null,b:null}}),null);
  const rows=[0,180,180,0,null].map((x,i)=>({point:[i,0,0],uid:i,rel:x===null?null:{b:[0,x,0]}}));
  const m=g.analyzeNeighborhood(rows,{mode:'axial',k:0,minNeighbors:2});
  assert.ok(m.slice(0,4).every(x=>x.angleDevDeg<1e-6&&!x.suggestFlip));
  assert.equal(m[4].angleDevDeg,null);
  assert.ok(g.analyzeNeighborhood(rows).every(x=>!x.suggestFlip));
});
