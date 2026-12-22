function analysisBounds(...args){return features.roi.analysisBounds(...args)}
function validBounds(...args){return features.roi.validBounds(...args)}
function measureFrame(...args){return features.measurement.measureFrame(...args)}
function updateScopeBar(){
 const [l,h]=viewBox(),slider=$('#xyZ')
 slider.min=l[2];slider.max=h[2]-1;slider.value=P[2];slider.disabled=h[2]-l[2]<2
 slider.title='Z slice '+P[2]+' · '+l[2]+' – '+(h[2]-1)
 const back=$('#scopeBack'),limited=crop||zRange
 back.hidden=!limited&&!returnScope
 back.disabled=draw||pending||oblique.on
 back.textContent=limited?'Parent view':'Return to region'
 $('#scopeRead').textContent=[zRange?'Slab '+(slabIndex+1):'',crop?'ROI '+(current+1):'',limited?'Z '+l[2]+'–'+(h[2]-1):''].filter(Boolean).join(' · ')
 $('#scopeRead').title='XYZ ['+l.join(', ')+'] to ['+h.join(', ')+')'
}
$('#scopeBack').onclick=()=>{
 if(drag||pending||draw||oblique.on)return
 if(crop||zRange){
  returnScope={item:crop?items[current]:null,profile,zRange,slabIndex}
  crop=false;profile=null;zRange=null;slabIndex=-1
 }else if(returnScope){
  const {item}=returnScope,index=items.indexOf(item)
  ;({profile,zRange,slabIndex}=returnScope);returnScope=null
  if(index>=0&&overlapsSlab(item.bounds)){
   current=index;R=item.bounds;historyROI=item.history;roiFolder=item.folder
   crop=true;enabled=true;picked=true;listItems()
  }
 }
 resetZoom();drawSlabs();render()
}
function setSlice(k,n){
 if(drag)return
 const [a,b]=viewBox()
 const z=clamp(Math.round(n),a[k],b[k]-1)
 if(ball?.active&&k===ball.a[2]&&z!==ball.active.z){
  if(ball.rings.some(r=>r.z===z)){segMsg('Depth already used. Choose another slice.');updateScopeBar();return}
  ball.active.z=z;ball.rings.sort((x,y)=>x.z-y.z);P[k]=z;invalidateBall()
  const b0=ball
  if(b0)b0.timer=setTimeout(()=>{if(ball===b0)runBall()},320)
  return
 }
 P[k]=z
 render()
}
$('#xyZ').oninput=e=>setSlice(2,+e.target.value)
$('#xyZ').onwheel=e=>{
 e.preventDefault();e.stopPropagation()
 setSlice(2,P[2]-Math.sign(e.deltaY)*(e.shiftKey?10:1))
}
$('#xyZ').ondblclick=e=>e.stopPropagation()
$('#xyZ').onpointerup=e=>e.target.blur()

