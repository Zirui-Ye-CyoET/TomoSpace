// Theme colors affect chrome only. Keep raw pixels, density colors and annotation keys fixed.
const themeMenu=$('#themeMenu')
function setTheme(id, skipServer){
 themeMenu.value=id
 if(!themeMenu.value)themeMenu.value='classic'
 document.documentElement.dataset.theme=themeMenu.value
 try{if(window.parent&&window.parent!==window)window.parent.document.documentElement.dataset.theme=themeMenu.value}catch{}
 try{localStorage.setItem('TomoSpace.theme',themeMenu.value)}catch{}
 try{const w=document.getElementById('workspaceWelcome');if(w&&window._tsApplyTheme)window._tsApplyTheme(w,themeMenu.value)}catch{}
 if(!skipServer&&location.protocol.startsWith('http')){
  try{
   const h={'Content-Type':'application/json'};
   if(typeof local!=='undefined'&&local&&local.key)h['X-TomoSpace']=local.key;
   if(typeof directoryKey==='string'&&directoryKey)h['X-Directory']=directoryKey;
   fetch('/prefs',{method:'POST',headers:h,body:JSON.stringify({theme:themeMenu.value})}).catch(()=>{});
  }catch{}
 }
}
themeMenu.onchange=()=>{setTheme(themeMenu.value);themeMenu.blur()}
try{setTheme(localStorage.getItem('TomoSpace.theme')||'classic',true)}catch{setTheme('classic',true)}

