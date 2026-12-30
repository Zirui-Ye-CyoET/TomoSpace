// Each request owns its worker; closing or cancelling never mutates the active model.
function particleWorker(op,data,name,progress=()=>{},signal){
 const task=deskTask(name);
 task.state='Running';
 return new Promise((resolve,reject)=>{
   let worker;
   const finish=(error,result)=>{
     worker?.terminate();signal?.removeEventListener('abort',cancel);
     task.finish(error?.message||(op==='verify'?'Verified':'Complete'),!!error);
     task.cancel=null;
     if(error)reject(error);else resolve(result);
   };
   const cancel=()=>finish(Error('Cancelled'));
   task.cancel=cancel;
   if(signal?.aborted)return cancel();
   signal?.addEventListener('abort',cancel);
   try{
     worker=new Worker(new URL('modules/02e-convert.js',location.href));
     worker.onerror=e=>finish(Error(e.message||'Worker unavailable. Open TomoSpace via the launcher.'));
     worker.onmessage=({data:d})=>{
       if(d.state){task.state=d.state;progress(d.state);return}
       finish(d.error?Error(d.error):null,d.result);
     };
     worker.postMessage({op,data});
   }catch(e){finish(e)}
 });
}
async function saveParticleJob(files,format,report){
 if(!report.verified)throw Error('Unverified export');
 const details={version:1,created:new Date().toISOString(),format,...report};
 const root=chosen,dir=directoryKey;
 if(!root&&!serverActive()){
   const zip=roiArchive(format.startsWith('relion')||format==='split'?'RELION/':'');
   for(const [k,v] of files)await zip.add(k,new Blob([v]));
   await zip.add('export.json',new Blob([JSON.stringify(details,null,2)]));
   const name='job_'+Date.now()+'_'+format+'.zip';
   downloadBlob(name,zip.finish());return 'Download · '+name;
 }
 const names=new Set();
 const flatten=k=>{
   const parts=k.split('/');
   if(parts.length===2&&parts[1].startsWith(parts[0]+'.'))return parts[1];
   return k.replaceAll('/','__');
 };
 const flat=files.map(([k,v])=>{
   const key=flatten(k);
   if(names.has(key.toLowerCase()))throw Error('Duplicate output name');
   names.add(key.toLowerCase());return [key,v];
 });
 details.files=details.files.map(x=>({...x,path:flatten(x.path)}));
 flat.push(['export.json',JSON.stringify(details,null,2)]);
 let job,folder;
 if(root){
   const base=await root.getDirectoryHandle('Export',{create:true});
   for(let n=1;n<=99999;n++){
     const key='job'+String(n).padStart(3,'0')+'_'+format;
     try{await base.getDirectoryHandle(key);continue}catch(e){if(e.name!=='NotFoundError')throw e}
     folder=await base.getDirectoryHandle(key,{create:true});job=key;break;
   }
   if(!folder)throw Error('Export directory is full');
 }else job=await postLocal('/particle-export/'+format,'',dir);
 for(const [key,value] of flat){
   if(dir!==directoryKey||root!==chosen)throw Error('Workspace changed. Incomplete export: '+job);
   const blob=new Blob([value]);
   if(root)await writeNew(folder,key,blob);
   else await postLocal('/save/'+job+'/'+encodeURIComponent(key),blob,dir);
 }
 return saveReceipt('Export',job+(flat.length===2?'/'+flat[0][0]:''));
}
const exchangeUI=(()=>{
 const converter=deskDialog('particleConverter','Particle Converter',`
 <section><button id="convertBrowse">Add files…</button><button id="convertClear">Clear</button>
 <input hidden multiple id="convertFiles" type="file" accept=".star,.csv,.mod,.point,.pts,.xyz">
 <pre id="convertNames"></pre>
 <p>Add STAR and tomograms.star, or a point file with optional MOTL. New tables use refined centers and local IDs.</p>
 <label>Output<select id="convertTo"><option value="relion5">Relion5 star</option><option value="relion3">Relion3 star</option><option value="peet">PEET +Z</option></select></label>
 <label>Reference XYZ<input id="convertDims" placeholder="From tomograms.star"></label>
 <label>Bin-1 Å/px<input id="convertPixel" type="number" step="any"></label>
 <label>Point tomogram<input id="convertName" placeholder="File stem"></label>
 <label>Input bin<input id="convertIn" type="number" step="any" placeholder="STAR sampling or output bin"></label>
 <label>Output bin<input id="convertOut" type="number" step="any" value="1"></label>
 <label>Subtract MOTL offsets<input id="convertSubtract" type="checkbox"></label>
 <label>Legacy MOD XY +0.5<input id="convertHalf" type="checkbox"></label>
 <label>Confirm display sampling<input id="convertDisplay" type="checkbox"></label>
 <label>Keep out-of-grid centers<input id="convertOutside" type="checkbox"></label>
 <button id="convertPreview">Preview</button><button id="convertSave">Convert</button><button id="convertCancel" disabled>Cancel job</button>
 <pre id="convertResult" role="status"></pre></section>`);
 let files=[],active;
 const result=$('#convertResult');
 $('#convertBrowse').onclick=()=>$('#convertFiles').click();
 function refresh(){
   $('#convertNames').textContent=files.map(f=>f.name).join('\n')||'No files selected';
   result.textContent='';
 }
 $('#convertClear').onclick=()=>{files=[];refresh()};
 $('#convertFiles').onchange=e=>{files.push(...e.target.files);e.target.value='';refresh()};
 converter.onclose=$('#convertCancel').onclick=()=>active?.abort();
 const act=save=>async()=>{
   if(active)return;
   const v=k=>$('#convert'+k).value.trim(),c=k=>$('#convert'+k).checked;
   const s={to:v('To'),size:v('Dims')?v('Dims').split(/[,\s]+/).map(Number):null,pixel:+v('Pixel'),inputBin:+v('In'),bin:+v('Out'),name:v('Name'),
     half:c('Half'),subtract:c('Subtract'),acceptOutside:c('Outside'),acceptDisplay:c('Display')};
   if(!files.length||!(s.bin>0)||v('In')&&!(s.inputBin>0)){result.textContent='Select files and check binning.';return}
   const dir=directoryKey;
   active=new AbortController();
   const lock=busy=>{for(const el of converter.querySelectorAll('section input,section select,section button'))el.disabled=el.id==='convertCancel'?!busy:busy};
   lock(true);
   try{
     const out=await particleWorker('convert',{files,settings:s},'Particle converter',msg=>result.textContent=msg,active.signal);
     if(dir!==directoryKey)throw Error('Workspace changed');
     const msg=out.stats.count+' verified · '+out.stats.maxPixel.toExponential(2)+' px · '+out.stats.maxAngleDeg.toExponential(2)+'°\n'+out.files.map(x=>x[0]).join('\n');
     result.textContent=save?await saveParticleJob(out.files,s.to,out.stats)+'\n'+msg:msg;
   }catch(e){result.textContent=e.message}finally{active=null;lock(false)}
 };
 $('#convertPreview').onclick=act(false);$('#convertSave').onclick=act(true);
 refresh();
 const prefs=['relVersion','relOut','ioLayout','ioOrigin','ioMode','relRoll','rollSeed','relAngle','relFlip','relTangent','peetBin','peetOffsets','modHalf','motlSubtract'];
 const builtins={'Relion5 star':{relVersion:'5'},'Relion3 star · Bin 4':{relVersion:'3',relOut:'4'},'PEET +Z':{ioLayout:'peet'}};
 const select=$('#exchangePreset'),key='TomoSpace.exchange.v1';
 const defaults=Object.fromEntries(prefs.map(k=>[k,$('#'+k).type==='checkbox'?$('#'+k).checked:$('#'+k).value]));
 let custom={};try{custom=JSON.parse(localStorage.getItem(key)||'{}')||{}}catch{}
 function options(){
   select.replaceChildren(new Option('Choose preset…',''));
   for(const name of Object.keys({...builtins,...custom}))select.add(new Option(name,name));
 }
 options();
 select.onchange=()=>{
   if(!select.value)return;
   const values={...defaults,...(custom[select.value]||builtins[select.value])};
   for(const k of prefs){
     const el=$('#'+k);
     if(el.type==='checkbox')el.checked=!!values[k];else el.value=values[k];
   }
   relScopeChange();touchProject();relMsg('Preset applied. Verify grid and sampling before use.');
 };
 $('#saveExchangePreset').onclick=()=>{
   const name=$('#exchangeName').value.trim();
   if(!name||name in builtins||name in custom)return relMsg('Choose a new preset name.');
   custom[name]=Object.fromEntries(prefs.map(k=>[k,$('#'+k).type==='checkbox'?$('#'+k).checked:$('#'+k).value]));
   try{localStorage.setItem(key,JSON.stringify(custom));options();select.value=name;relMsg('Saved on this browser.')}catch{relMsg('Browser storage unavailable.')}
 };
 $('#removeExchangePreset').onclick=()=>{
   if(Object.hasOwn(custom,select.value)&&confirm('Remove this preset?')){
     delete custom[select.value];localStorage.setItem(key,JSON.stringify(custom));options();
   }
 };
 $('#openConverter').onclick=()=>converter.showModal();
 if(location.hash==='#converter')converter.showModal();
 return {open:()=>converter.showModal()};
})();
