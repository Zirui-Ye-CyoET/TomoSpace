// Exercise the current browser transforms, without a browser or a second Euler implementation.
const fs=require('node:fs');
const io=require('../outputs/modules/02-scientific-io.js');
const source=fs.readFileSync('outputs/modules/10-variants.js','utf8');
const transform=source.slice(source.indexOf('function gridPoint('),source.indexOf('function gridCursor('));
const {gridPoint,gridRecord,onSource}=new Function(transform+';return {gridPoint,gridRecord,onSource}')();
const {star,config,variant}=JSON.parse(fs.readFileSync(0,'utf8'));
const doc=io.relParse(star),grid=io.relGrid(config);
const probes=doc.rows.map(row=>{
  const {center,r}=grid.decode(row);
  const leveled=gridPoint(variant.forward,center);
  const work=gridRecord(r,variant.forward);
  const [back,point]=onSource({variant},work,leveled);
  const frame=grid.transform(io.relFrame(back,[1,1,1]));
  return {center,leveled,axes:io.relFrame(work,[1,1,1]),index:row.index,
          grid,point,frame,pos:grid.encode(point,5),name:grid.name,cls:1};
});
const edits=probes.map(p=>({...p,center:p.point}));
const rotated=edits.map((p,i)=>i?p:{...p,frame:io.combined(io.flipRecord({rel:doc.rows[i]}).rel)});
console.log(JSON.stringify({probes,patch:io.relWrite(doc,edits).text,bake:io.relWrite(doc,edits,{bake:true}).text,
  fresh:io.relWrite(probes,5),flip:io.relWrite(doc,rotated).text}));