let slabMargin=[15,15]
function setMargin(pair){
 if(!Array.isArray(pair)||pair.length!==2||!pair.every(n=>Number.isFinite(n)&&n>=0&&n<=100))pair=[15,15]
 slabMargin=pair.slice()
 for(const prefix of ['z','rv'])['Before','After'].forEach((s,i)=>$('#'+prefix+s).value=pair[i])
}
for(const prefix of ['z','rv'])['Before','After'].forEach((s,i)=>{
 $('#'+prefix+s).onchange=e=>{
  const next=slabMargin.slice(),v=e.target.valueAsNumber
  if(!Number.isFinite(v))return setMargin(next)
  next[i]=clamp(v,0,100);setMargin(next);touchProject()
  if(prefix==='rv'){if(!lockedReview()&&reviewNow().slab?.method!=='Manual')$('#rvAuto').click()}
  else if(!profile?.manual)$('#zAuto').click()
 }
})
function zProfile(){
 if(!volume)return null
 const [sx,sy,sz]=volume.stride
 const p=densityProfile(...baseBox(),(x,y,z)=>voxel(volume,x*sx+y*sy+z*sz))
 if(p){p.rawCuts=p.cuts.slice();p.cuts=Runtime.expandSlab(p,slabMargin)}
 return p
}
function densityProfile(l,h,read){
 const n=h[2]-l[2],mean=[],spread=[]
 if(n<3)return null
 const stepX=Math.max(1,Math.ceil((h[0]-l[0])/56)),stepY=Math.max(1,Math.ceil((h[1]-l[1])/56))
 for(let z=l[2];z<h[2];z++){
  let m=0,q=0,count=0
  for(let y=l[1]+(stepY>>1);y<h[1];y+=stepY)for(let x=l[0]+(stepX>>1);x<h[0];x+=stepX){
   const val=read(x,y,z)
   if(!Number.isFinite(val))continue
   const d=val-m;m+=d/++count;q+=d*(val-m)
  }
  mean.push(m);spread.push(Math.sqrt(Math.max(0,q/(count||1))))
 }
 return fitDensityProfile(l,h,mean,spread)
}
function fitDensityProfile(l,h,mean,spread){
 const n=mean.length
 // Fit three piecewise constant segments to the two profiles. Prefix sums
 // keep the cost per candidate pair independent of the tomogram thickness.
 const stats=[mean,spread].map(a=>{
  const sum=[0],sq=[0]
  for(const x of a){const d=x-a[0];sum.push(sum.at(-1)+d);sq.push(sq.at(-1)+d*d)}
  return (i,j)=>Math.max(0,sq[j]-sq[i]-(sum[j]-sum[i])**2/(j-i))
 })
 const cost=(i,j)=>stats[0](i,j)+stats[1](i,j)
 const total=cost(0,n),minLen=Math.max(1,Math.floor(n*.055)),stride=Math.ceil(n/512)
 let best=total,a=Math.round(n/3),b=Math.round(2*n/3)
 for(let x=minLen;x<=n-2*minLen;x+=stride)for(let y=x+minLen;y<=n-minLen;y+=stride){
  const score=cost(0,x)+cost(x,y)+cost(y,n)
  if(score<best){best=score;a=x;b=y}
 }
 const weak=!total||best>total*.82
 if(weak){a=Math.round(n/3);b=Math.round(2*n/3)}
 return {scope:[l,h].flat().join(),mean,spread,weak,lo:l[2],hi:h[2],cuts:[l[2]+a,l[2]+b]}
}
function drawSlabs(...args){return features.overlays.drawSlabs(...args)}
function syncSlabs(force=false){
 const scope=baseBox().flat().join()
 if(!zRange&&profile&&profile.scope!==scope){profile=null;slabIndex=-1}
 if(crop&&!overlapsSlab(R)){crop=false;resetZoom()}
 $('#slabPanel').hidden=!volume||oblique.on
 if($('#slabPanel').open&&volume&&(force||!profile)){
  profile=zProfile()
  const reviewed=currentTomo?.review?.slab
  if(profile&&!crop&&reviewed&&reviewed.cuts[1]<=profile.hi){
   profile.cuts=reviewed.cuts.slice();profile.manual=reviewed.method==='Manual'
  }
  if(zRange&&profile&&zRange.scope===scope){profile.cuts=zRange.cuts.slice();profile.manual=zRange.manual;slabIndex=zRange.index}
  drawSlabs()
 }
}
function selectSlab(index,refit=true){
 if(index>=0&&!profile)return
 if(index<0){zRange=null;slabIndex=-1;if(profile?.scope!==baseBox().flat().join())profile=zProfile()}
 else{
  const {scope,lo,hi,cuts,manual}=profile,edges=[lo,...cuts,hi]
  const box=baseBox()
  if(edges[index]>=edges[index+1]){slabIndex=-1;zRange=null;drawSlabs();render();return}
  if(edges[index]>=box[1][2]||edges[index+1]<=box[0][2]){
   $('#zNote').textContent='Outside ROI · exit Virtual Crop first'
   if(zRange){profile.cuts=zRange.cuts.slice();drawSlabs()}
   return
  }
  slabIndex=index;zRange={scope,index,cuts:cuts.slice(),start:edges[index],end:edges[index+1],manual}
  P[2]=Math.floor((viewBox()[0][2]+viewBox()[1][2])/2)
 }
 returnScope=null
 if(refit)resetZoom()
 drawSlabs();render()
}
function editCut(i,z){
 if(!profile||!Number.isFinite(z)){drawSlabs();return}
 const el=$('#cut'+i)
 profile.cuts[i]=clamp(Math.round(z),+el.min,+el.max);profile.manual=true
 if(currentTomo&&!currentTomo.review?.done&&!crop&&profile.lo===0&&profile.hi===D[2]){
  reviewOf(currentTomo).slab={cuts:profile.cuts.slice(),method:'Manual'};syncRecord(currentTomo)
 }
 if(slabIndex>=0&&cutDrag===null)selectSlab(slabIndex,false)
 else drawSlabs()
}
$('#slabPanel').ontoggle=()=>{if($('#slabPanel').open){angle=0;elevation=0;views[2].pan=[0,0];views[2].zoom=null;layout3[layoutMode()]=false;syncSlabs();render();drawSlabs()}else drawGuides()}
$('#zAuto').onclick=()=>{
 profile=zProfile()
 if(currentTomo&&!currentTomo.review?.done&&!crop&&profile){reviewOf(currentTomo).slab={cuts:profile.cuts.slice(),method:profile.weak?'Check':'Auto'};syncRecord(currentTomo)}
 selectSlab(slabIndex)
}
$('#zFull').onclick=()=>selectSlab(-1)
for(const [i,button] of [...document.querySelectorAll('#zRows button')].entries())button.onclick=()=>selectSlab(i)
for(const i of [0,1])$('#cut'+i).onchange=e=>editCut(i,e.target.valueAsNumber)
let cutDrag=null
function dragCut(e){
 if(!profile||cutDrag===null)return
 const r=e.target.getBoundingClientRect(),z=profile.lo+((e.clientX-r.left)*440/r.width-10)/420*(profile.hi-profile.lo)
 if(cutDrag===-1)cutDrag=z<(profile.cuts[0]+profile.cuts[1])/2?0:1
 editCut(cutDrag,z)
}
$('#zPlot').onpointerdown=e=>{cutDrag=-1;e.target.setPointerCapture(e.pointerId);dragCut(e)}
$('#zPlot').onpointermove=dragCut
$('#zPlot').onlostpointercapture=()=>{cutDrag=null;if(slabIndex>=0)selectSlab(slabIndex,false)}

