const Lab99=(()=>{
 const G=LabGeometry,W=Workspace99,dlg=document.createElement('dialog')
 dlg.id='lab99'
 dlg.innerHTML=`<header><b>Workspace</b><button data-tab="p">Particle Gallery</button><button data-tab="s">Labels & instances</button><button data-tab="m">Surfaces</button><button data-tab="f">Filament</button><button data-tab="v">Versions</button><button data-do="close">Close</button></header><div class="body99"></div><footer role="status"></footer>`
 document.body.append(dlg)
 const q=s=>dlg.querySelector(s),body=q('.body99'),note=s=>q('footer').textContent=s
 const el=k=>q('[data-field="'+k+'"]'),val=k=>el(k).value,num=k=>el(k).valueAsNumber
 const field=(k,label,type='number',v='')=>'<label>'+label+' <input data-field="'+k+'" type="'+type+'" step="any" value="'+v+'"></label>'
 const btn=(k,t)=>'<button data-do="'+k+'">'+t+'</button>'
 const sel=(k,values)=>'<select aria-label="'+k+'" data-field="'+k+'">'+values.map(v=>'<option>'+v+'</option>').join('')+'</select>'
 const tools=(...a)=>'<div class="tools99">'+a.join('')+'</div>'
 const element=(tag,parent,text)=>{const a=document.createElement(tag);if(text!=null)a.textContent=text;parent.append(a);return a}
 const tick=()=>new Promise(r=>setTimeout(r,0))
 let owner,src,scope,data,tab,serial=0,page=0,selected=new Set(),rows=[],shown=[],analysis,mesh,section,zoom=1
 const context=()=>JSON.stringify([currentTomo?.versionKey,currentTomo?.variant?.name,D,metric(),volume?.offsetXYZ])
 function valid(id=serial){
  if(id!==serial||!dlg.open||owner!==currentTomo||src!==volume||context()!==scope)throw Error('Workspace changed. Reopen this tool.')
 }
 const actions={}
 function open(k){
  if(dlg.open)return
  if(!volume||!currentTomo||annDraft||drag||segBusy||segPreview||polygonDraft||ball){
   const t='Open a tomogram and finish pending edits first.'
   if(typeof modelStatus!=='undefined')modelStatus.textContent=t
   segMsg(t);return
  }
  owner=currentTomo;src=volume;scope=context()
  const spaces=sourceGrid(owner).lab99??=[]
  data=spaces.find(d=>d.scope===scope)
  if(!data){data={scope,groups:[],meshes:[],log:[]};spaces.push(data)}
  selected=new Set((modOn?selectedEntries():[]).filter(x=>!x.o.type).map(x=>Runtime.identify(x.o).records[x.i].uid))
  analysis=mesh=section=null
  dlg.showModal();show(k)
 }
 function log(action,details){
  data.log.push({time:new Date().toISOString(),action,details})
  touchProject()
 }
 function show(k){
  if(k!=='s'&&!modOn){modelMode(true);if(!modOn)return note('Finish pending edits in Navigate first.')}
  serial++;tab=k;page=0;body.replaceChildren();note('Ready')
  for(const b of dlg.querySelectorAll('[data-tab]'))b.classList.toggle('on',b.dataset.tab===k)
  ;({p:gallery99,s:labels,m:surfaces,f:filament,v:versions})[k]()
 }
 dlg.onclose=()=>{if(dlg.open)return;serial++;body.replaceChildren();analysis=mesh=section=null}
 dlg.onkeydown=e=>{
  e.stopPropagation()
  if(e.target.matches('input,select')||e.ctrlKey||e.altKey||e.metaKey)return
  if(tab==='p'){
   const action={z:'Rejected',x:'Uncertain',c:'Accepted',ArrowRight:'next',ArrowLeft:'prev'}[e.key.toLowerCase()]||({ArrowRight:'next',ArrowLeft:'prev'})[e.key]
   if(action){e.preventDefault();run(action)}
  }
 }
 async function run(k){
  const id=serial
  try{valid();await actions[k](id)}catch(e){if(id===serial)note(e.message)}
 }
 dlg.onclick=e=>{
  const b=e.target.closest('button')
  if(!b)return
  if(b.dataset.do==='close')return dlg.close()
  if(b.dataset.tab)return show(b.dataset.tab)
  if(b.dataset.do)run(b.dataset.do)
 }
 function entries(){
  const out=[]
  for(const o of objects)if(!o.type&&W.live(o))Runtime.identify(o).records.forEach((r,i)=>{
   const meta=ParticleStyle.metadata(o,r)
   const short='PT_'+String(i+1).padStart(4,'0')
   out.push({o,i,r,short,uid:r.uid,p:o.items[i][0],meta,cls:meta.cls,qc:W.review(r),prob:meta.score,log:meta.logLike,tm:r.tmScore,custom:r.userScore})
  })
  return out
 }
 function activeRows(){
  const a=rows.filter(x=>selected.has(x.uid))
  if(!a.length)throw Error('Select particles first.')
  return a
 }
 const scoreKey=()=>['prob','log','tm','custom','distance','density','angle'][el('metric').selectedIndex]
 function gallery99(){
  rows=entries()
  body.innerHTML=tools(sel('set',['All sets']),sel('class',['All classes']),sel('qc',['All reviews','Accepted','Rejected','Uncertain','Unreviewed']),sel('use',['Included','Excluded','All states']),sel('layout',['Orthogonal','Pose aligned','Table']),field('span','Width nm','number',24))+
   tools(sel('metric',['RELION probability','Log likelihood','Template map','Custom score','Mask distance Å','Local density','Angle deviation']),field('low','Min'),field('high','Max'),sel('order',['Descending','Ascending']),btn('metrics','Read preview metrics'),sel('map',['Score map']),btn('sample','Sample map'))+
   tools(btn('page','Select page'),btn('all','Select filtered'),btn('invert','Invert filtered'),btn('unrate','Clear rating'),btn('none','Clear'),btn('compare','Selected only'),field('name','Selection','text'),btn('save','Save IDs'),btn('dynamic','Save filter'),sel('groups',['Saved selections']),sel('logic',['Replace','Union','Intersect','Subtract']),btn('load','Load'),btn('forget','Remove'))+
   tools(btn('Rejected','Z Reject'),btn('Uncertain','X Uncertain'),btn('Accepted','C Accept'),btn('exclude','Exclude'),btn('restore','Include'),field('value','Score'),btn('assign','Assign'),btn('locate','Locate'),btn('link','Use in 3D'),btn('prev','←'),btn('next','→'))+
   '<div class="notice99"></div><div class="list99"></div>'
  const [top,metrics,groups,review]=body.querySelectorAll('.tools99')
  const details=document.createElement('details')
  element('summary',details,'Filters, scores & saved selections')
  top.after(details);details.append(metrics,groups)
  for(const k of ['page','all','none','compare'])review.prepend(q('[data-do='+k+']'))
  for(const k of ['assign','invert','unrate'])groups.append(q('[data-do='+k+']'))
  groups.append(el('value').parentNode)
  for(const o of objects)if(!o.type&&W.live(o))el('set').add(new Option(o.name,o.uid))
  for(const n of new Set(rows.map(x=>x.cls)))el('class').add(new Option('Class '+n,String(n)))
  for(const g of data.groups)el('groups').add(new Option(g.name+(g.filter?' · live':''),g.id))
  for(const [i,a] of (sourceGrid(owner).auxiliary||[]).entries())if(a.kind==='Score'&&!a.relative)el('map').add(new Option(a.name,String(i)))
  for(const k of ['set','class','qc','use','layout','span','metric','low','high','order'])el(k).onchange=()=>{page=0;paint()}
  paint()
 }
 const filter=()=>({set:el('set').selectedIndex?val('set'):null,cls:el('class').selectedIndex?val('class'):null,qc:el('qc').selectedIndex?val('qc'):null,use:val('use'),key:scoreKey(),lo:val('low')===''?null:num('low'),hi:val('high')===''?null:num('high')})
 function matches(x,f){
  return (!f.set||x.o.uid===f.set)&&(!f.cls||String(x.cls)===f.cls)&&(!f.qc||x.qc===f.qc)&&(f.use==='All states'||!!x.r.excluded===(f.use==='Excluded'))&&
   ((f.lo==null&&f.hi==null)||Number.isFinite(x[f.key])&&(f.lo==null||x[f.key]>=f.lo)&&(f.hi==null||x[f.key]<=f.hi))
 }
 const fmt=n=>Number.isFinite(n)?+n.toFixed(3):'—'
 function summary(){
  const a=W.audit(objects)
  note(shown.length+' matches · '+selected.size+' selected across pages · '+a.excluded+' excluded · '+a.rejected+' rejected but included · page '+(page+1)+' / '+Math.max(1,Math.ceil(shown.length/per())))
 }
 const per=()=>val('layout')==='Table'?60:12
 function paint(){
  const f=filter(),k=f.key,list=q('.list99'),only=q('[data-do=compare]').classList.contains('on')
  shown=rows.filter(x=>matches(x,f)&&(!only||selected.has(x.uid)))
  shown.sort((a,b)=>!Number.isFinite(a[k])?+Number.isFinite(b[k]):!Number.isFinite(b[k])?-1:(a[k]-b[k])*(el('order').selectedIndex?1:-1))
  page=clamp(page,0,Math.max(0,Math.ceil(shown.length/per())-1))
  list.replaceChildren()
  const table=val('layout')==='Table',grid=element(table?'table':'div',list)
  if(table){
   const tr=element('tr',grid)
   for(const h of ['Set','ID','XYZ vox','Class','Probability','Log L','TM','Custom','Review','Inclusion'])element('th',tr,h)
  }else grid.className='cards99'
  for(const x of shown.slice(page*per(),(page+1)*per())){
   const b=element(table?'tr':'button',grid)
   b.dataset.uid=x.uid
   if(table){
    for(const v of [x.o.name,x.meta.id,x.p.map(fmt).join(' '),x.cls,...[x.prob,x.log,x.tm,x.custom].map(fmt),x.qc,x.r.excluded?'Excluded':'Included'])element('td',b,v)
   }else{
    const aligned=val('layout')==='Pose aligned'&&x.r.tail
    const frame=aligned?ScientificIO.relFrame(x.r,metric()):[[1,0,0],[0,1,0],[0,0,1]]
    const pitch=clamp(num('span')||24,.1,500)*10/80
    const axes=frame.map(v=>v.map((n,i)=>n*pitch/metric()[i]))
    const wrap=element('div',b);wrap.style.display='flex'
    for(const [i,j,t] of [[0,1,'XY'],[0,2,'XZ'],[1,2,'YZ']]){
     const half=Math.ceil(42*Math.max(...metric().map((_,k)=>Math.abs(axes[i][k])+Math.abs(axes[j][k]))))+2
     if(volume.streaming&&D.reduce((n,d)=>n*Math.min(d,2*half+2),1)>4194304){element('small',wrap,'Reduce width for streamed previews.');break}
     const c=annThumb(x.p,[i,j,3-i-j],(aligned?'*':'')+t,axes,1)
     c.style.width='33.33%';wrap.append(c)
    }
    element('div',b,x.short+' · C'+x.cls);b.title=x.o.name+' · '+x.meta.id+' · '+x.uid
    element('small',b,x.qc+' · '+fmt(x[k])+(x.r.excluded?' · excluded':'')+(!x.r.tail?' · center':!x.r.side?' · axis only':''))
   }
   b.classList.toggle('on',selected.has(x.uid))
   b.onclick=()=>{if(selected.has(x.uid))selected.delete(x.uid);else selected.add(x.uid);b.classList.toggle('on',selected.has(x.uid));summary()}
   b.ondblclick=()=>{selected=new Set([x.uid]);run('locate')}
  }
  q('.notice99').textContent='Double-click to locate. Reviews and inclusion are independent. * Pose-aligned sections. Axis-only picks have no measured roll.'
  summary()
 }
 actions.prev=()=>{page--;paint()}
 actions.next=()=>{page++;paint()}
 actions.page=()=>{for(const x of shown.slice(page*per(),(page+1)*per()))selected.add(x.uid);paint()}
 actions.all=()=>{for(const x of shown)selected.add(x.uid);paint()}
 actions.none=()=>{selected.clear();paint()}
 actions.invert=()=>{for(const x of shown)if(!selected.delete(x.uid))selected.add(x.uid);paint()}
 actions.compare=()=>{q('[data-do=compare]').classList.toggle('on');page=0;paint()}
 function remember(live){
  const name=val('name').trim()
  if(!name)throw Error('Name this selection.')
  const f=filter()
  if(live&&q('[data-do=compare]').classList.contains('on'))throw Error('Save IDs for a selection-only view.')
  if(live&&['distance','angle','density'].includes(f.key)&&(f.lo!=null||f.hi!=null))throw Error('Save IDs for transient cleaning metrics.')
  const g={id:Runtime.annotationId(),name,...live?{filter:f}:{ids:activeRows().map(x=>x.uid)}}
  data.groups.push(g);el('groups').add(new Option(name,g.id));el('groups').value=g.id
  log('save selection',name);note('Saved · '+name)
 }
 actions.save=()=>remember(false);actions.dynamic=()=>remember(true)
 function group(){
  const g=data.groups.find(g=>g.id===val('groups'))
  if(!g)throw Error('Choose a saved selection.')
  return g
 }
 actions.forget=()=>{const g=group();data.groups.splice(data.groups.indexOf(g),1);el('groups').remove(el('groups').selectedIndex);log('remove selection',g.name)}
 actions.load=()=>{
  const g=group(),ids=new Set(g.ids),found=rows.filter(x=>g.filter?matches(x,g.filter):ids.has(x.uid))
  selected=new Set(W.combine(selected,found.map(x=>x.uid),val('logic').toLowerCase()));paint()
  if(!g.filter&&found.length<ids.size)note((ids.size-found.length)+' unavailable IDs · '+selected.size+' selected')
 }
 function choose(link){
  const a=activeRows(),x=a[0]
  if(!modOn)modelMode(true)
  if(!modOn||!objects.includes(x.o))throw Error('Open Model first.')
  if(!inCrop(x.p))throw Error('Selected particle is outside the current crop.')
  dlg.close();modSelection=new Set(a.map(v=>v.o.items[v.i]));modAnchor=x.o.items[x.i]
  modChoose(x.o,x.i,true,null,true)
  if(link)$('#modelParticles').click()
 }
 actions.link=()=>choose(true);actions.locate=()=>choose(false)
 function change(k,fn,a=activeRows()){
  const edit=a.filter(x=>!x.o.locked)
  if(!edit.length)throw Error('No unlocked particles selected.')
  modRemember()
  for(const x of edit){fn(x);x.qc=W.review(x.r);x.custom=x.r.userScore;x.tm=x.r.tmScore}
  log(k,edit.map(x=>x.uid));modUpdate();paint()
  if(edit.length!==a.length)note('Skipped '+(a.length-edit.length)+' locked particles')
 }
 for(const v of ['Accepted','Uncertain','Rejected'])actions[v]=()=>change(v,x=>x.r.qc=v)
 actions.unrate=()=>change('unrate',x=>x.r.qc='')
 actions.exclude=()=>change('exclude',x=>x.r.excluded??=['manual'])
 actions.restore=()=>change('restore',x=>delete x.r.excluded)
 actions.assign=()=>{const n=num('value');if(!Number.isFinite(n))throw Error('Enter a numerical score.');change('custom score',x=>x.r.userScore=n)}
 actions.metrics=()=>{
  const s=CleaningPro.current()
  if(!s)throw Error('Run Cleaning Pro first and leave the panel open.')
  const values=new Map(s.refs.map(({r},i)=>[r,s.results[i]]))
  for(const x of rows){
   const m=values.get(x.r)
   x.distance=m?.dist_to_mask_A;x.angle=m?.angleDevDeg;x.density=m?.localDensity
  }
  paint()
 }
 actions.sample=async id=>{
  const a=sourceGrid(owner).auxiliary?.[val('map')],r=activeRows(),rev=modelRevision
  if(!a||owner.variant||resampledGrid(owner)||volume.offsetXYZ?.some(Boolean))throw Error('Choose an aligned score map on the original grid.')
  const scores=await mapValues(await openAuxiliary(a),r.map(x=>x.p),volume,new AbortController().signal)
  valid(id);if(rev!==modelRevision)throw Error('Picks changed. Retry.')
  const map=new Map(r.map((x,i)=>[x,scores[i]]))
  change('sample '+a.name,x=>{x.r.tmScore=map.get(x);x.r.tmSource=a.name},r)
 }
 const sheet=text=>{const a=element('div',body,text);a.className='sheet99';return a}
 async function save(name,blob){
  if(chosen||serverActive())note('Saved · '+await saveLocal(name,blob,'Model'))
  else{downloadBlob(name,blob);note('Downloaded · '+name)}
 }
 function labels(){
  body.innerHTML=tools(sel('layer',['Choose label']),btn('activate','Activate'),btn('fork','Duplicate'),btn('scan','Analyze instances'))+
   tools(sel('aux',['Linked mask']),sel('predicate',['Positive','Label ID','Above','Range']),field('min','ID / min','number',1),field('max','Max','number',2),btn('importLabel','Import as editable label'))
  for(const [i,l] of layers.entries())el('layer').add(new Option(l.name+' · '+l.strokes.length,i))
  el('layer').selectedIndex=layers.indexOf(activeLayer)+1
  for(const [i,a] of (sourceGrid(owner).auxiliary||[]).entries())if(a.kind==='Mask'&&!a.relative)el('aux').add(new Option(a.name,i))
  el('layer').onchange=()=>{analysis=null;instances()}
  sheet('Current crop and Z range · 6-connected components · area includes cut faces. Import and filtering create separate labels. Large masks are processed in slabs.')
  element('div',body).className='instances99'
  instances()
 }
 function layer(){
  const l=layers[val('layer')]
  if(!l)throw Error('Choose a label.')
  return l
 }
 actions.activate=()=>{activeLayer=layer();paintChange();touchProject();note('Activated '+activeLayer.name)}
 function derive(name,strokes,origin){
  newDerivedLayer(name,strokes,origin)
  log('label',{name,uid:activeLayer.uid,origin});analysis=null;show('s')
 }
 actions.fork=()=>{const l=layer();derive(l.name+' copy',structuredClone(l.strokes),{parent:l.uid,operation:'copy'})}
 async function readSlab(input,lo,hi){
  const [x,y,z]=lo,[X,Y,Z]=hi
  if(input.index!=null){
   const block=await window.fetchSubvolume(input,x,X,y,Y,z,Z)
   if(!block||block.nx!==X-x||block.ny!==Y-y||block.nz!==Z-z)throw Error('Cannot read mask slab.')
   return block.data
  }
  const file=await middleFile(input,new AbortController().signal),head=new DataView(await file.slice(0,1024).arrayBuffer())
  const {offset,stride,bytes,mode,le}=Science.parseHeader(head,file.size)
  const method={0:head.getInt32(152,le)===1146047817&&!(head.getInt32(156,le)&1)?'getUint8':'getInt8',1:'getInt16',2:'getFloat32',6:'getUint16',12:'getFloat16'}[mode]
  if(!DataView.prototype[method]||stride[0]!==1)throw Error('Use the workstation for this axis order or data type.')
  const out=new Float32Array((X-x)*(Y-y)*(Z-z))
  let n=0
  for(let k=z;k<Z;k++){
   const start=offset+bytes*(x+y*stride[1]+k*stride[2])
   const v=new DataView(await file.slice(start,start+bytes*((Y-y-1)*stride[1]+X-x)).arrayBuffer())
   for(let j=y;j<Y;j++)for(let i=x;i<X;i++)out[n++]=v[method](bytes*((j-y)*stride[1]+i-x),le)
  }
  return out
 }
 async function slabs(id,box,read){
  const [lo,hi]=box,[w,h]=lengths(box),rev=paintRevision
  for(const [a,b] of G.slabs(box)){
   valid(id);note('Processing plane '+(1+a[2]-lo[2])+' / '+(hi[2]-lo[2]))
   await tick();valid(id)
   await read(a,b,w,h)
   valid(id)
   if(rev!==paintRevision||String(viewBox())!==String(box))throw Error('Grid or label changed. Retry.')
  }
 }
 actions.importLabel=async (id,automatic=false)=>{
  const a=sourceGrid(owner).auxiliary?.[val('aux')],box=viewBox(),strokes=[]
  const distinct=new Set()
  if(!a||owner.variant||resampledGrid(owner)||volume.offsetXYZ?.some(Boolean))throw Error('Select a linked calibrated mask on the original grid.')
  const mode=val('predicate'),min=num('min'),max=num('max')
  if(mode!=='Positive'&&!Number.isFinite(min)||mode==='Range'&&!(max>=min))throw Error('Invalid limits.')
  const raw=await openAuxiliary(a),input=raw instanceof Blob?{file:raw}:raw
  await mapValues(input,[box[0]],src,new AbortController().signal)
  await slabs(id,box,async (lo,hi,w,h)=>{
   const v=await readSlab(input,lo,hi),mask=new Uint8Array(w*h)
   let n=0
   for(let z=lo[2];z<hi[2];z++){
    for(let i=0;i<mask.length;i++){
     const x=v[n++]
     if(!Number.isFinite(x))throw Error('Non-finite mask values.')
     if(x>0&&distinct.size<2)distinct.add(x)
     mask[i]=mode==='Positive'?x>0:mode==='Label ID'?x===min:mode==='Above'?x>min:x>=min&&x<=max
    }
    const s=planeStroke(mask,[0,1,2],z,box,'Import')
    if(s)strokes.push(s)
   }
  })
  if(automatic&&distinct.size>1){el('predicate').value='Label ID';throw Error('Multiple positive values. Choose a label ID or threshold, then import.')}
  derive(a.name+' '+mode+(mode==='Label ID'?' '+min:''),strokes,{source:a.name,mode,min,max,box})
 }
 actions.scan=async id=>{
  const l=layer(),box=viewBox(),c=G.components(box,annSpacing())
  await slabs(id,box,(lo,hi,w,h)=>{
   const v=selectionGrid(lo,hi,lengths([lo,hi]),l)
   for(let z=lo[2],i=0;z<hi[2];z++,i+=w*h)c.add(v.subarray(i,i+w*h),z)
  })
  if(l!==layer())throw Error('Label selection changed.')
  analysis={...c.finish(),layer:l,rev:paintRevision}
  instances();note(analysis.items.length+' instances')
 }
 function checked(){
  if(!analysis||analysis.layer!==layer()||analysis.rev!==paintRevision||String(analysis.box)!==String(viewBox()))throw Error('Analyze the label again.')
  return analysis
 }
 function instances(){
  const box=q('.instances99');box.replaceChildren()
  if(!analysis?.items.length)return
  box.innerHTML=tools(field('instance','Instance','number',analysis.items[0].id),btn('go','Locate'),btn('isolate','Isolate'),btn('drop','Remove'),btn('surface','Create surface'),btn('csv','Statistics CSV'))+
   tools(field('count','Min voxels','number',1),btn('size','Keep ≥ min'),btn('centers','Centers ≥ min → Particles'))
  const t=element('table',box),head=element('tr',t)
  for(const h of ['ID','Voxels','Center XYZ','Volume nm³','Area nm²','Bounds [lo, hi)'])element('th',head,h)
  for(const x of analysis.items.slice(0,500)){
   const r=element('tr',t)
   for(const v of [x.id,x.n,x.center.map(fmt).join(' '),fmt(x.volume),fmt(x.area),x.lo+' → '+x.hi])element('td',r,v)
   r.onclick=()=>el('instance').value=x.id
  }
  box.insertAdjacentHTML('beforeend',tools(sel('regions',['All regions','Largest region','ID list','Min voxels']),field('regionIDs','IDs','text'),btn('many','Preview surfaces')))
  if(analysis.items.length>500)element('p',box,'Largest 500 shown. Enter any ID from the CSV.')
 }
 function component(){
  const a=checked().items.find(x=>x.id===num('instance'))
  if(!a)throw Error('Unknown instance.')
  return a
 }
 function jump(point){if(!inCrop(point))return note("Outside crop.");dlg.close();P=point.map(Math.round);render();updatePanel()}
 actions.go=()=>jump(component().center)
 actions.csv=()=>save('instances.csv',new Blob(['id,voxels,x,y,z,volume_nm3,area_nm2,x0,y0,z0,x1,y1,z1\n'+checked().items.map(x=>[x.id,x.n,...x.center,x.volume,x.area,...x.lo,...x.hi].join(',')).join('\n')]))
 function large(){
  if(!(num('count')>=1))throw Error('Enter a positive voxel count.')
  return checked().items.filter(x=>x.n>=num('count'))
 }
 for(const k of ['isolate','drop','size'])actions[k]=async id=>{
  const {box,runs,layer:l}=checked(),ids=new Set((k==='size'?large():[component()]).map(x=>x.id)),out=[]
  let i=0
  await slabs(id,box,(lo,hi,w,h)=>{
   const v=new Uint8Array(w*h)
   for(let z=lo[2];z<hi[2];z++){
    v.fill(0)
    while(i<runs.length&&runs[i].z===z){
     const r=runs[i++],j=(r.y-lo[1])*w-lo[0]
     if(ids.has(r.id)!==(k==='drop'))v.fill(1,j+r.a,j+r.b)
    }
    const s=planeStroke(v,[0,1,2],z,box,k)
    if(s)out.push(s)
   }
  })
  checked();derive(l.name+' '+k,out,{parent:l.uid,operation:k,box,ids:[...ids]})
 }
 actions.centers=()=>{
  const l=layer(),a=large()
  if(!a.length||a.length>50000)throw Error('Choose 1–50,000 components.')
  if(!confirm("Create "+a.length+" centers? First coordinates (vox): "+a.slice(0,3).map(x=>x.center.map(v=>v.toFixed(1)).join(", ")).join(" / ")))return
  if(!modOn)modelMode(true)
  if(!modOn)throw Error('Finish current editing first.')
  const o=Runtime.identify(demoObject(l.name+' centers',0,l.color,5,a.map(x=>[x.center.slice()])))
  o.records.forEach((r,i)=>Object.assign(r,{source_type:'segment',parent:l.uid,component:a[i].id,qc:'Uncertain'}))
  modRemember();objects.push(o);modChoose(o,0,false);log('centers',{source:l.uid,target:o.uid});show('p')
 }
 function addMesh(name,parent,m){
  if(!m.faces.length||m.faces.length>250000||data.meshes.reduce((n,x)=>n+x.faces.length,m.faces.length)>500000)throw Error('Empty mesh or total mesh budget exceeded. Crop a smaller region.')
  mesh={uid:Runtime.annotationId(),name,parent,vertices:m.vertices,faces:m.faces}
  data.meshes.push(mesh);log('surface',{name,parent,uid:mesh.uid});show('m')
 }
 actions.surface=()=>{
  const x=component()
  if(x.n>3000000)throw Error('Crop to at most 3 million foreground voxels before meshing.')
  addMesh(layer().name+' #'+x.id,layer().uid,G.mesh(analysis,x.id,annSpacing()))
 }
 actions.many=()=>{
  const a=checked(),mode=val('regions'),ids=new Set(val('regionIDs').split(/[, ]+/).map(Number))
  const list=mode==='Min voxels'?large():mode==='ID list'?a.items.filter(x=>ids.has(x.id)):mode==='Largest region'?a.items.slice(0,1):a.items
  const n=list.reduce((sum,x)=>sum+x.n,0)
  if(!n||n>3000000||mode==='ID list'&&list.length!==ids.size)throw Error('Check IDs and select between 1 and 3,000,000 foreground voxels.')
  if(!confirm('Create a surface from '+list.length+' regions ('+n+' voxels)?'))return
  const keep=new Set(list.map(x=>x.id))
  const merged={runs:a.runs.filter(r=>keep.has(r.id)).map(r=>({...r,id:1}))}
  addMesh(layer().name+' regions',layer().uid,G.mesh(merged,1,annSpacing()))
 }
 actions.loft=()=>{
  if(obj?.type!==2)throw Error('Select a membrane first.')
  const rows=xyContours(obj),s=annSpacing()
  addMesh(obj.name,obj.uid,{vertices:rows.flat().map(p=>p.map((x,i)=>x*s[i])),faces:Runtime.loftTriangles(rows,obj.open)})
 }
 function surfaces(){
  mesh??=data.meshes.at(-1)
  body.innerHTML=tools(btn('loft','Loft active membrane'),sel('mesh',[]),btn('obj','Export OBJ'),btn('normals','Vertex CSV'))
  for(const [i,m] of data.meshes.entries())el('mesh').add(new Option((i+1)+' · '+m.name,i))
  el('mesh').selectedIndex=data.meshes.indexOf(mesh)
  el('mesh').onchange=()=>{mesh=data.meshes[val('mesh')];show('m')}
  if(!mesh){sheet('Analyze a label and choose Create surface, or select a membrane with matching XY contours.');return}
  body.insertAdjacentHTML('beforeend',tools(btn('pickOn','Pick on Surface'),btn('sampleMesh','Sample Surface'),btn('orientExisting','Orient Existing Picks')))
  const stat=G.analyse(mesh)
  sheet(mesh.vertices.length+' vertices · '+mesh.faces.length+' triangles · '+fmt(stat.area)+' nm² · XYZ in local nm · edits create versions')
  body.insertAdjacentHTML('beforeend',tools(btn('smooth','Smooth'),btn('flip','Reverse normals'),field('grid','Grid nm','number',1),btn('reduce','Simplify'),field('face','Face ID','number',1),btn('removeFace','Delete face'),field('triplet','Vertices','text'),btn('patch','Add triangle'))+
   tools(sel('plane',['XY','XZ','YZ']),field('distance','Max distance nm','number',5),field('axis','Axis length nm','number',4),btn('orient','Orient selected centers…')))
  const c=element('canvas',sheet('Projection · cyan normals · gold selected face · OBJ indices start at 1'))
  c.width=980;c.height=315
  const g=c.getContext('2d')
  function draw(){
   const [i,j]=[[0,1],[0,2],[1,2]][el('plane').selectedIndex],v=mesh.vertices
   let a=Infinity,b=Infinity,A=-Infinity,B=-Infinity
   for(const p of v){a=Math.min(a,p[i]);b=Math.min(b,p[j]);A=Math.max(A,p[i]);B=Math.max(B,p[j])}
   const s=Math.min(940/(A-a||1),280/(B-b||1)),xy=p=>[490+s*(p[i]-(A+a)/2),157-s*(p[j]-(B+b)/2)]
   g.clearRect(0,0,980,315)
   const face=f=>{g.moveTo(...xy(v[f[2]]));for(const n of f)g.lineTo(...xy(v[n]))}
   g.beginPath();g.strokeStyle='#7586a2'
   for(let n=0;n<mesh.faces.length;n+=Math.ceil(mesh.faces.length/15000))face(mesh.faces[n])
   g.stroke();g.beginPath();g.strokeStyle='#61d7b6'
   for(let n=0;n<v.length;n+=Math.ceil(v.length/160)){g.moveTo(...xy(v[n]));g.lineTo(...xy(G.plus(v[n],stat.normals[n],13/s)))}
   g.stroke()
   const f=mesh.faces[num('face')-1]
   if(f){g.beginPath();g.strokeStyle='#fcb643';face(f);g.stroke();note('Face vertices · '+f.map(x=>x+1).join(' '))}
  }
  el('plane').onchange=el('face').onchange=draw;draw()
 }
 actions.smooth=()=>{
  const d=G.analyse(mesh).delta
  addMesh(mesh.name+' smooth',mesh.uid,{vertices:mesh.vertices.map((p,i)=>G.plus(p,d[i],.35)),faces:mesh.faces})
 }
 actions.flip=()=>addMesh(mesh.name+' reversed',mesh.uid,{vertices:mesh.vertices,faces:mesh.faces.map(f=>f.slice().reverse())})
 actions.reduce=()=>addMesh(mesh.name+' reduced',mesh.uid,G.simplify(mesh,num('grid')))
 actions.removeFace=()=>{
  const n=num('face')-1
  if(!mesh.faces[n])throw Error('Invalid face.')
  addMesh(mesh.name+' cut',mesh.uid,{vertices:mesh.vertices,faces:mesh.faces.filter((_,i)=>i!==n)})
 }
 actions.patch=()=>{
  const f=val('triplet').trim().split(/[, ]+/).map(x=>Number(x)-1),v=mesh.vertices
  if(f.length!==3||f.some(i=>!v[i])||mesh.faces.some(a=>a.every(i=>f.includes(i)))||G.analyse({vertices:f.map(i=>v[i]),faces:[[0,1,2]]}).area<1e-10)throw Error('Enter three distinct, non-collinear vertex IDs for a new face.')
  addMesh(mesh.name+' patched',mesh.uid,{vertices:v,faces:[...mesh.faces,f]})
 }
 actions.obj=()=>save('surface.obj',new Blob(['# Local XYZ nm\n',mesh.vertices.map(p=>'v '+p.join(' ')).join('\n'),'\n',mesh.faces.map(f=>'f '+f.map(n=>n+1).join(' ')).join('\n'),'\n']))
 actions.normals=()=>{
  const {normals,bend}=G.analyse(mesh)
  return save('vertices.csv',new Blob(['id,x_nm,y_nm,z_nm,nx,ny,nz,laplacian_nm\n',mesh.vertices.map((p,i)=>[i+1,...p,...normals[i],bend[i]].join(',')).join('\n')]))
 }
 actions.orient=()=>{
  const a=entries().filter(x=>selected.has(x.uid)&&!x.o.locked&&!x.r.rel&&!x.r.tail&&!x.r.excluded&&!x.r.starId)
  const s=annSpacing(),span=num('axis')/2,dist=num('distance'),plan=[]
  if(!(span>0&&dist>=0)||a.length*(mesh.faces.length+mesh.vertices.length)>1500000)throw Error('Check distances or select a smaller batch.')
  for(const x of a){
   const near=Runtime.nearestSurface(x.p.map((v,i)=>v*s[i]),mesh.vertices,mesh.faces,[1,1,1]),d=near.unit.map((v,i)=>span*v/s[i])
   const tail=G.sub(x.p,d),head=G.plus(x.p,d)
   if(near.distance<=dist&&[tail,head].every(p=>p.every((v,i)=>v>=0&&v<D[i])))plan.push([x.r,{tail,head,axisSource:mesh.uid,distanceNm:near.distance,qc:'Uncertain'}])
  }
  if(!plan.length)throw Error('No eligible undirected centers within range. Select manual picks in Particle Gallery.')
  if(!confirm('Orient '+plan.length+' of '+selected.size+' selected centers using face winding? Review polarity afterwards.'))return
  modRemember();for(const [r,props] of plan)Object.assign(r,props)
  log('transfer normals',{mesh:mesh.uid,ids:plan.map(([r])=>r.uid)});modUpdate();show('p')
 }
 async function pixels(points){
  const inside=[],index=[],out=new Float32Array(points.length).fill(NaN)
  points.forEach((p,i)=>{
   const xyz=p.map(Math.round)
   if(xyz.every((x,k)=>x>=0&&x<D[k])){inside.push(xyz);index.push(i)}
  })
  if(!volume.streaming){
   inside.forEach((p,i)=>out[index[i]]=voxel(src,G.dot(p,src.stride)))
  }else{
   const api=new VolumeAPI(local.key,directoryKey),e=src.entry,shape=D.slice()
   for(let i=0;i<inside.length;i+=8192){
    const xyz=inside.slice(i,i+8192)
    const r=await api.request('/stream/points',{index:e.index,stamp:e.stamp,xyz,shape},new AbortController().signal)
    const a=new Float32Array(await r.arrayBuffer())
    if(a.length!==xyz.length)throw Error('Incomplete section.')
    a.forEach((x,j)=>out[index[i+j]]=x)
   }
  }
  return out
 }
 function filament(){
  if(obj?.type!==1||!obj.items[instance]){sheet('Select a filament instance in Model first.');return}
  body.innerHTML=tools(field('step','Step nm','number',1),field('pitch','Pixel nm','number',Math.min(...annSpacing())),btn('straight','Straighten'),btn('png','PNG'),btn('mapping','Mapping JSON'))+
   tools(field('pos','Sample','number',1),btn('back','Previous'),btn('forward','Next'),btn('cross','Cross section'),btn('at','Locate'))
  sheet('Nearest voxel · 65 pixels across · parallel-transport frame. Click a strip column to inspect its cross section. Click the section to locate in Navigate.')
  section=null
 }
 let sectionTicket=0
 function offset(i,x,y){
  const {samples,frames,pitch,s}=section,[u,v]=frames[i]
  return samples[i].point.map((a,j)=>a+pitch*(x*u[j]+y*v[j])/s[j])
 }
 function grayscale(c,v){
  const g=c.getContext('2d'),a=g.createImageData(c.width,c.height)
  v.forEach((x,i)=>{a.data.fill(Number.isFinite(x)?grayFor(x):0,4*i,4*i+3);a.data[i*4+3]=255})
  g.putImageData(a,0,0);c.style.imageRendering='pixelated'
 }
 actions.straight=async id=>{
  const pitch=num('pitch'),s=annSpacing(),step=num('step'),{samples}=Runtime.resample(annPath(obj,instance),s,step)
  if(!(pitch>0)||samples.length>1024)throw Error('Use a positive pitch and at most 1024 samples. Increase step.')
  const ticket=++sectionTicket
  section={pitch,s,step,samples,frames:G.pathFrames(samples),source:obj.records[instance].uid}
  const points=[]
  for(let y=32;y>=-32;y--)for(let i=0;i<samples.length;i++)points.push(offset(i,y,0))
  const v=await pixels(points);valid(id);if(ticket!==sectionTicket)return
  const box=q('.sheet99');box.replaceChildren()
  const c=section.strip=element('canvas',box);c.width=samples.length;c.height=65;grayscale(c,v)
  c.onclick=e=>{el('pos').value=1+Math.floor(e.offsetX*c.width/c.clientWidth);run('cross')}
  section.cross=element('canvas',box);section.cross.width=section.cross.height=65;section.cross.style.width='265px'
  section.cross.onclick=e=>jump(offset(position(),Math.floor(e.offsetX*65/e.target.clientWidth)-32,32-Math.floor(e.offsetY*65/e.target.clientHeight)))
  el('pos').value=1;await actions.cross(id)
 }
 function position(){
  if(!section?.strip)throw Error('Straighten the active filament first.')
  const i=num('pos')-1
  if(!section.samples[i])throw Error('Choose a sample from 1 to '+section.samples.length)
  return i
 }
 actions.cross=async id=>{
  const i=position(),ticket=++sectionTicket,points=[]
  for(let y=32;y>=-32;y--)for(let x=-32;x<=32;x++)points.push(offset(i,x,y))
  const v=await pixels(points);valid(id);if(ticket!==sectionTicket)return
  grayscale(section.cross,v);note('Distance '+fmt(section.samples[i].dist)+' nm · '+section.samples.length+' samples')
 }
 actions.forward=()=>{el('pos').value=Math.min(position()+2,section.samples.length);run('cross')}
 actions.back=()=>{el('pos').value=Math.max(1,position());run('cross')}
 actions.at=()=>{const i=position();jump(section.samples[i].point)}
 actions.png=async()=>{position();await save('straight.png',await new Promise(r=>section.strip.toBlob(r)))}
 actions.mapping=()=>{
  position();const {source,pitch,s,step,samples,frames}=section
  return save('straight.json',new Blob([JSON.stringify({source,grid:D,spacingNm:s,pitchNm:pitch,stepNm:step,samples,frames,strip:'XYZ voxel center + (32-row)*pitchNm*frame[0]/spacingNm'})]))
 }
 function versions(){
  const a=W.audit(objects)
  sheet(a.exported+' included · '+a.excluded+' excluded · '+a.rejected+' rejected but included · '+a.missing+' without an axis. Visibility does not affect export.')
  for(const o of objects){
   const parent=objects.find(x=>x.uid===o.sentFrom)
   const state=o.archived?'Archived':o.handoffSource?'Source':o.sentFrom?(!parent?'Source missing':W.fingerprint(parent)===o.sourceGeometry?'Current':'Source changed'):'Active'
   const b=sheet(o.name+' · '+state+' · '+o.items.length+' items ')
   if(o.sentFrom){
    const t=element('button',b,o.archived?'Restore as active':'Archive')
    t.disabled=!!o.locked
    t.onclick=()=>{
     const siblings=objects.filter(x=>x!==o&&x.sentFrom===o.sentFrom&&!x.archived)
     if(o.archived&&siblings.some(x=>x.locked))return note('Unlock active versions first.')
     if(o.archived&&siblings.length&&!confirm('Archive other active versions of this source?'))return
     modRemember()
     if(o.archived)for(const x of siblings){x.archived=true;x.shown=false}
     o.archived=!o.archived;o.shown=!o.archived
     log(o.archived?'archive':'restore',o.uid);modUpdate();show('v')
    }
   }
  }
  for(const r of data.log.slice(-100).reverse())sheet(r.time+' · '+r.action+' · '+JSON.stringify(r.details).slice(0,180))
  body.insertAdjacentHTML('beforeend',tools(btn('history','Export history JSON')))
 }
 actions.history=()=>save('workspace-history.json',new Blob([JSON.stringify({scope,log:data.log})]))
 for(const b of document.querySelectorAll('[data-lab99]'))b.onclick=()=>open(b.dataset.lab99)
 for(const [k,task] of [['pickOn','surface'],['sampleMesh','sample'],['orientExisting','orient']])actions[k]=()=>{
  const m=mesh;dlg.close();AnnotationUI.surface(m,task)
 }
 function space(){
  if(!currentTomo||!volume)return
  return sourceGrid(currentTomo).lab99?.find(s=>s.scope===context())
 }
 async function quick(input,task){
  if(dlg.open)return
  open('s')
  if(!dlg.open)return
  try{
   if(layers.includes(input))el('layer').value=String(layers.indexOf(input))
   else{
    const i=sourceGrid(owner).auxiliary?.indexOf(input)
    el('aux').value=String(i)
    if(val('aux')!==String(i))throw Error('Calibrate the mask before continuing.')
    await actions.importLabel(serial,true)
   }
   if(!task)return
   const id=serial
   await actions.scan(id);valid(id)
   if(!analysis.items.length||analysis.items.length>1){note(analysis.items.length+' regions · choose a region or minimum size below.');return}
   actions[task]()
  }catch(e){if(dlg.open)note(e.message)}
 }
 function inspect(m){open('m');if(dlg.open&&data.meshes.includes(m)){mesh=m;show('m')}}
 function review(o){
  open('p')
  if(!dlg.open||!o||o.type||!W.live(o))return
  el('set').value=o.uid;selected=new Set();paint()
 }
 function results(o){
  review(o)
  if(!dlg.open||tab!=='p')return
  body.querySelector('details').open=true
  el('metric').value='Template map';paint()
  note('Select a linked Score map and sample the centers. No template search is run.')
 }
 return {open,space,quick,inspect,review,results,loft(){open('m');run('loft')},reverse(m){inspect(m);run('flip')}}
})()
