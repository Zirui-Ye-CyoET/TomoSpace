// A projection of the existing session. No parallel copy of annotation geometry.
globalThis.AnnotationUI=(()=>{
 const W=Workspace99,G=LabGeometry
 const node=(parent,tag,text,cls)=>{
  const e=document.createElement(tag)
  if(cls)e.className=cls
  if(text!=null)e.textContent=text
  parent.append(e);return e
 }
 function panel(name,id){
  const d=document.createElement('details')
  d.className='awPanel';d.id=id;d.open=true
  node(d,'summary',name)
  d.onkeydown=e=>{if(e.target.matches('input,select,textarea'))e.stopPropagation()}
  return d
 }
 const left=panel('Objects','awTree'),right=panel('Tasks','awTask')
 const tree=node(left,'div'),actions=node(right,'div'),notice=node(right,'output')
 notice.setAttribute('role','status')
 const bar=node(document.body,'div',null,'awGuide')
 const tip=t=>{notice.textContent=t}
 const list=p=>node(p,'div',null,'awRow')
 const hint=(p,t)=>node(p,'small',t)
 const h=(p,t)=>node(p,'strong',t)
 const fail=t=>{throw Error(t)}
 const invoke=fn=>async e=>{try{tip('');await fn(e)}catch(err){tip(err.message)}}
 function button(p,label,fn,hot=false){
  const b=node(p,'button',label,hot?'awHot':'');b.type='button';b.onclick=invoke(fn);return b
 }
 const click=id=>{const b=$('#'+id);if(b.disabled)fail('Check selection and settings first.');b.click()}
 function number(p,label,value,fn,min=0){
  const i=node(node(p,'label',label),'input')
  i.type='number';i.step='any';i.min=min;i.value=value
  i.onchange=invoke(()=>{if(!i.checkValidity()||!Number.isFinite(i.valueAsNumber))fail('Check '+label);fn(i.valueAsNumber)})
  return i
 }
 function flag(p,label,v,fn){
  const i=node(node(p,'label',label),'input')
  i.type='checkbox';i.checked=v;i.onchange=invoke(()=>fn(i.checked))
 }
 function select(p,label,opts,value,fn){
  const e=node(node(p,'label',label),'select')
  for(const [v,name] of opts)e.add(new Option(name,v))
  e.value=value;e.onchange=invoke(()=>fn(e.value));return e
 }
 const drafts=new WeakSet()
 let active=false,source,owner,stage='',target=null,chosenIds=new Set(),anchor,treeFocus=false,dragId,raf
 let guided=true,advanced=false,folded=new Set(),surfaceTool,focusMesh,task='surface',step=8
 let opts={distance:5,length:4,offset:0,reverse:false},prevent=false,diameter=12,format='5',scope='all'
 try{guided=localStorage.getItem('awGuide')!=='off'}catch{}
 const models=()=>modSource===volume?objects:currentTomo?.state?.model?.objects||currentTomo?.annotationObjects||[]
 const meshes=()=>Lab99.space()?.meshes||[]
 const masks=()=>sourceGrid(currentTomo)?.auxiliary?.filter(a=>a.kind==='Mask')||[]
 const same=()=>source===volume&&owner===currentTomo
 function schedule(){if(!raf)raf=requestAnimationFrame(()=>{raf=0;if(active)refresh()})}
 function guard(){
  if(!volume||!currentTomo||!same())fail('Open a tomogram first.')
  if(annDraft||drag||segBusy||segPreview||ball||polygonDraft||pending||draw)fail('Finish or cancel the current edit first.')
 }
 function mode(on){
  guard()
  if(modOn!==on)modelMode(on)
  if(modOn!==on)fail('Finish the current tool first.')
 }
 function exit(){
  active=false;surfaceTool=null;left.remove();right.remove();bar.hidden=true
  document.body.classList.remove('awFocus')
  $('#awSegment').classList.remove('on')
 }
 bar.hidden=true
 function show(k,t=null,focus=true){
  if(!volume||!currentTomo)return
  if(!same()){chosenIds.clear();surfaceTool=focusMesh=anchor=null}
  active=true;source=volume;owner=currentTomo
  if(modOn&&adding&&!annDraft&&!['placing','geometry'].includes(k))click('modSelect')
  stage=k;target=t;advanced=!focus
  if(k!=='placing')surfaceTool=null
  if(t?.uid){chosenIds=new Set([t.uid]);anchor=t.uid}
  else chosenIds.clear()
  left.open=right.open=true
  refresh()
  left.parentElement.scrollTop=right.parentElement.scrollTop=0
 }
 function native(id){
  advanced=true;refresh()
  const e=$('#'+id)
  for(let a=e;a;a=a.parentElement)if(a.tagName==='DETAILS')a.open=true
  requestAnimationFrame(()=>e.scrollIntoView({block:'nearest'}))
 }
 function segment(){
  mode(false);$('#segmentPanel').open=true;segTools()
 }
 function openModels(){
  mode(true);if(!obj||obj.type||!W.live(obj)){
   const o=objects.find(o=>!o.type&&W.live(o))
   if(o)modChoose(o,-1,false)
   else create(0,'Particles',false)
  }
 }
 function create(type,name,start=true){
  mode(true)
  const o=Runtime.identify(demoObject(name+' '+(1+objects.filter(o=>o.type===type).length),type,typeColors[type],type?2:nmPerVoxel()?clamp(diameter/(2*nmPerVoxel()),1,100):6))
  if(!type)drafts.add(o)
  modRemember();objects.push(o);modChoose(o,-1,false)
  if(start)click('modAdd')
  return o
 }
 function manual(type){
  const o=create(0,type==='full'?'Full':type==='pair'?'Directed':'Centers',false)
  o.full=type==='full';o.paired=type!=='center';$('#annContinuous').checked=true
  click('modAdd');show('placing',o)
 }
 function curve(type){
  const o=create(type,type===1?'Filament':'Membrane')
  show('geometry',o)
 }
 function surface(m,k){
  if(!meshes().includes(m))fail('Reopen this surface on its own grid.')
  mode(true);focusMesh=m;task=k;show('surface',m)
 }
 function log(action,details){
  Lab99.space()?.log.push({time:new Date().toISOString(),action,details});touchProject()
 }
 function groups(){
  const ms=models()
  for(const o of ms)Runtime.identify(o)
  for(const l of layers)l.uid??=Runtime.annotationId()
  return [['Segments',layers],['Models',ms.filter(o=>o.type||o.handoffSource)],['Surfaces',meshes()],['Particles',ms.filter(o=>!o.type&&W.live(o))],['Archived',ms.filter(o=>o.archived)]]
 }
 function selectObject(o,e={}){
  guard()
  if(modOn&&adding)click('modSelect')
  const all=groups().flatMap(x=>x[1])
  if(e.shiftKey&&all.some(x=>x.uid===anchor)){
   const a=all.findIndex(x=>x.uid===anchor),b=all.indexOf(o)
   chosenIds=new Set(all.slice(Math.min(a,b),Math.max(a,b)+1).map(x=>x.uid))
  }else if(e.ctrlKey||e.metaKey){
   if(!chosenIds.delete(o.uid))chosenIds.add(o.uid)
  }else chosenIds=new Set([o.uid])
  anchor=o.uid;surfaceTool=null
  if(chosenIds.size!==1){stage='batch';target=null;refresh();return}
  o=all.find(x=>chosenIds.has(x.uid))
  if(layers.includes(o)){activeLayer=o;selectionPath=o.group;$('#paintTint').checked=true;paintChange();stage='label'}
  else if(meshes().includes(o)){focusMesh=o;stage='surface';task='surface'}
  else{
   const id=o.uid;mode(true);o=objects.find(x=>x.uid===id)
   if(!o)fail('Select this object again.')
   modChoose(o,o.items.length?0:-1,false)
   stage=o.archived?'archive':o.type||o.handoffSource?'geometry':'review'
  }
  target=o;advanced=false;refresh()
 }
 function picked(){return groups().flatMap(x=>x[1]).filter(o=>chosenIds.has(o.uid))}
 function remove(){
  guard();const a=picked()
  if(!a.length)return
  if(a.some(o=>o.locked))fail('Unlock selected objects first.')
  if(!a.every(o=>models().includes(o))){
   if(!a.every(o=>layers.includes(o)))fail('Select only labels or only model objects. Surface versions are retained.')
   if(!confirm('Remove '+a.length+' labels from this session?'))return
   const old=layers.slice(),l=activeLayer
   layers=layers.filter(o=>!a.includes(o));if(a.includes(l))activeLayer=layers[0]||null
   paintChange(()=>{layers=old;activeLayer=l})
   show('segment');return
  }
  mode(true)
  if(!confirm('Delete '+a.length+' selected objects? Undo is available.'))return
  modRemember();objects=objects.filter(o=>!chosenIds.has(o.uid))
  if(!objects.length)objects.push(Runtime.identify(demoObject('Particles',0,typeColors[0],10)))
  modChoose(objects[0],-1,false);show('model')
 }
 function mutate(o,key,v){
  guard();if(o.locked)fail('Unlock the object first.')
  const old=o[key]
  if(layers.includes(o)){o[key]=v;paintChange(()=>o[key]=old)}
  else if(meshes().includes(o)){o[key]=v;log('rename surface',o.uid)}
  else{mode(true);if(!objects.includes(o))fail('Select again.');modRemember();o[key]=v;modUpdate()}
  touchProject();schedule()
 }
 function rename(o=target){
  if(!o)return
  const row=[...tree.querySelectorAll('.awObject')].find(e=>e.dataset.uid===o.uid)
  if(!row)return
  row.replaceChildren()
  const i=node(row,'input');i.value=o.name;i.maxLength=48;i.focus();i.select()
  i.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape'){i.onchange=null;schedule()}else if(e.key==='Enter')i.blur()}
  i.onblur=()=>schedule()
  i.onchange=invoke(()=>{if(i.value.trim())mutate(o,'name',i.value.trim())})
 }
 function batchVisible(on){
  const a=picked();mode(true)
  const edit=objects.filter(o=>a.some(x=>x.uid===o.uid)&&!o.locked&&!o.archived)
  if(!edit.length)fail('Select unlocked model objects or particle sets.')
  modRemember();edit.forEach(o=>o.shown=on);modUpdate()
 }
 function traceLine(o,all){
  const result=[],seen=new Set()
  while(o&&!seen.has(o)){
   seen.add(o);result.unshift(o.name)
   const id=o.sentFrom||o.origin?.parent||o.parent||o.records?.[0]?.axisSource||o.records?.[0]?.parent
   if(o.origin?.source)result.unshift(o.origin.source)
   o=all.find(x=>x.uid===id)
  }
  return [currentTomo.name,...result].join(' → ')
 }
 let lastObject,lastTime=0
 function renderTree(){
  const scroll=tree.scrollTop
  tree.replaceChildren()
  const top=list(tree);button(top,'+ Add',()=>{guard();show('guide')});button(top,'Versions',()=>Lab99.open('v'))
  const tomo=button(tree,currentTomo.variant?.title||currentTomo.name,()=>{guard();exit();showGallery()})
  tomo.title='Change data version in Gallery'
  for(const m of masks())button(tree,'Mask · '+m.name,()=>{guard();show('mask',m)})
  const gs=groups(),all=gs.flatMap(g=>g[1])
  for(const [title,group] of gs){
   if(!group.length&&['Surfaces','Archived'].includes(title))continue
   const name=button(tree,(folded.has(title)?'▸ ':'▾ ')+title+'  '+group.length,()=>{if(!folded.delete(title))folded.add(title);renderTree()})
   name.className='awGroup'
   if(folded.has(title))continue
   for(const o of group){
    const row=node(tree,'div',null,'awObject')
    row.dataset.uid=o.uid;row.classList.toggle('awSelected',chosenIds.has(o.uid))
    if(o.items&&!o.archived){
     const b=button(row,o.shown?'◉':'○',()=>mutate(o,'shown',!o.shown));b.title='Toggle visibility'
    }else if(layers.includes(o))button(row,activeLayer===o&&$('#paintTint').checked?'◉':'○',()=>{
     const visible=activeLayer===o&&$('#paintTint').checked;selectObject(o);$('#paintTint').checked=!visible;paintChange();renderTree()
    })
    if(o.color){
     const c=node(row,'input');c.type='color';c.value=o.color;c.title=o.items&&!o.type?'Base color · Class, Score and Cleaning previews may override this color':'Change color'
     c.disabled=!!o.locked||!!o.archived
     c.onchange=invoke(()=>mutate(o,'color',c.value))
    }
    const b=button(row,o.name,e=>{
     treeFocus=true;selectObject(o,e)
     const now=performance.now()
     if(o.uid===lastObject&&now-lastTime<450&&!e.ctrlKey&&!e.shiftKey&&!e.metaKey){locate();lastObject=null}
     else{lastObject=o.uid;lastTime=now}
    })
    b.className='awName';b.title=traceLine(o,all)
    if(o.items)node(row,'span',o.items.length)
    const locate=invoke(()=>{if(o.items&&o.items.length)modChoose(o,0,true);else if(o.faces)Lab99.inspect(o);else if(o.strokes?.length){const s=o.strokes[0];if(s.lo&&s.hi){P=s.lo.map((x,i)=>Math.floor((x+s.hi[i]-1)/2));render()}}})
    row.oncontextmenu=invoke(e=>{e.preventDefault();selectObject(o);contextMenu(e,o)})
    row.draggable=true
    row.ondragstart=e=>{dragId=o.uid;e.dataTransfer.setData('text/plain',dragId)}
    row.ondragover=e=>e.preventDefault()
    row.ondrop=invoke(e=>{
     e.preventDefault();guard()
     const src=group.find(x=>x.uid===dragId)
     if(!src||src===o||src.locked||o.locked)return
     const ar=o.items?models():o.strokes?layers:meshes(),old=ar.slice()
     if(o.items){mode(true);if(ar!==objects)fail('Select again.');modRemember()}
     const j=ar.indexOf(o);ar.splice(ar.indexOf(src),1);ar.splice(j,0,src)
     if(o.items)modUpdate()
     else if(o.strokes)paintChange(()=>ar.splice(0,ar.length,...old))
     touchProject();refresh()
    })
   }
  }
  tree.scrollTop=scroll
 }
 function contextMenu(e,o){
  document.querySelector('.awMenu')?.remove()
  const menu=node(document.body,'div',null,'awPanel awMenu')
  menu.style.left=Math.min(e.clientX,innerWidth-175)+'px';menu.style.top=Math.min(e.clientY,innerHeight-152)+'px'
  button(menu,'Rename · F2',()=>rename(o))
  if(o.items&&!o.archived)button(menu,o.shown?'Hide':'Show',()=>mutate(o,'shown',!o.shown))
  if(o.items||o.strokes)button(menu,'Delete · Del',remove)
  button(menu,'Close',()=>menu.remove())
  menu.onclick=()=>menu.remove()
 }
 function overlaps(o,p){
  if(!active||!same()||stage!=='placing'||target!==o||!prevent)return false
  const scale=metric().every(x=>x>0)?annSpacing():[1,1,1]
  const min=2*o.size*scale[0]
  if(o.items.some(([q],i)=>!o.records[i]?.excluded&&Runtime.physicalDistance(q,p,scale)<min)){
   tip('Skipped overlapping center. Disable Prevent overlaps to place it.');return true
  }
  return false
 }
 function intercept(o,p){
  if(!active||!surfaceTool||o!==surfaceTool.o||!same())return false
  try{
   const m=surfaceTool.mesh
   if(!meshes().includes(m))fail('Grid changed. Select the surface again.')
   const {center,...r}=PickTools.near(m,p,annSpacing(),opts,D,Runtime.nearestSurface)
   if(!inCrop(center))fail('Offset moves center outside crop.')
   if(overlaps(o,center))return true
   modRemember();instance=appendInstance(o);o.items[instance].push(center)
   Object.assign(Runtime.identify(o).records[instance],r)
   modVertex=center;modReveal()
   tip((r.ambiguous?'Competing normals · review polarity':'Review direction')+' · '+r.distanceNm.toFixed(2)+' nm from surface')
  }catch(e){tip(e.message)}
  return true
 }
 function validateTrace(o){
  return PickTools.preview(o,annSpacing(),$('#annStep').valueAsNumber,annPath,Runtime.resample)
 }
 function preview(p,o){
  const text=hint(p,''),chart=node(p,'svg-placeholder')
  const update=()=>{
   chart.replaceChildren()
   try{
    const {traces,count}=validateTrace(o)
    if(!count){text.textContent='Place at least two control points.';return}
    text.textContent='Preview · '+count+' picks on '+traces.length+' traces · XY'
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    svg.setAttribute('viewBox','0 0 220 100');chart.append(svg)
    const pts=traces.flat(),bounds=[0,1].map(i=>pts.reduce(([a,b],p)=>[Math.min(a,p[i]),Math.max(b,p[i])],[Infinity,-Infinity]))
    const scale=Math.min(...bounds.map(([a,b],i)=>(i?86:206)/(b-a||1)))
    const xy=p=>[0,1].map(i=>(i?50:110)+(p[i]-(bounds[i][0]+bounds[i][1])/2)*scale*(i?-1:1))
    for(const line of traces){
     const path=document.createElementNS(svg.namespaceURI,'polyline')
     path.setAttribute('points',line.map(xy).join(' '));path.setAttribute('fill','none');path.setAttribute('stroke','#7091a4');svg.append(path)
    }
    for(let i=0;i<count;i+=Math.ceil(count/800)){
     const [x,y]=xy(pts[i]),dot=document.createElementNS(svg.namespaceURI,'circle')
     dot.setAttribute('cx',x);dot.setAttribute('cy',y);dot.setAttribute('r',2);dot.setAttribute('fill','#6ce1ca');svg.append(dot)
    }
    if(count>800)text.textContent+=' · sampled display'
   }catch(e){text.textContent=e.message}
  }
  if(advanced){update();return}
  const i=number(p,'Spacing nm',$('#annStep').value,v=>{$('#annStep').value=v;update()},.01)
  i.oninput=()=>{$('#annStep').value=i.value;update()};update()
 }
 function geometry(p,o){
  const row=list(p)
  button(row,adding?'Finish tracing':'Add points',()=>click(adding?'modSelect':'modAdd'),true)
  if(o.type===1){
   button(row,'3D + XY',()=>click('linkFiber'))
   if(!advanced)flag(p,'Smooth curve',!!o.smooth,v=>mutate(o,'smooth',v))
   button(p,'Reverse direction',()=>click('annReverse'))
   button(p,'Cross section / Straighten',()=>Lab99.open('f'))
   preview(p,o)
  }
  if(o.type===2){
   button(p,'Create Surface',()=>Lab99.loft(),true)
   button(p,'Fill XY contours',()=>click('annFill'))
   return
  }
  const prior=objects.filter(x=>!x.archived&&x.sentFrom===o.uid).at(-1)
  if(prior)hint(p,prior.sourceGeometry===W.fingerprint(o)&&(!o.type||prior.sampleStepNm===$('#annStep').valueAsNumber)?'Active version · '+prior.items.length:'Source or spacing changed · review before updating.')
  button(p,prior?'Preview changes / Update':'Generate Particles',async()=>{
   guard()
   if(o.type&&!validateTrace(o).count)fail('Draw at least two points.')
   await $('#sendParticles').onclick()
   if(obj!==o&&obj?.sentFrom===o.uid)show('review',obj)
   else tip(modelStatus.textContent)
  },true)
 }
 function surfacePanel(p,m){
  if(!meshes().includes(m))return hint(p,'Select a saved surface.')
  const row=list(p)
  button(row,'Inspect normals',()=>Lab99.inspect(m))
  button(row,'Reverse normals',()=>Lab99.reverse(m))
  for(const [k,title] of [['surface','Pick on Surface'],['orient','Orient Existing Picks'],['sample','Sample Surface']])
   button(p,title,()=>{task=k;refresh()},task===k)
  flag(p,'Reverse direction',opts.reverse,v=>opts.reverse=v)
  number(p,'Axis length nm',opts.length,v=>opts.length=v,.01)
  if(task!=='sample')number(p,'Max distance nm',opts.distance,v=>opts.distance=v)
  if(task!=='orient')number(p,'Offset nm',opts.offset,v=>opts.offset=v,-10000)
  if(task==='sample')number(p,'Spacing nm',step,v=>step=v,.01)
  if(task==='surface'){
   hint(p,'Click a center. Its nearest face supplies the axis. Offset shifts the click along that axis.')
   button(p,'Start Picking',()=>{
    const o=create(0,'Surface picks');$('#annContinuous').checked=true
    surfaceTool={o,mesh:m};show('placing',o)
   },true)
  }else if(task==='orient'){
   const eligible=selectedEntries().filter(({o,i})=>!o.type&&!o.locked&&W.live(o)&&!o.records[i].tail&&!o.records[i].rel&&!o.records[i].excluded&&!o.records[i].starId)
   hint(p,eligible.length+' eligible selected centers · select in Gallery, then Locate to send the selection here.')
   button(p,'Particle Gallery',()=>Lab99.open('p'))
   button(p,'Preview orientations',()=>{
    guard()
    if(!eligible.length||eligible.length*m.faces.length>3000000)fail('Select centers first or choose a smaller batch.')
    const plan=[]
    for(const {o,i} of eligible){
     try{
      const {center,...attributes}=PickTools.near(m,o.items[i][0],annSpacing(),{...opts,offset:0},D,Runtime.nearestSurface)
      plan.push([o.records[i],attributes])
     }catch(err){if(!/No surface|outside the volume/.test(err.message))throw err}
    }
    if(!plan.length)fail('No eligible picks within range.')
    if(!confirm('Orient '+plan.length+' centers? '+plan.filter(x=>x[1].ambiguous).length+' ambiguous. All will need review.'))return
    modRemember();for(const [r,v] of plan)Object.assign(r,v)
    log('transfer normals',{mesh:m.uid,ids:plan.map(([r])=>r.uid)});modUpdate();show('review',obj)
   },true)
  }else{
   hint(p,'Subsample triangle centers by minimum distance. Coarse faces limit coverage. Inspect winding before use.')
   button(p,'Preview sample count',()=>{
    guard()
    const a=PickTools.sample(m,annSpacing(),opts,D,step).filter(x=>inCrop(x.center))
    if(!a.length)fail('No centers in bounds.')
    if(!confirm('Create '+a.length+' surface picks for review?'))return
    const o=create(0,'Surface sample',false)
    for(const {center,...r} of a){const i=appendInstance(o);o.items[i].push(center);o.records.push({...r,uid:Runtime.annotationId()})}
    modChoose(o,0,false);log('sample surface',{mesh:m.uid,step,set:o.uid});show('review',o)
   },true)
  }
 }
 function placePanel(p,o){
  if(!adding){
   surfaceTool=null
   if(!o.items.length&&drafts.has(o)&&!o.locked&&objects.length>1){
    objects.splice(objects.indexOf(o),1)
    modChoose(objects.find(x=>!x.type&&W.live(x))||objects[0],-1,false)
    show('pick');tip('Empty draft discarded.');return
   }
   drafts.delete(o);stage='review';return reviewPanel(p,o)
  }
  h(p,surfaceTool?'Pick on Surface':o.full?(annDraft?.head?'3 / 3 · Click +X reference':annDraft?'2 / 3 · Click head':'1 / 3 · Click tail'):o.paired?annDraft?'2 / 2 · Click head':'1 / 2 · Click tail':'Click a center')
  hint(p,o.items.length+' picked'+(o.full?' · three-point orientation':o.paired?' · midpoint · roll unknown':'')+(annDraft?' · Esc cancels':''))
  if(!advanced){
   const unit=nmPerVoxel()
   const label=unit?(metric().some(v=>Math.abs(v-metric()[0])>1e-5*metric()[0])?'Diameter nm · X':'Diameter nm'):'Radius vox'
   const input=number(p,label,unit?+(2*o.size*unit).toPrecision(10):o.size,v=>{
    guard()
    if(o!==obj||o.locked)fail('Select an editable particle set.')
    setRadius(unit?v/(2*unit):v)
    if(unit)diameter=2*o.size*unit
    schedule()
   },unit?2*unit:1)
   input.max=unit?200*unit:100
   input.disabled=!!o.locked
  }
  flag(p,'Prevent overlaps',prevent,v=>prevent=v)
  if(surfaceTool)flag(p,'Reverse direction',opts.reverse,v=>opts.reverse=v)
  if(o.paired&&!annDraft&&o.items[instance])button(p,'Flip last axis',()=>click('annFlip'))
  button(p,'Finish Picking',()=>{guard();click('modSelect');refresh()},true)
 }
 function reviewPanel(p,o){
  if(!o||o.type||!W.live(o))return hint(p,'Choose an active particle set.')
  const a=W.audit([o])
  hint(p,a.total+' particles · '+a.exported+' included · '+a.excluded+' excluded')
  const r=list(p)
  button(r,'Inspector',()=>ParticleSets.inspect(o))
  button(r,'Particle sets',()=>click('setManager'))
  button(r,'Particle Gallery',()=>Lab99.review(o),true)
  button(r,'3D Overview',()=>click('modelParticles'))
  select(p,'Color by',['Single','Class','Score'].map(x=>[x,x]),$('#staColor').value,v=>{
   $('#staColor').value=v;$('#staColor').dispatchEvent(new Event('change'));native('staColor')
  })
  button(p,'Add picks',()=>{if(o.locked||!o.shown)fail('Choose a visible unlocked set.');click('modAdd');show('placing',o)})
  button(p,'Template Matching Results',()=>Lab99.results(o))
  if(a.rejected){
   hint(p,a.rejected+' rejected reviews still included')
   button(p,'Exclude rejected…',()=>{
    guard();if(o.locked)fail('Unlock this set first.')
    if(!confirm('Exclude '+a.rejected+' rejected picks? '+(a.exported-a.rejected)+' will remain.'))return
    modRemember();for(const r of o.records)if(!r.excluded&&r.qc==='Rejected')r.excluded=['review']
    modUpdate();touchProject()
   })
  }
  if(o.sentFrom){
   const parent=objects.find(x=>x.uid===o.sentFrom)
   if(!parent||o.sourceGeometry!==W.fingerprint(parent))hint(p,parent?'Source changed. Review before exporting.':'Source unavailable.')
   if(parent)button(p,'Inspect source',()=>selectObject(parent))
  }
 }
 function exportPanel(p,o){
  if(!o||o.type||!W.live(o))return hint(p,'Select an active particle set.')
  select(p,'Destination',[['5','Relion5 star'],['3','Relion3 star'],['peet','PEET'],['mod','IMOD'],['csv','CSV']],format,v=>{format=v;refresh()})
  select(p,'Current set',[['all','All included'],['accepted','Accepted only'],['selection','Selected only']],scope,v=>{scope=v;refresh()})
  const ids=o.items.map((a,i)=>i).filter(i=>W.included(o,o.records[i],scope==='accepted'?'Accepted':'')&&(scope!=='selection'||modSelection.has(o.items[i])))
  const r=ids.map(i=>o.records[i]),bad=r.filter(x=>x.qc==='Rejected').length
  hint(p,ids.length+' included · '+r.filter(x=>!x.tail).length+' centers only · '+bad+' rejected')
  const direct=['mod','csv'].includes(format)
  const kinds=new Map()
  for(const rec of r){const k=Exchange.kind(rec);kinds.set(k,(kinds.get(k)||0)+1)}
  hint(p,[...kinds].map(([k,n])=>n+' '+k).join(' · '))
  hint(p,direct?'Current grid · voxel centers · no source metadata':format==='peet'?'Original grid · PEET bundle':o.starDoc?'Auto patch if source and format match. Review export summary.':'New table · check original grid and binning')
  button(p,'Export',async()=>{
   guard()
   if(!ids.length||obj!==o)fail('No matching picks in the active set.')
   if(direct){
    if(bad&&!confirm('Include '+bad+' rejected reviews?'))return
    const points=ids.map(i=>o.items[i])
    const blob=format==='mod'?encodeMod([{...o,items:points,names:ids.map(i=>o.names[i]),records:r}],$('#modHalf').checked):new Blob(['id,x_vox,y_vox,z_vox,review\n',ids.map(i=>[o.records[i].uid,...o.items[i][0],W.review(o.records[i])].join(',')).join('\n')])
    const name='picks.'+format
    if(chosen||serverActive())tip('Saved · Model/'+await saveLocal(name,blob,'Model'))
    else{downloadBlob(name,blob);tip('Download · '+name)}
    return
   }
   for(const [k,v] of Object.entries({relScope:'object',relVersion:format==='3'?'3':'5',ioMode:'auto',ioLayout:format==='peet'?'peet':'normal',relQC:scope==='accepted'?'Accepted':'',ioMissing:'split'}))$('#'+k).value=v
   relScopeChange()
   await saveRelionSelection(new Set(r.map(x=>x.uid)))
   tip($('#relStatus').textContent)
  },true)
  button(p,'Particle bundle · ZIP',()=>native('annOutputs'))
  button(p,'Advanced export settings',()=>native('relPanel'))
 }
 function openClean(mask){
  openModels();show('clean',obj)
  $('#annPanel').open=true;$('#cleanPro').open=true
  native('cleanPro')
  if(mask){
   cleanRefresh()
   if(!active||!same()||stage!=='clean')return
   const i=masks().indexOf(mask)
   if(i<0||mask.relative)return tip('Calibrate this mask first.')
   $('#cpMask').checked=true;$('#cpMask').dispatchEvent(new Event('change',{bubbles:true}))
   $('#cpMap').value=String(i);$('#cpMap').dispatchEvent(new Event('change',{bubbles:true}))
   CleaningPro.schedule()
  }
 }
 function editLabel(threshold=false){
  segment()
  if(!activeLayer||threshold)click('segNew')
  else if(!segActive)click('segBegin')
  if(threshold){
   $('#annOp').value='Density range';$('#annOp').dispatchEvent(new Event('change'));native('annRefine')
  }else native('segEdit')
 }
 function maskPanel(p,m){
  const linked=masks().includes(m)
  if(linked){
   hint(p,m.relative?'Grid mismatch · calibrate before use':'Linked mask · '+(m.override?'project calibration':'matched grid'))
   button(p,'Use mask',async()=>{await loadLinkedMask(m);tip($('#maskError').textContent||$('#maskInfo').textContent)},true)
   button(p,'Filter particles',()=>openClean(m))
   button(p,'Import editable label',()=>Lab99.quick(m))
   button(p,'Calibration',()=>{segment();native('maskManager')})
  }else{
   button(p,'Edit Mask',()=>editLabel())
   button(p,'Instance analysis',()=>Lab99.open('s'))
   button(p,'Morphology',()=>{editLabel();native('annRefine')})
  }
  button(p,'Create Surface',()=>Lab99.quick(m,'surface'),true)
  button(p,'Extract Centers',()=>Lab99.quick(m,'centers'))
  hint(p,'Uses the current crop and Z range. Multiple regions require a choice.')
 }
 function chooseSource(p,kind){
  const candidates=kind==='surface'?meshes():models().filter(o=>o.type===kind&&!o.archived)
  for(const o of candidates)button(p,o.name,()=>kind==='surface'?surface(o,'surface'):selectObject(o))
  if(kind==='surface'){
   button(p,'Create from Segment',()=>show('segment'))
   button(p,'Draw membrane',()=>curve(2))
  }else button(p,'Trace new filament',()=>curve(1))
 }
 function refresh(){
  if(!active)return
  if(!same()||!volume)return exit()
  const leftPane=$('main>aside'),rightPane=$(modOn?'#modManager':'#instanceManager')
  if(left.parentNode!==leftPane)leftPane.prepend(left)
  if(right.parentNode!==rightPane)rightPane.prepend(right)
  if(!modOn&&['geometry','placing','review','export','clean','import'].includes(stage))return exit()
  if(modOn&&obj&&obj!==target&&['geometry','placing','review','export','clean'].includes(stage)){
   surfaceTool=null;target=obj;chosenIds=new Set([obj.uid])
   stage=obj.archived?'archive':obj.type||obj.handoffSource?'geometry':'review'
  }
  document.body.classList.toggle('awFocus',!advanced)
  $('#awSegment').classList.toggle('on',['segment','mask','label'].includes(stage))
  renderTree()
  const p=actions,o=target
  p.replaceChildren()
  const row=list(p)
  button(row,'Tasks',()=>{guard();show('guide')})
  button(row,advanced?'Focus':'Advanced',()=>{advanced=!advanced;refresh()})
  button(row,'Exit',()=>{guard();if(modOn)click('modSelect');exit()})
  const tabs=list(p)
  for(const [key,t] of [['pick','Pick'],['review','Review'],['clean','Clean'],['export','Export']]){
   button(tabs,t,()=>{
    if(key==='review'||key==='export'){
     guard()
     const sets=models().filter(x=>!x.type&&W.live(x)&&x.items.length)
     if(!sets.includes(target)||target!==obj){
      p.querySelector('.awChooseSet')?.remove()
      const q=list(p)
      q.classList.add('awChooseSet')
      tabs.after(q)
      hint(q,sets.length?'Choose a particle set first.':'Pick or generate particles first.')
      for(const a of sets)button(q,a.name,()=>{selectObject(a);if(key==='export')show('export',a)})
      return
     }
    }
    openModels()
    if(adding)click('modSelect')
    if(key==='clean')return openClean()
    if(key==='export'){format=obj.records?.some(r=>r.starVersion===3)?'3':'5';scope='all'}
    show(key,key==='pick'?null:obj)
   },stage===key||key==='pick'&&stage==='placing')
  }
  if(o)h(p,o.name)
  if(!advanced&&modOn&&o===obj&&o?.items&&!o.archived){
   button(p,'Edit '+['particle set','filament','membrane'][o.type],()=>native('modInspector'))
  }
  if(stage==='guide'){
   h(p,'What would you like to do?')
   button(p,'Pick individual particles',()=>{openModels();show('pick')})
   button(p,'Trace filaments',()=>curve(1))
   button(p,'Pick on a membrane',()=>show('membranes'))
   button(p,'Import and clean particles',()=>{openModels();show('import')})
   button(p,'Explore a mask',()=>show('segment'))
   flag(p,'Show tips',guided,v=>{guided=v;try{localStorage.setItem('awGuide',v?'on':'off')}catch{}refresh()})
  }else if(stage==='segment'){
   h(p,'Start a segmentation')
   button(p,'Import Mask',()=>click('linkMask'))
   button(p,'Draw Manually',()=>{segment();click('segNew');native('segEdit')})
   button(p,'Threshold Selection',()=>editLabel(true))
   button(p,'Labels & instances',()=>Lab99.open('s'))
   for(const m of masks()){
    const b=button(p,'Use · '+m.name,async()=>{show('mask',m);await loadLinkedMask(m);tip($('#maskError').textContent||$('#maskInfo').textContent)},true)
    b.title='Show mask and open actions'
   }
  }else if(stage==='label'||stage==='mask')maskPanel(p,o)
  else if(stage==='model'){
   h(p,'What are you modeling?')
   button(p,'Points · landmarks',()=>{const a=create(0,'Landmarks');a.handoffSource=true;show('geometry',a)})
   button(p,'Filament · trace',()=>curve(1))
   button(p,'Membrane · contours',()=>curve(2))
   button(p,'Create from Segment',()=>show('segment'))
   button(p,'Import Model',()=>{native('modelOpen');click('modelOpen')})
  }else if(stage==='pick'){
   h(p,'Manual picking')
   const r=list(p)
   button(r,'Center Only',()=>manual('center'),true);button(r,'Directed',()=>manual('pair'));button(p,'Full orientation',()=>manual('full'))
   button(p,'Import Particles',()=>show('import'))
   button(p,'From Filament',()=>show('fibers'))
   button(p,'From Membrane',()=>show('membranes'))
   button(p,'From Segmentation',()=>show('segment'))
   button(p,'Template Matching Results',()=>{openModels();Lab99.results(obj)})
   button(p,'Particle Gallery',()=>Lab99.open('p'))
  }else if(stage==='import'){
   h(p,'Import particles')
   button(p,'+ Import',()=>{native('modelOpen');click('modelOpen')},true)
   hint(p,'Choose STAR, native model, IMOD or PEET points with matching MOTL files.')
   hint(p,$('#relSummary').textContent)
   if(relRows.length&&relOwner?.includes(currentTomo)&&!$('#relImport').disabled){
    const matched=relRows.filter(r=>relTargets().some(t=>relInfo(t).name===r.name))
    hint(p,matched.length+' / '+relRows.length+' name matches · '+new Set(relRows.map(r=>r.cls)).size+' classes · '+($('#relScope').value==='all'?'all tomograms':'check scope'))
    button(p,'Append matched particles',async()=>{
     await $('#relImport').onclick()
     if($('#relImport').disabled)show('review',obj)
     tip($('#relStatus').textContent)
    },true)
   }
   button(p,'Grid & matches',()=>native('relMapping'))
   hint(p,$('#relStatus').textContent)
  }else if(stage==='fibers')chooseSource(p,1)
  else if(stage==='membranes')chooseSource(p,'surface')
  else if(stage==='surface')surfacePanel(p,o)
  else if(stage==='geometry')geometry(p,o)
  else if(stage==='placing')placePanel(p,o)
  else if(stage==='review')reviewPanel(p,o)
  else if(stage==='clean'){
   hint(p,'Cleaning Pro applies to all active unlocked particle sets. Preview on the left before applying.')
   button(p,'Show Cleaning Pro',()=>native('cleanPro'),true)
   hint(p,$('#cpStats').textContent)
  }else if(stage==='export')exportPanel(p,o)
  else if(stage==='archive')button(p,'Manage versions',()=>Lab99.open('v'))
  else if(stage==='batch'){
   hint(p,picked().length+' objects selected')
   const r=list(p)
   button(r,'Show',()=>batchVisible(true));button(r,'Hide',()=>batchVisible(false));button(r,'Delete',remove)
  }
  if(o?.uid){
   const provenance=node(p,'details')
   node(provenance,'summary','Source history')
   hint(provenance,traceLine(o,groups().flatMap(x=>x[1])))
  }
  bar.hidden=!guided||advanced
  bar.textContent=({segment:'1 · Choose mask   →   2 · Extract centers or build surface   →   3 · Review',surface:'Surface   →   Inspect normals   →   Pick or orient   →   Review',geometry:'Trace   →   Preview   →   Generate particles',placing:annDraft?.head?'Click +X reference · Esc cancels':annDraft?'Click head · Esc cancels':o?.paired?'Click tail · then head':'Click to pick · Esc to finish',review:'Review   →   Clean   →   Export',export:'Check scope and coordinates before exporting'})[stage]||'Choose a task · Select objects on the left · Advanced shows all tools'
 }
 $('#awSegment').onclick=invoke(()=>{if(active)guard();show('segment')})
 $('#modToggle').addEventListener('click',()=>{if(modOn&&volume)show('model',null,false);else exit()})
 $('#staJump').addEventListener('click',()=>{if(modOn&&volume)show('pick')})
 for(const id of ['nav','box','measure','slicer'])$('#'+id).addEventListener('click',exit)
 for(const id of ['lab99','annotationBrowser','linkedPick'])$('#'+id)?.addEventListener('close',schedule)
 new MutationObserver(()=>{if(active&&stage==='import')schedule()}).observe($('#relSummary'),{childList:true,subtree:true})
 new MutationObserver(()=>{if(active&&stage==='clean')schedule()}).observe($('#cpStats'),{childList:true})
 document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('.awMenu'))document.querySelector('.awMenu')?.remove()
  treeFocus=!!e.target.closest('#awTree,.awMenu')
 },true)
 window.addEventListener('keydown',e=>{
  if(!active||!treeFocus||e.target.matches('input,textarea,select')||$('dialog[open]')||!same())return
  if(!['Delete','F2'].includes(e.key))return
  e.preventDefault();e.stopImmediatePropagation();invoke(e.key==='F2'?()=>rename():remove)()
 },true)
 const check=()=>{if(active&&!same())exit()}
 document.addEventListener('click',()=>{if(active)setTimeout(check,50)},true)
 $('#annStep').addEventListener('change',schedule)
 $('#pickDiameter').addEventListener('change',()=>{if(obj&&!obj.type&&nmPerVoxel())diameter=2*obj.size*nmPerVoxel()})
 return {tracing:()=>active&&same()&&!advanced&&stage==='geometry'&&target===obj&&obj.type&&adding,surface,schedule,overlaps,intercept,validateTrace,exit}
})()