// Workspace layout is independent of the active volume and can be embedded in projects.
const defaultRails=()=>({left:250,right:0,l:false,r:false,focus:false})
let workspace={},workspaceKey='',prefsTimer=0,layoutReady=false,layoutTimer=0
const workspaceMode=()=>oblique.on?'slicer':modOn?'model':enabled?'roi':'navigate'
function layoutData(){
 return {workspace,split:focusSplits,tri:layout3,theme:themeMenu.value,pin:$('#pinImage').checked,auto:$('#autoProject').checked}
}
function layoutWrite(){
 if(!layoutReady)layoutReady=true
 clearTimeout(prefsTimer)
 prefsTimer=setTimeout(()=>{
  const data=JSON.stringify(layoutData())
  try{localStorage.setItem('tomo-layout',data)}catch{}
  if(local)postLocal('/project/layout',data).catch(()=>{})
 },180)
}
function applyLayout(){
 const key=workspaceMode(),cfg=workspace[key]??=defaultRails(),body=document.body
 workspaceKey=key
 const left=cfg.l||cfg.focus?0:clamp(cfg.left,210,Math.min(410,innerWidth*.36))
 const right=cfg.r||cfg.focus?0:clamp(cfg.right||innerWidth*.2,246,Math.min(440,innerWidth*.36))
 body.style.setProperty('--railL',left+'px');body.style.setProperty('--railR',right+'px')
 body.classList.add('uiLayout')
 $('#leftBtn').textContent=left?'◧':'◨'
 $('#rightBtn').textContent=right?'◨':'◧'
 for(const [name,x] of [['compact',cfg.focus],['hideLeft',cfg.l],['hideRight',cfg.r]])body.classList.toggle(name,!!x)
 $('#focusAll').textContent=cfg.focus?'Panels':'Focus'
 $('#modFocus').textContent=$('#focusAll').textContent
 for(const [id,flag] of [['focusAll',cfg.focus],['leftBtn',!!left],['rightBtn',!!right]]){
  $('#'+id).setAttribute('aria-pressed',!!flag);$('#'+id).classList.toggle('on',id==='focusAll'&&!!flag)
 }
}
function importLayout(p){
 if(!p||typeof p!=='object')return
 for(const k of ['navigate','model','roi','slicer']){
  const x=p.workspace?.[k]
  if(x&&Number.isFinite(x.left)&&Number.isFinite(x.right))workspace[k]={left:x.left,right:x.right,l:!!x.l,r:!!x.r,focus:!!x.focus}
  if(typeof p.tri?.[k]==='boolean'&&k!=='slicer')layout3[k]=p.tri[k]
 }
 for(const k of ['three','four']){
  const a=p.split?.[k]
  if(Array.isArray(a)&&a.length===focusSplits[k].length&&a.every(n=>Number.isFinite(n)&&n>=.05&&n<=.95)&&(a.length===2||a[1]<a[2]))focusSplits[k]=a.slice()
 }
 if([...themeMenu.options].some(o=>o.value===p.theme))setTheme(p.theme)
 $('#pinImage').checked=p.pin!==false
 $('#autoProject').checked=p.auto!==false
 applyLayout()
}
function adjustRails(fn){
 const cfg=workspace[workspaceMode()]??=defaultRails()
 fn(cfg);applyLayout();render();layoutWrite()
}
$('#focusAll').onclick=$('#modFocus').onclick=()=>adjustRails(c=>c.focus=!c.focus)
for(const [k,side] of [['l','left'],['r','right']]){
 $('#'+side+'Btn').onclick=()=>adjustRails(c=>{c[k]=c.focus?false:!c[k];c.focus=false})
 const rail=document.createElement('div')
 rail.id=side+'Rail';rail.className='railSizer';rail.title='Drag to resize · Double-click to collapse'
 $('main').append(rail)
 rail.ondblclick=()=>$('#'+side+'Btn').click()
 rail.onpointerdown=e=>{rail.setPointerCapture(e.pointerId);rail.classList.add('hold')}
 rail.onlostpointercapture=()=>rail.classList.remove('hold')
 rail.onpointermove=e=>{
  if(!rail.hasPointerCapture(e.pointerId))return
  const r=$('main').getBoundingClientRect()
  adjustRails(c=>c[side]=clamp(k==='l'?e.clientX-r.left:r.right-e.clientX,210,440))
 }
}
for(const grip of grips)grip.addEventListener('lostpointercapture',layoutWrite)
layoutButton.addEventListener('click',layoutWrite)
themeMenu.addEventListener('change',layoutWrite)
$('#pinImage').onchange=()=>{$('#adjust').open=$('#pinImage').checked;layoutWrite()}
$('#autoProject').onchange=layoutWrite
$('#layoutReset').onclick=()=>{
 workspace={};Object.assign(layout3,{model:true,roi:true,navigate:false})
 Object.assign(focusSplits,{three:[2/3,.5],four:[.6,1/3,2/3]})
 $('#pinImage').checked=true;$('#adjust').open=true;adjustRails(()=>{})
 $('#projectMenu').hidden=true
}
$('#layoutAnalysis').onclick=()=>{
 adjustRails(c=>Object.assign(c,{l:false,r:false,focus:false,left:235,right:380}))
 $('#projectMenu').hidden=true
}
window.addEventListener('resize',()=>{applyLayout();clearTimeout(layoutTimer);layoutTimer=setTimeout(render,30)})
function modeText(){
return Runtime.modeLabel({model:modOn,adding,preview:!!segPreview,contour:ball?(ball.active?'CONTOUR · EDIT':ball.browse?'CONTOUR · BROWSE':'CONTOUR · DRAW'):'',paint:painting,measure:measuring,draw,draft:pending,slice:oblique.on,crop})
}
// TSP2. A reference table preserves identity across history, layers and annotations.
function packSession(root){return Runtime.packSession(root,{views,oblique,segEncode})}
function unpackSession(nodes){return Runtime.unpackSession(nodes,{views,oblique,displayFields})}
const projectID=()=>crypto.randomUUID().replaceAll('-','')
appState.project.id=projectID()
Object.defineProperty(window,'projectBusy',{configurable:true,get:()=>appState.project.busy}) // read-only legacy integration
const projectPanel=$('#projectMenu'),projectField=$('#projectName')
let _toastTimer=0
function showSessionToast(msg,err=false){
 const el=document.getElementById('tsToast')
 if(!el||!msg)return
 el.textContent=msg;el.classList.toggle('error',!!err);el.hidden=false
 el.classList.add('show')
 clearTimeout(_toastTimer)
 _toastTimer=setTimeout(()=>{el.classList.remove('show');setTimeout(()=>{if(!el.classList.contains('show'))el.hidden=true},220)},2600)
}
function syncSessionPill(){
 const rawName=(appState.project.name||projectField?.value||'').trim()
 const label=rawName||'Untitled'
 const dirty=!!appState.project.dirty
 const lblEl=document.getElementById('tsSessionLabel')
 if(lblEl)lblEl.textContent='Session'
 const tabBtn=document.getElementById('tsTabProject')
 if(tabBtn)tabBtn.title='Session: '+label+(dirty?' (unsaved)':'')+' · Ctrl+S'
 const dot=document.querySelector('#tsTabProject .tsDirtyDot')
 if(dot)dot.hidden=!dirty
 const saveBtn=document.getElementById('saveProject')
 if(saveBtn)saveBtn.textContent=dirty?'Save *':'Save'
 const wsEl=document.getElementById('sessionWsMeta')
 if(wsEl){
  const p=local?.path||chosen?.name||''
  const short=p.length>28?'…'+p.slice(-26):p
  wsEl.textContent=short?(local?.desktop===false?'Linux · '+short:short):''
  wsEl.title=p
 }
 const pbtn=document.getElementById('projectsBtn')
 if(pbtn)pbtn.classList.toggle('dirty',dirty)
}
function projectNote(msg,err=false){
 $('#projectStatus').textContent=msg;$('#projectStatus').classList.toggle('error',err)
 $('#projectBadge').textContent=msg;$('#projectsBtn').title=msg
 syncSessionPill()
}
function touchProject(){
 if(!tomos.length||switching)return
 appState.project.touch()
}
function projectAllowed(){
 return !(drag||draw||pending||ruler?.waiting||switching||exporting||writing||capturing||ball||segPreview||polygonDraft||segBusy||movePreview||selectionPending||modTransfer)
}
async function fingerprint(t){
 const f=await middleFile(t)
 if(f.size==null)await f.slice(0,1024).arrayBuffer()
 if(t.digestStamp===t.stamp&&t.digest)return t.digest
 if(local?.streaming&&t.index!=null){
  const head=await f.slice(0,1024).arrayBuffer()
  t.fileSpacing=Science.parseHeader(new DataView(head),f.size).spacing
  const stamp=t.stamp
  const info=JSON.parse(await postLocal('/stream/digest',JSON.stringify({index:t.index,stamp})))
  if(t.stamp!==stamp)throw Error('Source changed during verification')
  t.digestStamp=stamp;t.contentHash=info.contentHash
  return t.digest=info.hash
 }
 if(local?.remote&&t.index!=null){
  const info=JSON.parse(await postLocal('/remote/digest',JSON.stringify({index:t.index})))
  if(info.stamp!==t.stamp)throw Error('Source changed · '+t.name)
  t.digestStamp=info.stamp
  return t.digest=info.hash
 }
 const chunk=8*1024*1024,hashes=new Uint8Array(32*Math.ceil(f.size/chunk))
 const sha=async bytes=>new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
 let first
 const hex=buffer=>Array.from(buffer,x=>x.toString(16).padStart(2,'0')).join('')
 for(let i=0;i<f.size;i+=chunk){
  const end=Math.min(f.size,i+chunk),bytes=await f.slice(i,end).arrayBuffer()
  if(bytes.byteLength!==end-i)throw Error('Incomplete source · '+t.name)
  hashes.set(await sha(bytes),i/chunk*32)
  // A second digest ignores only MRC CELLA, retaining every density and axis byte.
  if(i===0&&bytes.byteLength>=1024){
   const header=new DataView(bytes,0,1024)
   t.fileSpacing=Science.parseHeader(header,f.size).spacing
   new Uint8Array(bytes,40,12).fill(0)
   first=await sha(bytes)
  }
 }
 t.digest=hex(await sha(hashes))
 if(first){hashes.set(first);t.contentHash=hex(await sha(hashes))}
 t.digestStamp=t.stamp
 return t.digest
}

