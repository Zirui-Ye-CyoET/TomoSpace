// Shared by classic scripts, the worker and tomospace convert. No UI state.
if(typeof importScripts==='function')importScripts('02-scientific-io.js','02c-workspace.js');
const Exchange=((io,workspace)=>{
 const zero=[0,0,0];
 const kind=r=>r.tail?(r.side?'Full pose':'Axis only'):r.tangent?'Axis only':'Center only';
 function roll(seed,id){
   let h=2166136261;
   for(const c of seed+'|'+id)h=Math.imul(h^c.charCodeAt(0),16777619);
   return (h>>>0)*360/4294967296;
 }
 function match(name,candidates){
   const stem=s=>io.relStem(s).toLowerCase();
   const exact=candidates.filter(m=>[m.name,...m.files||[]].some(x=>stem(x)===stem(name)));
   if(exact.length)return exact;
   const norm=s=>stem(s).replace(/^(?:(?:rec|isonet2|denoised|corrected|filtered)_)+/,'').replace(/(?:_(?:bin_?\d+|denoised|filtered|rec))+$/,'');
   const clean=candidates.filter(m=>norm(m.name)===norm(name));
   if(clean.length)return clean;
   return candidates.filter(m=>io.relMatch(name,[m]));
 }
 function groups(files){
   const points=/\.(mod|xyz|point|pts)$/i;
   const key=f=>f.name.replace(/\.[^.]+$/,'').replace(/[_-](?:init)?motl$/i,'').toLowerCase();
   const csv=files.filter(f=>/\.csv$/i.test(f.name)&&!/_((coords)|(angles))\.csv$/i.test(f.name));
   const models=files.filter(f=>points.test(f.name)),used=new Set(),out=[];
   for(const model of models){
     const matches=csv.filter(f=>key(f)===key(model)||models.length===1&&csv.length===1);
     if(matches.length>1||used.has(matches[0]))throw Error('Ambiguous MOTL pair. Choose one point file per CSV.');
     if(matches.length)used.add(matches[0]);
     out.push([model,...matches]);
   }
   if(csv.length!==used.size)throw Error('Select matching MOD or XYZ points for every MOTL CSV.');
   return out;
 }
 function delta(a,b){
   // Rotation distance via the chord of SO(3), stable near zero.
   const chord=Math.hypot(...a.flat().map((x,i)=>x-b.flat()[i]));
   return 360/Math.PI*Math.asin(Math.min(1,chord/Math.sqrt(8)));
 }
 function compare(expected,actual,stats,mod=false){
   if(expected.length!==actual.length)throw Error('Read-back count mismatch');
   for(let i=0;i<expected.length;i++){
     const x=expected[i],y=actual[i];
     if(x.name!==y.name||y.cls!=null&&x.cls!==y.cls||!!x.frame!==!!y.frame)
       throw Error('Read-back identity, class or pose mismatch at row '+(i+1));
     const dist=Math.hypot(...x.center.map((v,k)=>v-y.center[k]));
     const angle=x.frame?delta(x.frame,y.frame):0;
     if(!(dist*(mod?1:x.grid.step)<=(mod ? .001 : 1e-6))||!(angle<=.001))
       throw Error('Read-back tolerance exceeded at row '+(i+1));
     stats.maxPixel=Math.max(stats.maxPixel,dist);
     stats.maxAngleDeg=Math.max(stats.maxAngleDeg,angle);
   }
 }
 function decoded(grid,row){
   const {center,r}=grid.decode(row);
   return {name:row.name,cls:row.cls,center,frame:r.tail?grid.transform(io.relFrame(r,[1,1,1])):null};
 }
 function verifyStar(text,rows,stats,patched){
   const read=io.relParse(text).rows;
   if(read.length!==rows.length)throw Error('Unexpected STAR row count');
   const actual=read.map((r,i)=>{
     const p=rows[i];
     if(patched){
       const src=patched.rows[p.index];
       for(const k of src.columns){
         if(/^_rln(?:(?:Centered)?Coordinate[XYZ](?:Angst)?|Origin[XYZ](?:Angst)?|(?:Angle|TomoSubtomogram)(?:Rot|Tilt|Psi))$/.test(k))continue;
         if(r.rawRow[k]!==src.rawRow[k])throw Error('Source metadata changed: '+k);
       }
     }
     return decoded(patched?p.sourceGrid:p.grid,r);
   });
   compare(rows,actual,stats);
 }
 function plan(request){
   const {settings:s,items,grids,documents={}}=request;
   const stats={count:0,maxPixel:0,maxAngleDeg:0,files:[],types:{},excluded:request.excluded||0};
   const remap=new Map(),docs=new Map(),files=[],checks=[];
   function grid(name,out,displayPixel){
     const info=grids.find(g=>g.name===name);
     if(!info)throw Error('Missing grid: '+name);
     const key=JSON.stringify([name,out,displayPixel]);
     if(!remap.has(key))remap.set(key,io.relGrid({...info,out:out??info.out,displayPixel:displayPixel??false,allowOutside:true}));
     return remap.get(key);
   }
   function documentFor(x){
     if(!docs.has(x.doc.id))docs.set(x.doc.id,io.relParse(x.doc.text));
     return docs.get(x.doc.id);
   }
   const all=[],seen=new Set(),sources=new Map();
   for(const x of items){
     const {rec:r,name}=x;
     const g=grid(name),src=grid(name,r.sourceBin,r.displayPixel??grids.find(m=>m.name===name).displayPixel);
     const doc=r.starId&&Object.hasOwn(documents,r.starId)?documents[r.starId]:null;
     if(doc){
       const key=JSON.stringify([doc.id,r.starIndex]);
       if(seen.has(key))throw Error('Duplicate source row. Select one revision.');
       seen.add(key);sources.set(doc.id,doc);
     }
     const frame=x.frame?g.transform(x.frame):null;
     const pose=x.kind||kind(r);
     stats.types[pose]=(stats.types[pose]||0)+1;
     all.push({...x,grid:g,sourceGrid:src,doc,index:r.starIndex,frame,rel:r.rel,
       tubeId:r.tubeId,trackLength:r.trackLength,pos:g.encode(x.center,s.version)});
   }
   if(!all.length)throw Error('No matching particles');
   const imported=all.filter(x=>x.doc),newRows=all.filter(x=>!x.doc);
   const mixed=s.layout==='normal'&&imported.length&&(newRows.length||sources.size>1);
   const compatible=imported.length===all.length&&sources.size===1&&all.every(x=>x.rec.starVersion===s.version&&(s.version!==3||x.grid.out===x.sourceGrid.out));
   const review={rejected:all.filter(x=>x.rec.qc==='Rejected').length};
   if(mixed)review.mixed='Imported particles: '+imported.length+' | New picks: '+newRows.length+' | Source files: '+sources.size+'.';
   const add=(path,data,count=0)=>{
     if(files.some(f=>f[0].toLowerCase()===path.toLowerCase()))throw Error('Conflicting output names: '+path);
     files.push([path,data]);stats.files.push({path,count});stats.count+=count;
   };
   function star(path,text,batch,doc){
     add(path,text,batch.length);
     checks.push(()=>verifyStar(text,batch,stats,doc));
   }
   function patch(rows,prefix){
     const doc=documentFor(rows[0]);
     rows.sort((a,b)=>a.index-b.index);
     const result=io.patchParticles(doc,rows.map(x=>({...x,grid:x.sourceGrid})),{bake:s.bake});
     if(!result.deleted&&!result.coordinates&&!result.angles&&result.text!==doc.text)throw Error('Source text changed');
     const selected=new Map(rows.map(x=>[x.index,x.rec]));
     const manifest={version:1,source_rows:doc.rows.length,bake:s.bake,
       excluded:doc.rows.filter(r=>!selected.has(r.index)).map(r=>r.index),
       flipped:doc.rows.filter(r=>selected.get(r.index)?.cleanFlipped).map(r=>r.index)};
     star(prefix+'patched.star',result.text,rows,doc);
     if(prefix)add(prefix+'manifest.json',JSON.stringify(manifest,null,2));
     else review.manifest=manifest;
     review.diff='Patch · '+result.deleted+' excluded · '+result.coordinates+' coordinates · '+result.angles+' poses';
     if(result.deleted)review.warning=review.diff+' · Export this subset?';
   }
   const convert=x=>io.convertPick({...x,row:x.doc?documentFor(x).rows[x.index]:null},s.bake);
   function fresh(rows,prefix='',version=s.version){
     for(const directed of [true,false]){
       const selected=rows.filter(x=>!!x.frame===directed);
       const file=prefix+(directed?'particles':'centers')+'.star';
       if(!selected.length)continue;
       if(version===3)star(file,io.relion3(selected.map(convert)),selected);
       else for(const [part,batch] of workspace.batches(selected)){
         const next=batch.map(x=>({...x,pos:x.grid.encode(x.center,5),
           optics:x.doc?Number(documentFor(x).rows[x.index].rawRow._rlnOpticsGroup):undefined}));
         star(part+file,io.relWrite(next,5),next);
       }
     }
   }
   function peet(rows){
     const g=rows[0].grid,stem=io.safeName(g.name),directed=rows.filter(x=>x.frame),plain=rows.filter(x=>!x.frame);
     for(const batch of [directed,plain]){
       if(!batch.length)continue;
       const offsets=!!batch[0].frame&&!s.bake&&s.offsets;
       let xyz,mod,csv;
       if(batch[0].frame){
         const parts=io.peetBundle(batch.map(convert),g,{half:s.half,offsets,refined:true});
         parts.forEach(([k,v],i)=>add(k,v,i?0:batch.length));
         [xyz,mod,csv]=parts.map(x=>x[1]);
       }else{
         const pts=batch.map(x=>g.encode(x.center,3)),name=stem+'/undirected/centers';
         xyz=pts.map(p=>p.join(' ')).join('\n')+'\n';
         mod=io.pointModel(pts,io.binnedDims(g.size,g.out),Array(3).fill(g.outStep),s.half);
         add(name+'.xyz',xyz,pts.length);add(name+'.mod',mod);
       }
       checks.push(async()=>{
         for(const points of [io.readXYZ(xyz),io.readPoints(await mod.arrayBuffer(),s.half)]){
           const back=io.importPeet(g,points,csv,{offsetSign:offsets?-1:1});
           compare(batch,back.map(({center,r})=>({name:g.name,center,cls:r.cls,frame:r.tail?g.transform(io.relFrame(r,[1,1,1])):null})),stats,true);
         }
       });
     }
   }
   if(s.split){
     let i=0;
     for(const id of sources.keys())patch(imported.filter(x=>x.doc.id===id),'source_'+(++i)+'_');
     fresh(newRows,'new_',5);
   }else if(s.layout==='normal'&&s.mode!=='new'&&compatible&&!s.zero)patch(all,'');
   else{
     if(s.mode==='patch'&&!mixed)throw Error('Patch needs one matching source, format and input bin.');
     if(imported.length)review.warning='Conversion creates reduced metadata. Original IDs, optics and priors may be omitted. Continue?';
     const rank=new Map([...sources.keys()].map((id,i)=>[id,i]));
     const ordered=all.slice().sort((a,b)=>(rank.get(a.doc?.id)??Infinity)-(rank.get(b.doc?.id)??Infinity)||a.index-b.index);
     if(s.layout==='normal')fresh(ordered);
     else for(const name of new Set(ordered.map(x=>x.name))){
       const rows=ordered.filter(x=>x.name===name);
       if(s.layout==='peet')peet(rows);
       else if(s.version===3)fresh(rows,io.safeName(name)+'_');
       else throw Error('Select Relion3 star for per-tomogram STAR output');
     }
   }
   if(stats.count!==items.length)throw Error('Particle count changed during export');
   return {files,stats,review,checks};
 }
 async function run(request){
   const {files,stats,review,checks}=plan(request);
   for(const check of checks)await check();
   stats.verified=true;
   return {files,stats,review};
 }
 return {kind,roll,match,groups,delta,compare,plan,run};
})(typeof module==='undefined'?ScientificIO:require('./02-scientific-io.js'),typeof module==='undefined'?Workspace99:require('./02c-workspace.js'));
if(typeof module!=='undefined')module.exports=Exchange;
