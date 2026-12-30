import test from 'node:test';
import assert from 'node:assert/strict';
import io from '../../outputs/modules/02-scientific-io.js';

const spec={name:'sim',dims:[40,32,24],size:[158,126,96],spacing:[6,6,6],
  pixel:1.5,bin:4,out:2,confirmed:true};
const close=(a,b,eps=1e-8)=>assert.ok(a.flat().every((v,i)=>Math.abs(v-b.flat()[i])<eps));
const frame=r=>io.relFrame(r,[1,1,1]);
const g=io.relGrid(spec);
const star=(keys,values)=>'data_particles\nloop_\n'+keys.map(k=>'_rln'+k+'\n').join('')+values+'\n';
const xyz=prefix=>['X','Y','Z'].map(k=>prefix+k);

test('dual pose + local Origin survives single-pose STAR and both PEET point formats',async()=>{
 const a=[21,33,45],b=[-12,47,118];
 const row={pos:[2,3,4],origin:[1,-2,3],px:[0,0,0],centered:true,a,b,name:'sim',index:0};
 const {center,r}=io.importStar(g,row),m=frame(r);
 const saved=JSON.parse(JSON.stringify(r.sourcePose));
 const restored=io.fromNative(g,saved);
 close(restored.center,center);close(frame(restored.r),m);
 const pick=io.convertPick({grid:g,row,frame:m,center,cls:3});
 const parsed=io.relParse(io.relion3([pick])).rows[0];
 assert.equal(parsed.cls,3);
 close(g.decode(parsed).center,center);close(frame(g.decode(parsed).r),m);
 const simple=io.relWrite([{name:'sim',pos:[0,0,0],cls:1,frame:m,rel:r.rel}],3);
 close(io.relMatrix(io.relParse(simple).rows[0].b),m);
 for(const offsets of [false,true]){
  const [xyz,mod,csv]=io.peetBundle([pick],g,{refined:true,offsets}).map(x=>x[1]);
  for(const pts of [io.readXYZ(xyz),io.readPoints(await mod.arrayBuffer())]){
   const [back]=io.importPeet(g,pts,csv,{offsetSign:offsets?-1:1});
   close(back.center,center,1e-5);close(frame(back.r),m);
  }
 }
});
test('different input/output bins rescale both pixel centers and pixel Origin',()=>{
 const text=star(['MicrographName',...xyz('Coordinate'),...xyz('Origin'),'DetectorPixelSize'],'sim 18 20 22 2 -2 1 3');
 const doc=io.relParse(text),row=doc.rows[0],{center,r}=io.importStar(g,row);
 assert.equal(r.sourceBin,2);
 const out=io.relGrid({...spec,out:4});
 const p=io.convertPick({grid:out,sourceGrid:g,row,center});
 close(p.pos,[9,10,11]);close(p.offset,[1,-1,.5]);
 close(out.decode(io.relParse(io.relion3([p])).rows[0]).center,center);
 assert.equal(io.patchParticles(doc,[{grid:g,index:0,center}]).text,text);
 assert.equal(r.sourcePose.orientationValid,false);
 assert.equal(io.importPeet(g,[[1,2,3]],null)[0].r.sourcePose.rotation,null);
});
test('optics sampling and boundary exceptions require separate decisions',()=>{
 const text=star(['OpticsGroup','TomoTiltSeriesPixelSize'],'1 1.5').replace('data_particles','data_optics')+
  star(['TomoName','OpticsGroup',...xyz('CenteredCoordinate').map(x=>x+'Angst'),'TomoTiltSeriesPixelSize'],'sim 1 130 0 0 6');
 const doc=io.relParse(text),row=doc.rows[0];
 assert.deepEqual(io.binnedDims(spec.size,spec.bin),spec.dims);
 assert.throws(()=>g.decode(row),/sampling/);
 assert.throws(()=>io.relGrid({...spec,displayPixel:true}).decode(row),/outside/);
 const grid=io.relGrid({...spec,displayPixel:true,allowOutside:true});
 const {center,r}=io.importStar(grid,row);
 assert.equal(r.outsideGrid,true);
 assert.equal(io.patchParticles(doc,[{grid,center,index:0}]).text,text);
 assert.throws(()=>grid.decode({...row,opticsPixel:3}),/sampling/);
});
test('PEET pIndex links reordered rows to XYZ; duplicate indices are invalid',()=>{
 const points=[[3,4,5],[7,8,9]];
 const line=i=>io.motlRow(i,[45,81,-24],[1,-1,2],2);
 const csv=[io.motlHeader,line(2),line(1)].join('\n');
 const [p]=io.importPeet(g,points,csv);
 close(p.center,[4,3.5,5.5]);assert.equal(p.r.sourcePose.id,'sim/2');
 assert.throws(()=>io.importPeet(g,points,[io.motlHeader,line(2),line(2)].join('\n')),/index/);
});
