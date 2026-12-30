// Preserve the original local upload and scientific parser paths.
(()=>{
 if(!local?.key||local.desktop!==false)return
 const dialog=document.createElement('dialog')
 dialog.id='annotationBrowser'
 dialog.style.cssText='width:min(760px,92vw);background:#111a22;color:#dce8ef;border:1px solid #425467;border-radius:12px;padding:18px;z-index:50'
 dialog.innerHTML=`<style>#annotationBrowser section{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}#annotationBrowser input{flex:1;min-width:80px}#annotationBrowser option{padding:5px}#annotationBrowser select{width:100%;height:42vh;color:inherit;background:#0b121b}#annotationBrowser output{flex:1;color:#72dfcc}#annotationBrowser::backdrop{background:#0008}</style>
 <strong>Browse Server</strong><section id="places"></section><section><button id="up">↑</button><input aria-label="Server path" id="path"><button id="go">Go</button><button id="star">☆ Pin</button></section>
 <section><input type="search" id="filter" placeholder="Search names…"><button id="tree">Scan subfolders</button></section>
 <select multiple id="files" aria-label="Scientific files"></select>
 <section><output></output><button id="upload">Upload local…</button><button id="cancel">Cancel</button><button id="open">Open</button></section>`
 document.body.append(dialog)
 const q=s=>dialog.querySelector(s),list=q('#files'),note=q('output')
 const api=()=>new VolumeAPI(local.key,directoryKey)
 let batch=0,input,folder,types,places,kind
 const storage=k=>'TS.files.'+k
 const read=k=>{try{return JSON.parse(localStorage.getItem(storage(k)))||[]}catch{return []}}
 const write=(k,v)=>{try{localStorage.setItem(storage(k),JSON.stringify(v))}catch{}}
 function shortcuts(){
  const pins=read('pins')
  q('#star').textContent=pins.includes(folder?.path)?'★ Unpin':'☆ Pin'
  q('#places').replaceChildren(...[...new Set([...places,...pins,...read(kind)])].map(path=>{
   const b=document.createElement('button');b.title=path;b.textContent=(pins.includes(path)?'★ ':'')+path.split('/').pop()
   b.onclick=()=>visit(path);return b
  }))
 }
 function display(){
  const query=q('#filter').value.toLowerCase()
  list.replaceChildren(...(folder?.items||[]).filter(f=>f.name.toLowerCase().includes(query)).map(f=>{
   const op=new Option((f.dir?'▸ ':'')+f.name+(f.link?' → '+f.path:'')+(f.denied?' · Permission denied':''))
   op.entry=f;op.disabled=!!f.denied;return op
  }))
  note.textContent=list.length+' entries · Ctrl / Shift to select'
 }
 async function visit(path,recursive=false){
  const id=++batch
  folder=null;list.replaceChildren();note.textContent='Reading…'
  try{
   const reply=await (await api().request('/stream/files',{path,types,recursive})).json()
   if(id!==batch)return
   folder=reply;q('#path').value=reply.path;q('#up').disabled=!reply.up;q('#filter').value=''
   shortcuts();display()
   if(recursive&&input.id==='relDir')for(const opt of list.options)opt.selected=!opt.entry.dir
  }catch(e){if(id===batch)note.textContent=e.message}
 }
 q('#up').onclick=()=>folder?.up&&visit(folder.up)
 q('#go').onclick=()=>visit(q('#path').value)
 q('#tree').onclick=()=>folder&&visit(folder.path,true)
 q('#path').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();q('#go').click()}}
 q('#filter').oninput=display
 q('#star').onclick=()=>{
  if(!folder)return
  const a=read('pins'),path=folder.path;write('pins',a.includes(path)?a.filter(p=>p!==path):[path,...a].slice(0,12));shortcuts()
 }
 q('#upload').onclick=()=>{dialog.close();input.click()}
 q('#cancel').onclick=()=>dialog.close()
 dialog.onclose=()=>batch++
 dialog.onkeydown=e=>e.stopPropagation()
 list.onchange=()=>note.textContent=list.selectedOptions.length+' selected'
 list.ondblclick=()=>q('#open').click()
 q('#open').onclick=async()=>{
  const files=[...list.selectedOptions].map(o=>o.entry)
  if(files.length===1&&files[0].dir)return visit(files[0].path)
  if(!files.length||files.some(f=>f.dir)||(!input.multiple&&files.length>1)){note.textContent='Select compatible files';return}
  if(files.reduce((s,f)=>s+f.size,0)>256*2**20){note.textContent='Choose a batch up to 256 MiB';return}
  const id=batch,transfer=new DataTransfer()
  try{
   q('#open').disabled=true
   for(const f of files){
    note.textContent='Reading '+f.name
    const r=await api().request('/stream/annotation',{path:f.path})
    const file=new File([await r.blob()],f.name.split('/').pop())
    if(id!==batch)return
    Object.defineProperty(file,'webkitRelativePath',{value:f.name})
    transfer.items.add(file)
   }
   write(kind,[...new Set([folder.path,...read(kind)])].slice(0,4))
   input.files=transfer.files
   input.dispatchEvent(new Event('change',{bubbles:true}))
   dialog.close()
  }catch(e){note.textContent=e.message}finally{q('#open').disabled=false}
 }
 for(const [button,field] of Object.entries({convertBrowse:'convertFiles',modelOpen:'modelFile',relFiles:'relInput',relFolder:'relDir',peetOpen:'peetFiles'})){
  const btn=document.getElementById(button)
  btn.title='Browse Server · Upload local files from the dialog'
  btn.onclick=async()=>{
   input=document.getElementById(field);kind=field;types=(input.accept||'.star').split(',')
   dialog.showModal();places=[];note.textContent='Loading server locations…'
   try{
    places=await(await api().request('/stream/roots',{})).json()
    shortcuts();await visit(read(kind)[0]||places[0])
   }catch(e){note.textContent=e.message}
  }
 }
})()
