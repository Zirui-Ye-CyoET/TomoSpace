// Only display state is serialized. The source grid and pick transforms are immutable.
globalThis.Studio98=(()=>{
 const panel=document.createElement('div')
 panel.id='studio98';panel.hidden=true
 const config={fps:30,budget:24,client:1,memory:768,gpu:false,ahead:true,progressive:true,serverOnly:false}
 const view=()=>gallery.open&&browsing>=0
 const target=()=>view()?tomos[browsing]:currentTomo
 const defaults=()=>({clip:[0,0,0,100,100,100],near:0,far:100,light:65,ambient:35,depth:62,ao:0,
  curve:[1,1,1,1,1],mode:'auto',layers:[],bookmarks:[],path:[]})
 const state=t=>t.studio98??=defaults()
 const copy=x=>JSON.parse(JSON.stringify(x))
 const q=s=>panel.querySelector(s),get=k=>q('[data-key="'+k+'"]')
 const notice=m=>q('footer output').textContent=m
 const histories=new WeakMap(),metrics=[]
 let owner,side,clipboard,playing=false,recorder,stop=false,restoreFocus=null
 const row=(key,label,items)=>'<label><span>'+label+'</span><select data-key="'+key+'">'+items.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('')+'</select></label>'
 const slider=(k,l)=>'<label><span>'+l+'</span><input data-key="'+k+'" aria-label="'+l+'" type="range" min="0" max="100"><b class="reading"></b></label>'
 panel.innerHTML=`<header><b>◈  Studio</b><button data-act="prev" title="Previous camera">←</button><button data-act="next" title="Next camera">→</button><button data-act="close" aria-label="Close Studio">×</button></header>
 <details open><summary>Rendering</summary>
 ${row('mode','Projection',[['auto','Default'],['surface','Surface'],['max','Maximum'],['min','Minimum'],['volume','Volume']])}
 ${row('client','Local grid',[[1,'Full · R8'],[2,'Full · Float16'],[0,'Adaptive + server']])}
 ${row('memory','GPU cache',[[384,'384 MiB'],[768,'768 MiB'],[1536,'1.5 GiB'],[3072,'3 GiB']])}
 <label><input type="checkbox" data-key="ahead">Preload next if it fits</label>
 <label><input type="checkbox" data-key="gpu">Try WebGPU · extra texture memory</label>
 <small>Full grid uses display values. Choose 1.5 GiB for a 1024×1024×512 half-float grid or a separate mask. Crop larger grids to load a region.</small>
 ${row('budget','Adaptive texture',[[24,'Eco · 24 MiB'],[64,'Balanced · 64 MiB'],[128,'High · 128 MiB'],[512,'Ultra · 512 MiB']])}
 ${row('fps','Target FPS',[[20,20],[30,30],[60,60]])}
 <label><input type="checkbox" data-key="progressive">Local refinement before native frame</label>
 <label><input type="checkbox" data-key="serverOnly">Server only · skip browser texture</label>
 <small>Display sampling only. Inspect the native grid for fine structure.</small></details>
 <details><summary>Transfer & lighting</summary>
 <canvas class="curve" width="560" height="172" aria-label="Opacity curve"></canvas>
 <small>Drag the five handles from low to high density.</small>
 <div class="sRow"><button data-act="flat">Flat</button><button data-act="low">Low</button><button data-act="high">High</button><button data-act="bell">Band</button></div>
 ${slider('depth','Depth cue')}${slider('light','Key light')}${slider('ambient','Ambient')}${slider('ao','Local occlusion')}
 <small>Lighting affects Surface. Density controls set the visible interval.</small></details>
 <details><summary>Clip & focus</summary>
 ${['X','Y','Z'].map((a,i)=>slider('c'+i,a+' start')+slider('c'+(i+3),a+' end')).join('')}
 ${slider('near','Camera near')}${slider('far','Camera far')}
 <div class="sRow"><button data-act="focus">Focus · F</button><button data-act="reset">Reset clip</button></div>
 <small>Display only · % of volume. Focus uses a selected particle or cursor.</small></details>
 <details><summary>Layers</summary><div data-layers></div><small data-layer-note></small></details>
 <details><summary>Image settings</summary>
 <div class="sRow"><button data-act="copy">Copy</button><button data-act="paste">Paste</button><button data-act="apply">To selected</button></div>
 <label><input type="checkbox" data-key="sync">Link slice tone with Compare</label>
 <small>Black, white, gamma, brightness and invert in normalized display units.</small></details>
 <details><summary>Camera bookmarks</summary>
 <div class="sRow"><input data-title placeholder="Bookmark name" maxlength="60"><button data-act="bookmark">Save</button></div><div data-marks></div></details>
 <details><summary>Camera path & video</summary>
 <div class="sRow"><button data-act="key" class="accent">+ Keyframe</button><button data-act="undoKey">Remove last</button></div>
 <small data-keys></small>
 <label><span>Seconds per leg</span><input data-seconds type="number" min=".5" max="30" step=".5" value="3"></label>
 <div class="sRow"><button data-act="play">Play</button><button data-act="movie">Record path</button><button data-act="stop">Stop</button></div>
 <div class="sRow"><button data-act="record">Record viewport</button><button data-act="snapshot">Snapshot</button></div>
 <label><input type="checkbox" data-hd>HD path · full grid only, no annotations</label>
 <small>WebM · captures the displayed canvas, including visible annotations. Max 2 minutes.</small></details>
 <details><summary>Performance</summary><output data-stats></output>
 <div class="sRow"><button data-act="pause">Pause</button><button data-act="pin">Pin / unpin</button><button data-act="clear">Clear cache</button></div>
 <div class="sRow"><button data-act="cancelTextures">Cancel texture</button><button data-act="retryTextures">Retry texture</button></div>
 <div class="sRow"><button data-act="bench">Measure orbit</button><button data-act="report">Save JSON</button></div></details>
 <footer><output>Ready</output></footer>`
 document.body.append(panel)
 function sample(kind,ms){
  metrics.push({kind,ms:Math.round(ms*100)/100,at:performance.now()})
  if(metrics.length>300)metrics.shift()
 }
 function report(){
  const times=metrics.slice(-60),last=times.at(-1),frames=times.filter(x=>x.kind===last?.kind).slice(-20)
  const sorted=frames.map(x=>x.ms).sort((a,b)=>a-b)
  return {backend:last?.kind||'Idle',median:sorted[Math.floor(sorted.length/2)],p95:sorted[Math.floor(sorted.length*.95)],
   rate:frames.length>1?Math.round((frames.length-1)*1000/Math.max(1,last.at-frames[0].at)):0,textures:Motion3D.stats(),queue:deskTasks.filter(x=>!x.done).length}
 }
 function stats(){
  const r=report(),p=r.textures.find(x=>x.index===target()?.index)
  q('[data-stats]').textContent=[r.backend+' · '+r.rate+' updates/s','Median '+(r.median??'–')+' ms · P95 '+(r.p95??'–')+' ms',
   'Resident textures '+(r.textures.reduce((s,e)=>s+e.bytes,0)/1048576).toFixed(1)+' MiB',
   p?(p.grid?.join('×')||(p.error?'Cancelled or failed':'Loading'))+(p.pin?' · pinned':'')+(p.loading?' · '+Math.round(100*(p.progress||0))+'%':p.full?' · Full':'')+' '+(p.reason||''):'No display texture',
   r.queue+' active tasks · '+(queuePaused?'paused':'running')].join('\n')
  q('[data-act=pause]').textContent=queuePaused?'Resume':'Pause'
 }
 const refresh=()=>view()?queueView():render()
 function decorate(spec,t){
  if(!t?.studio98)return
  const s=t.studio98
  if(s.mode==='auto'&&s.curve.every(x=>x===1)&&s.depth===62&&s.near===0&&s.far===100&&s.clip.every((x,i)=>x===(i<3?0:100)))return
  spec.style=[s.near/100,s.far/100,s.depth/100,s.light/100,s.ambient/100,s.ao/100,...s.curve]
  if(s.mode!=='auto')spec.method=s.mode
  const b=spec.bounds||[0,0,0,1,1,1]
  spec.bounds=b.map((n,i)=>i<3?Math.max(n,s.clip[i]/100):Math.min(n,s.clip[i]/100))
  return spec
 }
 function curve(){
  const g=q('.curve').getContext('2d'),values=state(owner).curve
  g.clearRect(0,0,560,172);g.lineWidth=2;g.strokeStyle='#253749'
  for(let i=0;i<=4;i++){g.beginPath();g.moveTo(14+i*133,0);g.lineTo(14+i*133,172);g.stroke()}
  g.beginPath();values.forEach((x,i)=>g.lineTo(14+i*133,158-x*144));g.strokeStyle='#6bdcc9';g.lineWidth=4;g.stroke()
  values.forEach((x,i)=>{g.beginPath();g.arc(14+i*133,158-x*144,8,0,Math.PI*2);g.fillStyle='#a7eee2';g.fill()})
 }
 function capture(){
  const s=state(owner),v=views[2]
  const common={side,style:copy({clip:s.clip,near:s.near,far:s.far,mode:s.mode,curve:s.curve,depth:s.depth,light:s.light,ambient:s.ambient,ao:s.ao,layers:s.layers})}
  return side?{...common,angles:owner.stack.angles.slice(),pose:copy(reviewNow().pose||null),position:owner.stack.position.slice(),zoom:reviewNow().magnification||1,volume:copy(volumeOptions()),mode:viewMode,method:$("#rayMethod").value}:
   {...common,angle,elevation,pan:v.pan.slice(),zoom:v.zoom??v.fit??1,position:P.slice(),band:band.slice(),opacity:+$('#rayOpacity').value,invert:$('#invert3D').checked,mask:$('#maskOverlay2D').checked}
 }
 function restore(c){
  if(c.side!==side)throw Error('Use the original viewer for this camera')
  Object.assign(state(owner),copy(c.style))
  if(side){
   if(c.pose)reviewNow().pose=copy(c.pose)
   owner.stack.angles=c.angles.slice();owner.stack.position=c.position.slice()
   reviewNow().magnification=c.zoom;reviewNow().volume=copy(c.volume)
   if(viewMode!==c.mode)chooseView(c.mode)
   if(c.method)$('#rayMethod').value=c.method
   for(const k of ['low','high','opacity'])$('#vol'+k).value=c.volume[k]
  }else{
   angle=c.angle;elevation=c.elevation;views[2].pan=c.pan.slice();views[2].zoom=c.zoom
   P=c.position.map((x,i)=>clamp(Math.round(x),0,D[i]-1));setBand(...c.band)
   $('#rayOpacity').value=c.opacity;$('#invert3D').checked=c.invert;$('#maskOverlay2D').checked=c.mask
  }
  refresh()
 }
 function history(){
  let h=histories.get(owner)
  if(!h){h=[[],[]];histories.set(owner,h)}
  return h[+side]
 }
 function checkpoint(){
  const h=history(),snap=capture()
  if(JSON.stringify(h[h.cursor])===JSON.stringify(snap))return
  h.splice((h.cursor??-1)+1);h.push(snap);if(h.length>40)h.shift()
  h.cursor=h.length-1
 }
 function sync(){
  const s=state(owner)
  for(const el of panel.querySelectorAll('[data-key]')){
   const k=el.dataset.key,v=Object.hasOwn(config,k)?config[k]:/^c\d/.test(k)?s.clip[+k[1]]:s[k]
   if(el.type==='checkbox')el.checked=!!v
   else el.value=v
   if(el.type==='range')el.nextElementSibling.textContent=v
  }
  curve();stats();layerUI()
  const list=q('[data-marks]');list.replaceChildren()
  s.bookmarks.forEach((b,i)=>{
   if(b.camera.side!==side)return
   const r=document.createElement('div');r.className='sRow'
   r.append(deskButton(b.name,()=>{checkpoint();restore(b.camera);checkpoint();sync()}),deskButton('×',()=>{s.bookmarks.splice(i,1);touchProject();sync()}))
   list.append(r)
  })
  q('[data-keys]').textContent=s.path.length+' keyframes · '+(s.path[0]?.side?'View':'Navigate')
 }
 function open(){
  if(!target()||view()&&!target().stack)return
  panel.hidden=false;owner=target();side=view();restoreFocus=null
  ;(side?gallery:document.body).append(panel)
  checkpoint();sync()
 }
 $('#sceneModeBtn').after(deskButton('Studio',open,'navStudio'))
 $('#viewTools').after(deskButton('Studio',open,'viewStudio'))
 $('#adjust').insertAdjacentElement('afterend',deskButton('Image & Studio',open,'sliceStudio'))
 let timer
 function settle(){
  if(panel.hidden||playing)return
  clearTimeout(timer);timer=setTimeout(()=>{if(owner===target()&&view()===side)checkpoint()},300)
 }
 document.addEventListener('pointerup',settle,true)
 document.addEventListener('wheel',settle,true)
 setInterval(()=>{
  $('#viewStudio').hidden=$('#viewTools').hidden
  $('#sliceStudio').hidden=!volume||!oblique.on
  if(panel.hidden)return
  if(owner!==target()||view()!==side){stop=true;panel.hidden=true;finishRecording();return}
  stats()
 },400)
 const header=q('header')
 header.onpointerdown=e=>{
  if(e.target.closest('button'))return
  const r=panel.getBoundingClientRect(),dx=e.clientX-r.left,dy=e.clientY-r.top
  header.setPointerCapture(e.pointerId)
  header.onpointermove=p=>{
   panel.style.left=clamp(p.clientX-dx,0,Math.max(0,innerWidth-r.width))+'px'
   panel.style.top=clamp(p.clientY-dy,0,innerHeight-70)+'px'
   panel.style.right='auto'
  }
  header.onlostpointercapture=()=>header.onpointermove=null
 }
 panel.oninput=e=>{
  const el=e.target,k=el.dataset.key
  if(!k)return
  const s=state(owner),v=el.type==='checkbox'?el.checked:el.tagName==='SELECT'&&k==='mode'?el.value:+el.value
  if(Object.hasOwn(config,k)){
   config[k]=v
   if(['client','memory','budget','gpu','serverOnly'].includes(k)){
    Motion3D.clear()
    if(view()){serverRay?.controller.abort();serverRay=null}
    else{navServerRay?.controller.abort();navServerRay=null}
   }
  }else if(/^c\d/.test(k)){
   const i=+k[1];s.clip[i]=i<3?Math.min(v,s.clip[i+3]-1):Math.max(v,s.clip[i-3]+1)
  }else s[k]=k==='near'?Math.min(v,s.far-1):k==='far'?Math.max(v,s.near+1):v
  if(k==='mode'&&!side)$('#renderStyle').value='volume'
  if(k==='sync'&&v)s.tone=tone()
  if(el.type==='range'){el.value=k[0]==='c'?s.clip[+k[1]]:s[k];el.nextElementSibling.textContent=el.value}
  touchProject();refresh()
 }
 q('.curve').onpointerdown=e=>{
  const c=e.target,r=c.getBoundingClientRect(),i=clamp(Math.round(((e.clientX-r.left)*560/r.width-14)/133),0,4)
  c.setPointerCapture(e.pointerId)
  c.onpointermove=p=>{state(owner).curve[i]=clamp((158-(p.clientY-r.top)*172/r.height)/144,0,1);curve();refresh();touchProject()}
  c.onlostpointercapture=()=>c.onpointermove=null;c.onpointermove(e)
 }
 const pending=new Map(),cache=new Map(),ids=new WeakMap()
 let serial=0
 function rows(t){
  if(!t?.studio98)return []
  const refs=sourceGrid(t).auxiliary||[]
  return t.studio98.layers.filter(l=>l.model||refs.some(a=>a.name===l.name&&a.hash===l.hash&&!a.relative&&!t.variant&&!t.auxVariant))
 }
 function layerUI(){
  const list=q('[data-layers]'),s=state(owner)
  list.replaceChildren()
  const refs=sourceGrid(owner).auxiliary||[]
  for(const a of refs)if(!s.layers.some(l=>l.name===a.name&&l.hash===a.hash))
   s.layers.push({name:a.name,hash:a.hash,color:a.kind==='Mask'?'#55dfbc':'#ffae61',alpha:45,threshold:a.kind==='Mask'?30:65})
  if(!s.layers.some(l=>l.model))s.layers.push({model:true,name:'Model geometry',color:'#8edbef',alpha:90})
  for(const l of rows(owner)){
   const r=document.createElement('div')
   r.innerHTML='<label><input type="checkbox"><span></span><input type="color"><button>Solo</button><button title="Move up">↑</button><button title="Lock settings">Lock</button></label><div class="sRow"><input type="range" title="Opacity" max="100"><input type="range" title="Threshold" max="100"></div>'
   r.querySelector('span').textContent=l.name
   const [show,color,alpha,threshold]=r.querySelectorAll('input'),[solo,up,lock]=r.querySelectorAll('button')
   show.checked=!!l.visible;color.value=l.color;alpha.value=l.alpha;threshold.value=l.threshold||0
   threshold.hidden=!!l.model
   for(const el of [color,alpha,threshold,up])el.disabled=!!l.lock
   lock.textContent=l.lock?'Unlock':'Lock'
   solo.classList.toggle('accent',!!l.solo)
   const update=()=>{touchProject();refresh()}
   r.oninput=()=>{Object.assign(l,{visible:show.checked,color:color.value,alpha:+alpha.value,threshold:+threshold.value});if(!show.checked)l.solo=false;update()}
   up.onclick=()=>{const i=s.layers.indexOf(l);if(i>0){s.layers.splice(i,1);s.layers.splice(i-1,0,l);layerUI();update()}}
   lock.onclick=()=>{l.lock=!l.lock;layerUI();update()}
   solo.onclick=()=>{for(const a of s.layers)a.solo=a===l&&!l.solo;l.visible=true;layerUI();update()}
   list.append(r)
  }
  q('[data-layer-note]').textContent='Mask / Score · opacity and threshold on aligned orthoslices. Model geometry uses the active grid. '+(refs.length+1-rows(owner).length)+' unavailable maps.'
 }
 function activeLayers(t){
  if(document.documentElement.classList.contains('peekHeld'))return []
  const all=rows(t).filter(l=>l.visible)
  return all.some(l=>l.solo)?all.filter(l=>l.solo):all
 }
 async function angledLayer(c,t,frame,signal,mask){
  const {basis,w,h}=frame
  let values,lo,hi
  if(local?.streaming&&t.index!=null){
   const res=await new VolumeAPI(local.key,directoryKey).slice({index:t.index,stamp:t.stamp,axis:'oblique',quality:'float',pos:null,radius:0,w,h,basis,count:1},signal)
   values=new Float32Array(await res.arrayBuffer())
   const meta=JSON.parse(res.headers.get('X-Plane'))
   lo=meta.low;hi=meta.high
  }else{
   const vol=localDensity(t)||await readMRC(await entryFile(t,signal))
   values=new Float32Array(w*h)
   lo=vol.center-vol.width/2;hi=lo+vol.width
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let off=0
    for(let k=0;k<3;k++){
     const b=basis[k],v=Math.round(b[3]+x*b[0]+y*b[1])
     if(v<0||v>=vol.shape[k]){off=-1;break}
     off+=v*vol.stride[k]
    }
    values[y*w+x]=off<0?NaN:voxel(vol,off)
   }
  }
  grayCanvas(c,w,h,(x,y)=>{
   const v=values[(h-1-y)*w+x]
   return mask?(v>0?255:0):255*(v-lo)/(hi-lo||1)
  })
 }
 function overlay(t,ctx,mode,pos,rect,frame=null){
  if(!t?.studio98||mode>2||mode<0)return
  for(const layer of activeLayers(t)){
   const [x,y,w,h]=rect,[i,j,k]=viewPlanes[mode]
   if(layer.model){
    if(!frame&&!guidesHidden())geometry(t,ctx,null,{x,y,w,h,i,j,k,pos})
    continue
   }
   const ref=sourceGrid(t).auxiliary.find(a=>a.name===layer.name&&a.hash===layer.hash)
   if(!ref||ref.relative||t.variant||t.auxVariant)continue
   if(!ids.has(ref))ids.set(ref,++serial)
   const key=[ids.get(ref),mode,pos,JSON.stringify(frame),layer.threshold,layer.color].join()
   const image=cache.get(key)
   if(image){
    ctx.save();ctx.globalAlpha=layer.alpha/100;ctx.drawImage(image,x,y,w,h);ctx.restore()
    continue
   }
   const slot=ids.get(ref)+'/'+mode+'/'+(frame?'slice':'plane')
   if(pending.get(slot)?.key===key)continue
   pending.get(slot)?.abort()
   const ctl=new AbortController();ctl.key=key;pending.set(slot,ctl)
   ;(async()=>{
    const aux=await openAuxiliary(ref)
    const [a,b]=await Promise.all([compareHeader(aux),compareHeader(t)])
    if(['shape','order','origin','spacing'].some(k=>!a[k]||!b[k]||a[k].some((n,i)=>!Number.isFinite(n-b[k][i])||Math.abs(n-b[k][i])>1e-4)))throw Error('Layer grid mismatch')
    const c=document.createElement('canvas')
    if(frame)await angledLayer(c,aux,frame,ctl.signal,ref.kind==='Mask')
    else if(ref.kind==='Mask'&&local?.streaming&&aux.index!=null){
     const p=await streamRead(aux,['XY','XZ','YZ'][mode],pos,'mask',ctl.signal)
     grayCanvas(c,p.w,p.h,(x,y)=>p.data[y*p.w+x])
    }else await deskPlane(c,aux,mode,pos,ctl.signal,2048)
    if(pending.get(slot)!==ctl)return
    const g=c.getContext('2d'),im=g.getImageData(0,0,c.width,c.height),data=im.data
    const rgb=[1,3,5].map(n=>parseInt(layer.color.slice(n,n+2),16))
    for(let n=0;n<data.length;n+=4){
     const val=data[n];data[n]=rgb[0];data[n+1]=rgb[1];data[n+2]=rgb[2]
     data[n+3]=val>=layer.threshold*2.55?val:0
    }
    g.putImageData(im,0,0)
    if(cache.size>=12)cache.delete(cache.keys().next().value)
    cache.set(key,c)
    if(compareDialog.open){for(const pane of comparePanes)if(compareSources[pane.select.selectedIndex]?.root===t)paintCompare(pane)}
    else if(t===target())refresh()
   })().catch(e=>{if(!ctl.signal.aborted)notice(e.message)}).finally(()=>{if(pending.get(slot)===ctl)pending.delete(slot)})
  }
 }
 function geometry(t,g,proj,plane){
  const layer=activeLayers(t).find(l=>l.model)
  if(!layer||guidesHidden()||(!view()&&modOn&&plane))return
  const sets=t===currentTomo&&modSource===volume?objects:t.state?.model?.objects||t.annotationObjects||[]
  const dims=t.stack?.shape||D
  g.save();g.globalAlpha=layer.alpha/100;g.strokeStyle=layer.color;g.lineWidth=1.4
  for(const o of sets){
   if(!o.shown)continue
   g.beginPath()
   o.items.forEach((item,index)=>{
    if(o.records?.[index]?.excluded)return
    let pen=false
    for(const p of item){
     if(!p||p.length<3)continue
     let x,y,scale
     if(plane){
      const {i,j,k,w,h,pos}=plane
      if(Math.abs(p[k]-pos)>Math.max(1,o.size||1)){pen=false;continue}
      scale=w/dims[i];x=plane.x+(p[i]+.5)*scale;y=plane.y+h-(p[j]+.5)*h/dims[j]
     }else{
      const c=state(t).clip
      if(p.some((n,i)=>(n+.5)*100/dims[i]<c[i]||(n+.5)*100/dims[i]>c[i+3])){pen=false;continue}
      const out=proj(p.map(v=>v+.5))
      if(.5-out[2]<state(t).near/100||.5-out[2]>state(t).far/100){pen=false;continue}
      x=out[0];y=out[1];scale=views[2].zoom||views[2].fit
     }
     if(!o.type){const r=clamp((o.size||2)*scale,2,40);g.moveTo(x+r,y);g.arc(x,y,r,0,Math.PI*2)}
     else{if(pen)g.lineTo(x,y);else g.moveTo(x,y);pen=true}
    }
   })
   g.stroke()
  }
  g.restore()
 }
 const span=()=>[volume.center-volume.width*128/255,volume.width/255]
 function tone(){
  if(side){const {black,white,gamma,bright,invert}=reviewTone();return {black,white,gamma,bright,invert}}
  const [base,k]=span()
  return {black:(black-base)/k,white:(white-base)/k,gamma,bright:brightness,invert:inverted}
 }
 function applyTone(s){
  if(side){setReviewTone(s);initReviewImage()}
  else{const [base,k]=span();brightness=s.bright;inverted=s.invert;$('#invert').checked=inverted;setLevels(base+s.black*k,base+s.white*k,s.gamma);render()}
 }
 function compareTone(t,c){
  if(!t?.studio98?.sync)return
  const a=t.studio98.tone||t.review?.image
  if(!a)return
  const g=c.getContext('2d'),im=g.getImageData(0,0,c.width,c.height),data=im.data
  const lut=Uint8ClampedArray.from({length:256},(_,v)=>SharedImageUI.mapGray(v,a.black,a.white,a.gamma,a.bright,a.invert))
  for(let i=0;i<data.length;i+=4)data[i]=data[i+1]=data[i+2]=lut[data[i]]
  g.putImageData(im,0,0)
 }
 function focus(){
  if(side||oblique.on)throw Error('Focus is available in Navigate 3D')
  if(restoreFocus){restore(restoreFocus);restoreFocus=null;return}
  restoreFocus=capture()
  const p=modSource===volume&&obj?.shown&&!obj.type&&obj.items[instance]?.[0]||P
  const v=views[2],radius=Math.max(12,(modSource===volume&&obj?.size||6)*4),s=state(owner)
  const [l,h]=viewBox()
  if(p.some((n,i)=>n<l[i]||n>=h[i])){restoreFocus=null;throw Error('Selection is outside the current crop')}
  for(let i=0;i<3;i++){
   s.clip[i]=Math.max(0,Math.floor(100*(p[i]-radius)/D[i]))
   s.clip[i+3]=Math.min(100,Math.ceil(100*(p[i]+radius+1)/D[i]))
  }
  s.near=0;s.far=100
  v.zoom=Math.min(v.c.clientWidth,v.c.clientHeight)/radius/3
  v.pan=[0,0]
  const units=metric().map(x=>x/metric()[0]||1),w=v.c.clientWidth,height=v.c.clientHeight
  const [x,y]=Runtime.camera(v,w,height,l,h,units,angle,elevation).proj(p.map(n=>n+.5))
  v.pan=[w/2-x,height/2-y];$('#renderStyle').value='volume';render()
 }
 function frame(a,b,t){
  const f=copy(t<1?a:b),lerp=(x,y)=>x+(y-x)*t
  for(const k of ['zoom','angle','elevation','opacity'])if(k in a)f[k]=lerp(a[k],b[k])
  for(const k of ['angles','pan','position','band'])if(a[k])f[k]=a[k].map((x,i)=>lerp(x,b[k][i]))
  f.position=f.position.map(Math.round)
  for(const k of ['near','far','light','ambient','ao','depth'])f.style[k]=lerp(a.style[k],b.style[k])
  for(const k of ['clip','curve'])f.style[k]=a.style[k].map((x,i)=>lerp(x,b.style[k][i]))
  if(side)for(const k of ['low','high','opacity'])f.volume[k]=lerp(a.volume[k],b.volume[k])
  return f
 }
 const canvas=()=>side?viewXY:oblique.on?oblique.c:views[2].c
 async function save(name,blob,folder){
  if(chosen||serverActive())notice('Saved · '+folder+'/'+await saveLocal(name,blob,folder))
  else{downloadBlob(name,blob);notice('Download · '+name)}
 }
 function finishRecording(){
  if(recorder?.state==='recording')recorder.stop()
 }
 function record(source=canvas()){
  if(recorder)throw Error('Recording already active')
  if(!window.MediaRecorder||!MediaRecorder.isTypeSupported('video/webm'))throw Error('WebM recording unavailable in this browser')
  const stream=source.captureStream(config.fps),parts=[],dir=directoryKey,root=chosen
  const r=recorder=new MediaRecorder(stream,{mimeType:'video/webm',videoBitsPerSecond:12000000})
  const limit=setTimeout(()=>{stop=true;finishRecording()},120000)
  r.ondataavailable=e=>{if(e.data.size)parts.push(e.data)}
  r.onstop=async()=>{
   clearTimeout(limit);stream.getTracks().forEach(t=>t.stop());recorder=null
   try{
    if(!parts.length)throw Error('No frames captured')
    const name='Viewport-'+Date.now()+'.webm',blob=new Blob(parts,{type:'video/webm'})
    if(dir!==directoryKey||root!==chosen)downloadBlob(name,blob)
    else await save(name,blob,'Movie')
   }catch(e){notice(e.message)}
  }
  r.start(500);notice('Recording · Stop to save')
  refresh()
 }
 const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve))
 async function play(movie,benchmark=false){
  if(playing||recorder)throw Error('Stop the current playback first')
  const start=capture(),path=benchmark?[start,copy(start)]:copy(state(owner).path)
  if(benchmark){
   if(side)path[1].angles[1]+=120
   else path[1].angle+=2*Math.PI/3
  }
  if(path.length<2||path.some(c=>c.side!==side))throw Error('Add two keyframes in this viewer')
  if(side&&viewMode!==3||!side&&(oblique.on||!densityActive()))throw Error('Open 3D Volume first')
  const length=benchmark?3000:1000*clamp(+q('[data-seconds]').value,.5,30)*(path.length-1)
  if(movie&&length>119000)throw Error('Shorten the path to under 119 seconds')
  let hd
  if(movie&&q('[data-hd]').checked){
   hd=document.createElement('canvas')
   const scale=1080/Math.min(canvas().width,canvas().height)
   hd.width=Math.round(canvas().width*scale/2)*2;hd.height=Math.round(canvas().height*scale/2)*2
   if(Math.max(hd.width,hd.height)>4096||!Motion3D.capture(canvas(),hd))throw Error('Wait for a full local grid and use a standard aspect ratio')
  }
  if(movie)record(hd)
  playing=true;stop=false
  const begin=performance.now(),poses=[],source=owner
  metrics.length=0
  if(side)orbitActive=true
  try{
   while(!stop&&source===target()&&side===view()){
    const elapsed=performance.now()-begin,progress=Math.min(1,elapsed/length)*(path.length-1)
    const i=Math.min(path.length-2,Math.floor(progress)),x=progress-i
    restore(frame(path[i],path[i+1],benchmark?x:x*x*(3-2*x)))
    if(hd){
     await tick()
     if(!Motion3D.capture(canvas(),hd))throw Error('Local grid no longer available')
    }
    poses.push(elapsed)
    if(progress>=path.length-1)break
    await tick()
   }
   await tick()
   if(benchmark){
    const rate=1000*metrics.length/Math.max(1,performance.now()-begin)
    const advise=rate>=20?'Keep current quality':Motion3D.stats().some(x=>x.full)?'Try Adaptive or reduce viewport size':'Try a full local grid or server CUDA'
    notice(poses.length+' poses · '+rate.toFixed(1)+' updates/s · '+advise)
   }
  }finally{
   playing=false
   if(side)orbitActive=false
   if(source===target()&&side===view()){if(benchmark)restore(start);refresh();sync()}
   if(movie)finishRecording()
  }
 }
 async function act(k){
  if(k==='stop'){stop=true;finishRecording();return}
  if(k==='close'){stop=true;finishRecording();panel.hidden=true;return}
  if(playing||owner!==target()||side!==view())return
  const s=state(owner),h=history()
  if(k==='prev'||k==='next'){
   if(k==='prev')checkpoint()
   const at=h.cursor+(k==='prev'?-1:1)
   if(h[at]){h.cursor=at;restore(h[at]);sync()}
   return
  }
  checkpoint()
  if(k==='focus')focus()
  if(k==='reset'){s.clip=defaults().clip;s.near=0;s.far=100;restoreFocus=null}
  if(['flat','low','high','bell'].includes(k))s.curve=({flat:[1,1,1,1,1],low:[1,.8,.2,0,0],high:[0,0,.2,.8,1],bell:[0,.25,1,.25,0]})[k]
  if(k==='bookmark'){
   const name=q('[data-title]').value.trim()||'Camera '+(s.bookmarks.length+1)
   s.bookmarks.push({name,camera:capture()});q('[data-title]').value=''
  }
  if(k==='key'){
   if(side&&viewMode!==3||!side&&(oblique.on||!densityActive()))throw Error('Open 3D Volume first')
   if(s.path.length&&s.path[0].side!==side)throw Error('Remove the other viewer’s keyframes first')
   if(s.path.length>=64)throw Error('Maximum 64 keyframes')
   s.path.push(capture())
  }
  if(k==='undoKey')s.path.pop()
  if(['play','movie','bench'].includes(k))return play(k==='movie',k==='bench')
  if(k==='record')return record()
  if(k==='snapshot'){
   const blob=await new Promise(resolve=>canvas().toBlob(resolve))
   if(!blob)throw Error('Could not capture the viewport')
   return save('Studio-'+Date.now()+'.png',blob,'Image')
  }
  if(k==='copy'){clipboard=tone();notice('Copied display settings')}
  if(k==='paste'){if(!clipboard)throw Error('Copy image settings first');applyTone(clipboard)}
  if(k==='apply'){
   const a=tone(),selection=tomos.filter(t=>t.selected)
   for(const t of selection){
    Object.assign(reviewOf(t).image??=defaultReviewImage(),a)
    state(t).tone=copy(a)
   }
   notice('Applied to '+selection.length+' selected slice views')
  }
  if(k==='pause'){$('#pauseJobs').click();if(!queuePaused)Motion3D.resume()}
  if(k==='pin')Motion3D.pin(owner.index)
  if(k==='cancelTextures'){Motion3D.cancel(owner.index);notice('Stopped pending browser texture transfer')}
  if(k==='retryTextures'){Motion3D.retry(owner.index);notice('Retry requested for available texture jobs')}
  if(k==='clear'){Motion3D.clear();cache.clear();for(const ctl of pending.values())ctl.abort();pending.clear();notice('Display textures and overlay cache cleared')}
  if(k==='report')return save('Performance-'+Date.now()+'.json',new Blob([JSON.stringify({summary:report(),samples:metrics},null,2)]),'Movie')
  if(['key','undoKey','bookmark','focus','reset','flat','low','high','bell','apply'].includes(k))touchProject()
  sync();refresh();checkpoint()
 }
 panel.onclick=e=>{const k=e.target.dataset.act;if(k)act(k).catch(err=>notice(err.message))}
 document.addEventListener('keydown',e=>{
  if(e.repeat||e.defaultPrevented||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||e.target.closest('input,select,textarea,[contenteditable=true]'))return
  if(!panel.hidden&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();act(playing||recorder?'stop':'close');return}
  if(e.key.toLowerCase()!=='f'||gallery.open||!volume||oblique.on||mainView()!==views[2]||document.querySelector('dialog[open]'))return
  e.preventDefault();e.stopImmediatePropagation()
  if(panel.hidden||owner!==currentTomo)open()
  act('focus').catch(err=>notice(err.message))
 },true)
 return {config,sample,decorate,overlay,geometry,compareTone,open,act,report,frame,
  advanced(t){
   const a=t?.studio98
   return !!a&&(a.mode!=='auto'||a.near!==0||a.far!==100||a.depth!==62||a.curve.some(x=>x!==1)||a.clip.some((x,i)=>x!==(i<3?0:100)))
  },
  link(){if(owner&&owner===target()&&side===view()&&owner.studio98?.sync)owner.studio98.tone=tone()}}
})()