// Annotation guides are independent of the raster and never enter snapshots.
const guideColors=['#ffbd64','#8ddfff']
function drawGuides(...args){return features.overlays.drawGuides(...args)}

// Layers own their display parameters and editable selection sets. Navigation,
// ROI, Slab, camera, measurements and model geometry belong to the tomogram.
let imageStack=[],currentImage=null,nextImage=0,stackBusy=false
let imagePicked=new Set(),imageAnchor=null
const displayFields=['invert3D','mode','depth','rayOpacity','rayPolarity','previewBand','paintGate','paintMode','paintFade','paintTint','dimOutside','paintHist']
function displaySelection(){return activeLayer}
function hasMarks(){return !!(activeLayer?.strokes.length||segPreview&&segPreview.m===activeLayer)}
function readDisplay(){
 const controls={}
 for(const id of displayFields){
  const el=$('#'+id)
  controls[id]=el.type==='checkbox'?el.checked:el.value
 }
 return {levels:[black,white,gamma,brightness,inverted],controls,band:band.slice(),filter:activeFilter,
  mask:maskData,masked:usingMask(),maskName:$('#maskInfo').textContent,high:oblique.high,
  groups:selectionGroups.slice(),path:selectionPath,selection:activeLayer,marks:layers,undo:paintUndo}
}
function copyDisplay(state){
 // Raster bytes of finished strokes are immutable. Keep independently editable lists.
 const marks=state.marks.map(m=>({...m,strokes:m.strokes.slice()}))
 return {...state,controls:{...state.controls},levels:state.levels.slice(),band:state.band.slice(),
  marks,selection:marks[state.marks.indexOf(state.selection)]||null,undo:[]}
}
// Layer provenance is permanent for the session. Only history snapshots are bounded.
let logbook=null,rewinding=false,historyGesture=0,layerSerial=0
const pretty=n=>typeof n==='number'?String(+n.toPrecision(5)):typeof n==='boolean'?(n?'On':'Off'):String(n)
const fields7={mode:'Projection',depth:'Slices',rayOpacity:'Opacity',rayPolarity:'Polarity',invert3D:'Invert 3D',previewBand:'2D density',paintGate:'Density gate',paintMode:'Selection mode',paintFade:'Background',paintTint:'2D highlight',dimOutside:'Outside brightness',paintHist:'Selection histogram'}
function recipe(st){
 const f=st.filter,params={}
 st.levels.forEach((v,i)=>params[['Black','White','Gamma','Brightness','Invert'][i]]=pretty(v))
 for(const [k,v] of Object.entries(st.controls))params[fields7[k]||k]=pretty(v)
 params['Pseudo HR']=pretty(st.high)
 params['Density']=st.band.map(pretty).join(' … ')
 params.Filter=f?[f.mode,pretty(f.a),f.b==null?'':pretty(f.b),f.angstrom?'Å':'px',f.bounds.map(q=>q.join(',')).join(' → ')].join(' '):'Off'
 params.Mask=st.mask?st.maskName+' · '+pretty(st.masked):'None'
 params.Selection=st.selection?.name||'None';params.Folders=(st.groups||[]).join(' · ')
 st.marks.forEach((m,i)=>params['Label '+(i+1)]=m.group+'/'+m.name+' · '+m.color+' · '+m.strokes.length+' strokes')
 return params
}
function diff7(a,b){
 return [...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>a[k]!==b[k]).map(k=>k+': '+(a[k]??'—')+' → '+(b[k]??'—'))
}
function branch7(row,parent){
 row.uid=++layerSerial
 row.ancestors=parent?[...parent.ancestors,{uid:parent.uid,name:parent.name,base:parent.base,result:recipe(parent.state),trace:parent.trace}]:[]
 row.base=recipe(parent?.state||row.state)
 row.trace=null
}
function provenance(row,host){
 host.replaceChildren()
 const add=(text,cls='')=>{const el=document.createElement('div');el.textContent=text;el.className=cls;host.append(el);return el}
 const now=recipe(row.state)
 const line=[...row.ancestors,{uid:row.uid,name:row.name,base:row.base,result:now,trace:row.trace}]
 for(const [i,step] of line.entries()){
  const live=imageStack.find(r=>r.uid===step.uid)
  const heading=add((i?'↳ ':'')+step.name+(live?'':' · removed')+(i+1===line.length?' · here':''),'pathNode')
  heading.style.paddingLeft=Math.min(i,5)*5+'px'
  if(!i){add(source()+' · '+D.join(' × '));continue}
  const changes=diff7(step.base,step.result)
  for(const text of changes.length?changes:['No net change'])add(text)
  if(step.trace){
   const fold=document.createElement('details'),title=document.createElement('summary')
   title.textContent='Operations · '+step.trace.count;fold.append(title)
   fold.ontoggle=()=>{
    if(!fold.open||fold.children.length>1)return
    for(let t=step.trace;t;t=t.prev){const el=document.createElement('div');el.textContent=t.count+' · '+t.title;fold.append(el)}
   }
   host.append(fold)
  }
 }
 if(!row.locked){
  const select=document.createElement('select')
  select.setAttribute('aria-label','Compare layer with')
  for(const other of imageStack)if(other!==row)select.add(new Option('vs '+other.name,other.uid))
  host.append(select)
  const result=add('')
  select.onchange=()=>{
   const ref=imageStack.find(r=>r.uid===+select.value)
   if(!ref)return
   const changes=diff7(recipe(ref.state),now)
   for(const [i,m] of row.state.marks.entries()){
    const other=ref.state.marks[i]
    if(other&&other.strokes.length===m.strokes.length&&m.strokes.some((s,j)=>s!==other.strokes[j]))changes.push(m.name+' · independent stroke lists')
   }
   result.textContent=changes.join('\n')||'Same settings and label summary'
  }
  select.onchange()
 }
}
function snapshot7(...args){return features.history.snapshot7(...args)}
function initLog(){
 for(const row of imageStack)branch7(row,row.locked?null:imageStack[0])
 logbook={entries:[],pos:-1}
 record7('Opened '+source(),null)
}
function record7(...args){return features.history.record7(...args)}
