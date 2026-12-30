if(typeof importScripts==='function')importScripts('02d-exchange.js');
const ParticleConvert=((io,ex)=>{
 async function read(file,binary=false,progress=()=>{}){
   if(file.size>128*1024**2)throw Error('Input exceeds 128 MiB: '+file.name);
   const text=[],decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
   for(let i=0;i<file.size;i+=2**20){
     const block=await file.slice(i,i+2**20).arrayBuffer();
     text.push(binary?block:decoder.decode(block,{stream:true}));
     progress(file.name+' · '+Math.min(100,Math.floor((i+block.byteLength)*100/file.size))+'%');
   }
   return binary?new Blob(text).arrayBuffer():text.join('')+decoder.decode();
 }
 async function parse(file,progress){
   const doc=io.relParse(await read(file,false,progress));
   for(const r of doc.rows){
     r.particleID=r.rawRow._rlnParticleID;
     r.tomoParticleName=r.rawRow._rlnTomoParticleName;
     const field=k=>{const n=Number(r.rawRow['_rln'+k]);return Number.isFinite(n)?n:null};
     r.importMeta={id:r.particleID??r.id,score:field('MaxValueProbDistribution'),logLike:field('LogLikeliContribution'),cls:r.cls,tomo:r.name};
     delete r.cells;delete r.columns;delete r.rawRow;
   }
   return {rows:doc.rows,text:doc.text,refs:doc.refs,meta:doc.meta};
 }
 async function convert({files,settings:s},progress=()=>{}){
   if(!['relion3','relion5','peet'].includes(s.to))throw Error('Select an output format');
   const catalog=[],stars=[],documents={},grids=[],items=[];
   for(const f of files.filter(f=>/\.star$/i.test(f.name))){
     const d=await parse(f,progress);
     catalog.push(...d.meta);
     if(d.rows.length)stars.push(d);
   }
   const bin=+s.bin||1;
   function reference(name){
     const matches=catalog.filter(m=>m.name===name);
     if(matches.length>1)throw Error('Duplicate reference: '+name);
     const m=matches[0]||{size:s.size,pixel:+s.pixel};
     if(!m.size||!m.pixel||!name)throw Error('Supply matching tomograms.star or bin-1 XYZ dimensions and Å/px for '+name);
     let spec=grids.find(g=>g.name===name);
     if(!spec){
       spec={name,size:m.size,pixel:m.pixel,bin:1,dims:m.size,spacing:Array(3).fill(m.pixel),out:bin,allowOutside:true};
       io.relGrid(spec);grids.push(spec);
     }
     return spec;
   }
   let outside=0,conflicts=0;
   function add(name,pick,extras={}){
     const {center,r}=pick;
     if(r.outsideGrid)outside++;
     items.push({name,center,rec:{...r,...extras},frame:io.relFrame(r,[1,1,1]),cls:extras.cls??r.cls??1});
   }
   for(const [i,d] of stars.entries()){
     const id='star'+i;
     documents[id]={id,text:d.text};
     const inputs=new Map();
     for(const r of d.rows){
       const spec=reference(r.name);
       const out=r.centered?1:+s.inputBin||(r.pixel?r.pixel/spec.pixel:bin);
       const displayPixel=r.centered&&r.pixel&&Math.abs(r.pixel/spec.pixel-1)>.005;
       const m=catalog.find(x=>x.name===r.name);
       if(displayPixel){
         if(!m?.bin||!s.acceptDisplay)throw Error('Review sampling conflict. Confirm display sampling only if it equals tomogram bin × reference pixel.');
         io.checkSampling(r.name,r.pixel,m.pixel*m.bin);
         if(r.opticsPixel)io.checkSampling(r.name,r.opticsPixel,m.pixel);
         conflicts++;
       }
       const key=JSON.stringify([r.name,out]);
       if(!inputs.has(key))inputs.set(key,io.relGrid({...spec,out}));
       const pick=io.importStar(inputs.get(key),displayPixel?{...r,pixel:spec.pixel}:r);
       add(r.name,pick,{cls:r.cls,starId:id,starVersion:r.centered?5:3,starIndex:r.index});
     }
   }
   const pairs=ex.groups(files);
   for(const [points,csv] of pairs){
     const name=s.name||io.relStem(points.name.replace(/\.[^.]+$/,''));
     const spec=reference(name),g=io.relGrid({...spec,out:+s.inputBin||bin});
     const pts=/\.mod$/i.test(points.name)?io.readPoints(await read(points,true,progress),s.half):io.readXYZ(await read(points,false,progress));
     const rows=io.importPeet(g,pts,csv?await read(csv,false,progress):null,{offsetSign:s.subtract?-1:1});
     for(const p of rows)add(name,p);
   }
   if(!items.length)throw Error('No particle rows. Choose a STAR table or point file.');
   if(outside&&!s.acceptOutside)throw Error(outside+' centers outside grid. Confirm to keep them unchanged.');
   const version=s.to==='relion3'?3:5;
   progress('Converting and verifying '+items.length+' particles');
   // Explicitly reduced new tables. All shifts have already been applied.
   const result=await ex.run({grids,items,documents,settings:{version,layout:s.to==='peet'?'peet':'normal',mode:'new',bake:true,half:s.half}});
   Object.assign(result.stats,{outside,conflicts,grids,settings:s});
   return result;
 }
 return {convert,read,parse};
})(typeof module==='undefined'?ScientificIO:require('./02-scientific-io.js'),typeof module==='undefined'?Exchange:require('./02d-exchange.js'));
if(typeof importScripts==='function')self.onmessage=async({data:{op,data}})=>{
 const progress=state=>postMessage({state});
 try{
   let result;
   if(op==='parse')result=await ParticleConvert.parse(data,progress);
   else if(op==='row'){const row=ScientificIO.relParse(data.text).rows[data.index];result=data.text.slice(row.cells[0].start,row.cells.at(-1).end)}
   else if(op==='convert')result=await ParticleConvert.convert(data,progress);
   else if(op==='verify')result=await Exchange.run(data);
   else if(op==='peet'){
     const {points,csv,grid,half,subtract}=data,mod=/\.mod$/i.test(points.name);
     const buffer=await ParticleConvert.read(points,mod,progress);
     const coords=mod?ScientificIO.readPoints(buffer,half):ScientificIO.readXYZ(buffer);
     const text=csv?await ParticleConvert.read(csv,false,progress):null;
     result={header:mod?[0,1,2].map(i=>new DataView(buffer).getInt32(136+4*i)):null,
       rows:ScientificIO.importPeet(ScientificIO.relGrid(grid),coords,text,{offsetSign:subtract?-1:1})};
   }else throw Error('Unknown particle operation');
   postMessage({result});
 }catch(e){postMessage({error:e.message})}
};
if(typeof module!=='undefined'){
 module.exports=ParticleConvert;
 if(require.main===module)(async()=>{
   const fs=require('node:fs'),path=require('node:path'),{File}=require('node:buffer');
   const args=process.argv.slice(2),inputs=[],s={},flags={'--subtract':'subtract','--accept-display':'acceptDisplay','--accept-outside':'acceptOutside','--legacy-half':'half','--dry-run':'dryRun'};
   const usage='tomospace convert particles.star --tomograms tomograms.star --bin 4 --to peet --output Export\n'+
    '  Inputs: STAR or MOD/XYZ/POINT/PTS with optional MOTL CSV. Outputs: relion5, relion3, peet.\n'+
    '  --size X,Y,Z --pixel A/px in bin-1 units instead of tomograms.star; --name for PEET input\n'+
    '  --input-bin N --subtract --legacy-half --accept-display --accept-outside --dry-run\n'+
    '  Creates a verified new table with refined centers. Preserve the original for source metadata.';
   if(args.includes('--help'))return console.log(usage);
   while(args.length){
     const key=args.shift();
     if(flags[key])s[flags[key]]=true;
     else if(!key.startsWith('-'))inputs.push(key);
     else{
       const k=({'--bin':'bin','--input-bin':'inputBin','--pixel':'pixel','--size':'size','--name':'name','--to':'to','--output':'output','--tomograms':'tomograms'})[key];
       if(!k||!args.length)throw Error(usage);
       const value=args.shift();
       if(k==='tomograms')inputs.push(value);
       else if(k==='size')s.size=value.split(',').map(Number);
       else if(['bin','inputBin','pixel'].includes(k)){
         if(!(Number(value)>0&&isFinite(value)))throw Error('Invalid '+key);
         s[k]=Number(value);
       }else s[k]=value;
     }
   }
   if(!inputs.length||!s.output&&!s.dryRun)throw Error(usage);
   const files=inputs.map(f=>{
     if(fs.statSync(f).size>128*1024**2)throw Error('File exceeds 128 MiB');
     return new File([fs.readFileSync(f)],path.basename(f));
   });
   const result=await ParticleConvert.convert({files,settings:s});
   if(!s.dryRun){
     fs.mkdirSync(s.output,{recursive:true});
     for(let n=1;;n++){
       const folder=path.join(s.output,'job'+String(n).padStart(3,'0')+'_'+s.to);
       try{fs.mkdirSync(folder)}catch(e){if(e.code==='EEXIST')continue;throw e}
       for(const [key,content] of result.files){
         const file=path.join(folder,key);
         fs.mkdirSync(path.dirname(file),{recursive:true});
         fs.writeFileSync(file,typeof content==='string'?content:Buffer.from(await content.arrayBuffer()),{flag:'wx'});
       }
       fs.writeFileSync(path.join(folder,'export.json'),JSON.stringify(result.stats,null,2),{flag:'wx'});
       console.log('Saved · '+path.resolve(folder));break;
     }
   }
   console.log(JSON.stringify(result.stats));
 })().catch(e=>{console.error(e.message);process.exitCode=1});
}
