// Workspace filters store predicates. Membership is evaluated against the current catalog.
let savedFilters=[], smartPredicate='', thumbEpoch=0, thumbQueue=[], thumbBusy=false
function smartMatch(r,scope,counts){
 switch(scope){
  case 'favorites':return r.favorite
  case 'recent':return !!r.visited
  case 'todo':return !r.review?.done
  case 'revisit':return r.review?.decision==='Revisit'
  case 'duplicates':return !!r.sample && counts.get(r.sample)>1
  default:return true
 }
}
function visitVolume(t){
 if(libraryDesktop&&t?.library?.id&&catalogRoots.get(t)===directoryKey)
  catalogCall('update',{items:[{id:t.library.id,visit:true}]}).catch(e=>libraryNotice(e.message,true))
}
function smartRows(query){
 const counts=new Map()
 for(const r of libRows)if(r.sample)counts.set(r.sample,(counts.get(r.sample)||0)+1)
 const result=libRows.filter(r=>Runtime.matchRecord(r,query)&&smartMatch(r,query.scope,counts))
 if(query.scope==='recent')result.sort((a,b)=>b.visited.localeCompare(a.visited))
 if(query.scope==='duplicates')result.sort((a,b)=>a.sample.localeCompare(b.sample))
 return result
}
function renderBatches(){
 const groups=new Map(),box=$('#batchRows')
 box.replaceChildren()
 for(const r of libShown){
  const k=r.project+' / '+r.date
  if(!groups.has(k))groups.set(k,{total:0,done:0,keep:0})
  const b=groups.get(k)
  b.total++
  if(r.review?.done)b.done++
  if(r.review?.decision==='Keep')b.keep++
 }
 for(const [key,b] of groups){
  const bar=document.createElement('progress')
  bar.max=b.total;bar.value=b.done
  bar.setAttribute('aria-label',key)
  box.append(libNode('div',key),bar,libNode('div',b.done+' / '+b.total+' done · '+b.keep+' keep'))
 }
}
function setFilters(rows){
 savedFilters=rows
 const list=$('#smartList')
 list.replaceChildren(new Option('Saved filters…',''))
 for(const row of rows)list.add(new Option(row.name,row.name))
}
$('#smartList').onchange=e=>{
 const item=savedFilters.find(x=>x.name===e.target.value)
 if(!item)return
 const q=item.query
 $('#smartName').value=item.name
 libProject=q.project||'';libDate=q.date||''
 $('#libFolderName').value=libProject
 $('#libNot').value=(q.exclude||[]).join(', ')
 $('#libDepth').value=q.maxDepth||''
 $('#libExtraSort').selectedIndex=q.order||0
 $('#libSearch').value=q.text||''
 $('#libFilter').value=(q.tags||[]).join(', ')
 $('#libLogic').value=q.any?'some':'every'
 $('#libStatus').value=q.status||''
 $('#smartScope').value=q.scope||''
 for(const el of $('#libQC').children)el.value=q.qc?.[el.dataset.q]||''
 libSelection.clear();drawLibrary()
 e.target.value=''
}
$('#smartScope').onchange=drawLibrary
$('#smartSave').onclick=libRun(async()=>{
 const name=$('#smartName').value.trim()
 if(savedFilters.some(x=>x.name===name)&&!confirm('Replace filter “'+name+'”?'))return
 setFilters(await catalogCall('saveFilter',{name,query:smartPredicate}))
 libraryNotice('Saved dynamic filter · '+name)
})
$('#smartDelete').onclick=libRun(async()=>{
 const name=$('#smartName').value.trim()
 if(!savedFilters.some(x=>x.name===name))throw Error('Load a saved filter first.')
 if(!confirm('Delete filter “'+name+'”? Volumes will stay in place.'))return
 setFilters(await catalogCall('dropFilter',{name}))
 $('#smartName').value=''
 libraryNotice('Filter removed.')
})
$('#scanSources').onclick=libRun(async()=>{
 let failed=0,done=0
 for(const r of libRows.filter(r=>!r.live&&r.status==='Ready')){
  libraryNotice('Checking source samples · '+(++done))
  try{r.sample=await catalogCall('scan',{id:r.id})}catch{failed++}
 }
 clearLibrary();$('#smartScope').value='duplicates';drawLibrary()
 libraryNotice('Sample matches only. Verify full files before removal. '+failed+' changed or unreadable.',!!failed)
})
$('#relinkFiles').onclick=libRun(async()=>{
 const rows=targets()
 if(rows.some(r=>r.status!=='Offline'||libLoaded(r)))throw Error('Select only offline entries. Close loaded volumes first.')
 if(new Set(rows.map(r=>r.name)).size!==rows.length)throw Error('Relink identical filenames separately.')
 const root=$('#relinkRoot').value,folder=$('#relinkFolder').value.trim().replaceAll('\\','/').replace(/\/+$/,'')
 let items,where
 if(root!==''){
  items=rows.map(r=>({id:r.id,root:Number(root),file:(folder?folder+'/':'')+r.name}))
  where=$('#relinkRoot').selectedOptions[0].text+'/'+folder
 }else{
  const files=JSON.parse(await postLocal('/pick/volumes',''))
  if(!files.length)return
  items=rows.map(r=>{
   const candidates=files.filter(f=>f.name===r.name)
   if(candidates.length!==1)throw Error('Choose exactly one match per name.')
   return {id:r.id,index:candidates[0].index}
  })
  where=files.map(f=>f.label).join('\n')
 }
 if(!confirm('Relink '+items.length+' offline sources using filenames and sampled data? Verify originals first. Saved TSP files stay unchanged.\n'+where))return
 const count=await catalogCall('relink',{items})
 await refreshLibrary();libraryNotice('Reconnected '+count+' sources.')
})
async function loadSmart(){
 setFilters(await catalogCall('collections',{}))
 const roots=$('#relinkRoot')
 roots.replaceChildren(new Option('Choose local files…',''))
 try{
  const paths=JSON.parse(await postLocal('/stream/roots','{}'))
  paths.forEach((p,i)=>roots.add(new Option(p,String(i))))
  if(paths.length&&window.parent!==window&&!local.desktop)roots.selectedIndex=1
 }catch{/* Classic desktop uses the native picker. */}
 roots.onchange=()=>$('#relinkFolder').hidden=roots.value===''
 roots.onchange()
}
async function paintThumbs(){
 if(thumbBusy)return
 thumbBusy=true
 try{
  while(thumbQueue.length&&libraryDialog.open){
   const {canvas,id,epoch}=thumbQueue.shift()
   if(!canvas.isConnected||epoch!==thumbEpoch)continue
   try{
    const image=await catalogCall('thumbnail',{id})
    if(!image||epoch!==thumbEpoch||!canvas.isConnected)continue
    canvas.width=image.w;canvas.height=image.h
    const ctx=canvas.getContext('2d'),im=ctx.createImageData(image.w,image.h),bytes=atob(image.data)
    for(let i=0;i<bytes.length;i++){
     const j=i*4
     im.data[j]=im.data[j+1]=im.data[j+2]=bytes.charCodeAt(i);im.data[j+3]=255
    }
    ctx.putImageData(im,0,0);canvas.hidden=false
   }catch{/* Missing previews must not prevent catalog access. */}
  }
 }finally{thumbBusy=false}
}
const thumbObserver=new IntersectionObserver(entries=>{
 for(const e of entries)if(e.isIntersecting&&e.target.isConnected&&e.target.querySelector("canvas.libThumb")){
  thumbObserver.unobserve(e.target)
  thumbQueue.push({canvas:e.target.querySelector("canvas.libThumb"),id:e.target.dataset.id,epoch:thumbEpoch})
 }
 paintThumbs()
},{root:$('.libScroll'),rootMargin:'100px'})
function smartCells(r,td,name){
 if(!libraryDesktop||libSnapshot||r.live)return
 const star=libNode('button',r.favorite?'★':'☆','libStar')
 star.title=r.favorite?'Remove favorite':'Add favorite'
 star.setAttribute('aria-pressed',!!r.favorite)
 const toggle=libRun(async()=>{
  await catalogCall('update',{items:[{id:r.id,favorite:!r.favorite}]})
  r.favorite=!r.favorite;drawLibrary()
 })
 star.onclick=e=>{e.stopPropagation();toggle()}
 td.append(star)
 if(r.status==='Ready'&&$('#thumbSwitch').checked){
  const canvas=document.createElement('canvas')
  canvas.className='libThumb';canvas.hidden=true;canvas.dataset.id=r.id
  name.prepend(canvas)
  thumbObserver.observe(name)
  name.dataset.id=r.id
 }
 if(smartPredicate.scope==='duplicates')name.append(libNode('small','Group '+r.sample.slice(0,8)))
}
$('#thumbSwitch').onchange=drawLibrary
libraryDialog.addEventListener('close',()=>{thumbObserver.disconnect();thumbEpoch++;thumbQueue=[]})
