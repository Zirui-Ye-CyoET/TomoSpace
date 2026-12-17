document.title+=' · HPC';document.getElementById('open').title='Open node volumes · Shift-click to use local files'
const remotePick=(()=>{
 const get=id=>document.getElementById('rp'+id)
 const dialog=document.getElementById('remotePicker'),pageSize=150
 let kind,listing,visibleRows,page,anchor,resolvePick,busy=false,sequence=0
 const positions={},selection=new Set()
 function status(msg=''){
  get('Status').textContent=msg||(kind==='volumes'?selection.size+' selected · Ctrl / Shift for multiple files':!['mdoc','output'].includes(kind)?'Select a file':kind==='mdoc'?'Select a folder or one MDOC file':'Choose an existing working directory')
  get('OK').disabled=busy||!listing||(!['output','mdoc'].includes(kind)&&!selection.size)
  get('OK').textContent=kind==='volumes'?'Open selected':selection.size?'Use file':'Use folder'
 }
 function finish(value){
  sequence++;dialog.close();resolvePick(value)
 }
 function refresh(){
  const filter=get('Find').value.trim().toLowerCase()
  const pattern=filter.split('*').map(x=>x.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g,'\\$&')).join('.*')
  const match=new RegExp(filter.includes('*')?'^'+pattern+'$':pattern)
  visibleRows=(listing?.entries||[]).filter(x=>match.test(x.name.toLowerCase()))
  const total=visibleRows.length
  page=Math.max(0,Math.min(page,Math.ceil(total/pageSize)-1))
  const rows=get('Rows');rows.replaceChildren()
  if(!total){const empty=document.createElement('p');empty.className='rpEmpty';empty.textContent='No matching files or folders';rows.append(empty)}
  for(const [i,file] of visibleRows.slice(page*pageSize,(page+1)*pageSize).entries()){
   const row=document.createElement('button'),mark=document.createElement('b'),label=document.createElement('span'),size=document.createElement('small')
   row.className='rpFile'+(file.directory?' directory':'')
   row.title=file.path
   label.textContent=file.name;size.textContent=file.directory?'Folder':(file.size/1048576).toFixed(2)+' MiB'
   row.append(mark,label,size);rows.append(row)
   const index=page*pageSize+i
   row.onclick=e=>{
    if(busy)return
    if(file.directory){load(file.path);return}
    if(kind!=='volumes'){const clear=selection.has(file.path);selection.clear();if(!clear)selection.add(file.path)}
    else if(e.shiftKey&&anchor!==null){
     for(const f of visibleRows.slice(Math.min(index,anchor),Math.max(index,anchor)+1))if(!f.directory)selection.add(f.path)
    }else{
     if(selection.has(file.path))selection.delete(file.path);else selection.add(file.path)
     anchor=index
    }
    syncRows()
   }
   if(!file.directory)row.ondblclick=()=>{selection.add(file.path);accept()}
  }
  get('Info').textContent=total+' entries · Page '+(page+1)+' / '+Math.max(1,Math.ceil(total/pageSize))
  get('Prev').disabled=!page;get('Next').disabled=(page+1)*pageSize>=total
  rows.scrollTop=0;syncRows()
 }
 function syncRows(){
  get('Rows').querySelectorAll('.rpFile').forEach((row,i)=>{
   const f=visibleRows[page*pageSize+i],on=selection.has(f.path)
   row.firstChild.textContent=f.directory?'▸':on?'☑':'☐'
   row.setAttribute('aria-pressed',String(on))
  })
  status()
 }
 async function load(path){
  const seq=++sequence
  busy=true;listing=null;get('Rows').replaceChildren();get('Path').value=path
  get('Up').disabled=true;get('Info').textContent='Reading directory…';status('Loading…')
  try{
   const result=JSON.parse(await postLocal('/remote/list',JSON.stringify({kind,path})))
   if(seq!==sequence)return
   listing=result;positions[kind]=listing.path;busy=false
   if(kind!=='volumes')selection.clear()
   get('Up').disabled=!listing.parent;get('Path').value=listing.path;get('Find').value=''
   page=0;anchor=null;refresh()
  }catch(e){
   if(seq!==sequence)return
   busy=false;get('Info').textContent='Directory unavailable';status(e.message)
  }
 }
 async function accept(){
  if(busy||!listing)return
  if(kind!=='volumes'){finish([...selection][0]||listing.path);return}
  if(!selection.size)return
  const seq=++sequence
  busy=true;status('Opening…')
  try{
   const items=JSON.parse(await postLocal('/remote/open',JSON.stringify({kind,files:[...selection]})))
   if(seq===sequence)finish(JSON.stringify(items))
  }catch(e){if(seq===sequence){busy=false;status(e.message)}}
 }
 get('Local').onclick=()=>finish('LOCAL')
 get('Go').onclick=()=>load(get('Path').value)
 get('Path').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();get('Go').click()}}
 get('Find').oninput=()=>{if(listing){page=0;anchor=null;refresh()}}
 get('Data').onclick=()=>load(local.dataRoot)
 get('Work').onclick=()=>load(defaultRoot)
 get('Up').onclick=()=>{if(listing?.parent)load(listing.parent)}
 get('Prev').onclick=()=>{page--;refresh()}
 get('Next').onclick=()=>{page++;refresh()}
 get('All').onclick=()=>{if(listing){for(const f of visibleRows)if(!f.directory)selection.add(f.path);syncRows()}}
 get('None').onclick=()=>{selection.clear();anchor=null;if(listing)syncRows()}
 get('OK').onclick=accept
 get('Cancel').onclick=()=>finish(kind==='volumes'?'[]':'')
 dialog.oncancel=e=>{e.preventDefault();get('Cancel').click()}
 window.addEventListener('keydown',e=>{
  if(!dialog.open)return
  e.stopImmediatePropagation()
  if(e.key==='Enter'&&e.target===get('Path')){e.preventDefault();get('Go').click()}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'&&kind==='volumes'&&!e.target.matches('input')){
   e.preventDefault();get('All').click()
  }
 },true)
 return type=>new Promise(resolve=>{
  resolvePick=resolve;kind=type;selection.clear();anchor=null
  get('Title').textContent={volumes:'Open node volumes',mdoc:'SerialEM metadata',output:'Working directory'}[kind]||'Open node file'
  get('Local').hidden=['volumes','mdoc','output'].includes(kind)
  get('Data').hidden=kind==='output'
  get('All').hidden=kind!=='volumes';get('None').hidden=kind==='output'
  dialog.showModal()
  load(kind==='output'?local.path:positions[kind]||local.dataRoot)
 })
})()

// Preserve local imports alongside the node picker.
for(const id of ['json','segFile','measureFile','maskFile','modelFile','projectInput']){
 const input=document.getElementById(id)
 const localClick=input.click.bind(input)
 input.click=async()=>{
  const name=await remotePick(id)
  if(name==='LOCAL'){localClick();return}
  if(!name)return
  try{
   const res=await fetch('/remote/open',{method:'POST',headers:{'X-TomoSpace':local.key},body:JSON.stringify({kind:id,files:[name]})})
   if(!res.ok)throw Error(await res.text())
   const files=new DataTransfer()
   files.items.add(new File([await res.blob()],name.split(/[\\/]/).pop()))
   input.files=files.files
   input.dispatchEvent(new Event('change',{bubbles:true}))
  }catch(err){document.querySelector('#status').textContent=err.message}
 }
}
