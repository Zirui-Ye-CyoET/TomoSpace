function cineLook(t,mode,pos,dir,nav){
 if(!dir||!t?.stack?.remote||cine||!+$('#qualityAhead').value||mode>2||(!nav&&quality()==='Preview'))return
 const fmt=!nav&&quality()==='Original'?'float':'display'
 if(ahead86?.keys.has(cineKey(t,mode,pos,fmt))&&ahead86.dir===dir)return
 ahead86?.abort()
 const positions=[],n=t.stack.shape[viewPlanes[mode][2]]
 for(let i=1;i<=6;i++){
  const p=pos+i*dir
  if(p>=0&&p<n&&!streamPlanes.has(cineKey(t,mode,p,fmt)))positions.push(p)
 }
 if(!positions.length)return
 const job=ahead86=new AbortController()
 job.dir=dir;job.keys=new Set(positions.map(p=>cineKey(t,mode,p,fmt)))
 setTimeout(()=>{if(!job.signal.aborted)cineRun(t,mode,positions,fmt,job.signal).catch(()=>{}).finally(()=>{if(ahead86===job)ahead86=null})},32)
}
function cinePaint(frame,s){
 if(!cine||cine.nav||frame.data instanceof Float32Array)return false
 const t=reviewTone()
 if(t.filter||t.relative)return false
 const {w,h,data,low,high}=frame,lut=new Uint32Array(256)
 for(let i=0;i<256;i++){
  const v=(low+i*(high-low)/255-s.lo)*s.gain
  const f=clamp((v-t.black)/(t.white-t.black),0,1)**(1/t.gamma)
  const gray=Math.round(clamp(t.bright+255*(t.invert?1-f:f),0,255))
  lut[i]=0xff000000|gray*0x010101
 }
 if(viewXY.width!==w)viewXY.width=w
 if(viewXY.height!==h)viewXY.height=h
 if(cine.im?.width!==w||cine.im?.height!==h)cine.im=new ImageData(w,h)
 const pixels=new Uint32Array(cine.im.data.buffer)
 for(let y=0,k=0;y<h;y++){
  let idx=(h-1-y)*w
  for(let x=0;x<w;x++)pixels[k++]=lut[data[idx++]]
 }
 viewXY.getContext('2d').putImageData(cine.im,0,0)
 return true
}
function cineStop(note){
 ahead86?.abort();ahead86=null
 if(!cine)return
 const job=cine
 cine=null;job.controller.abort();cancelAnimationFrame(job.frame)
 job.ui.play.textContent='▶';job.ui.play.classList.remove('on')
 job.ui.report.textContent=note||('Paused · '+job.shown+' frames')
 if(!job.nav&&browsing>=0)queueView()
 if(job.nav==='navigate'&&volume&&!gallery.open)render()
 appState.playback={frames:job.shown,fps:job.fps||0,p95:job.p95||0}
}
function* cineSequence(first,last,start,dir,loop){
 let p=start
 if(p<first||p>last)p=dir>0?first:last
 for(;;){
  yield p
  p+=dir
  if(p<first||p>last){
   if(loop==='Once'||first===last)return
   if(loop==='Loop')p=dir>0?first:last
   else{dir=-dir;p+=dir*2}
  }
 }
}
// A displayed slice becomes the newest LRU entry. Protect the queued run so
// recent history cannot evict the next slice just before playback reaches it.
function cineEvictionKey(cache,pinned){
 for(const key of cache.keys())if(!pinned?.has(key))return key
 return cache.keys().next().value
}
function cineStart(ui,dir,restart=false){
 cineStop()
 const {entry:t,mode,nav}=ui.source()
 const isNavMain=nav==='navigate'
 if(isNavMain){if(!t||!volume||mode>2)return}
 else if(!t?.stack||mode>2)return
 if(nav&&!isNavMain&&!nav.ready())throw Error('Wait for the linked planes')
 if(!nav&&quality()==='Preview'){$('#qualityMode').value='Adaptive';$('#qualityMode').onchange()}
 const [first,last]=ui.bounds()
 const [i,j,k]=viewPlanes[mode],s=t.stack,shape=isNavMain?D:s.shape
 const fmt=!nav&&quality()==='Original'?'float':'display'
 const navStream=isNavMain&&!!volume?.streaming&&!!local?.key
 const stream=!isNavMain&&s.remote&&(nav||!localDensity(t))
 const navAxis=k===2?'XY':k===1?'XZ':'YZ'
 const navRadius=isNavMain?clamp(Math.floor(+$('#depth').value/2),0,50):0
 const navProj=isNavMain?($('#mode')?.value||'Mean'):'Mean'
 const navKey=p=>navAxis+'/'+p+'/'+navRadius+'/'+navProj
 const bytesPerFrame=shape[i]*shape[j]*(navStream?5:fmt==='float'?4:1)
 const maxFrames=Math.max(1,Math.floor(+$('#qualityLimit').value*1048576*.8/bytesPerFrame))
 const capacity=Math.min(maxFrames,Math.max(24,+ui.buffer.value||0))
 const lead=Math.min(capacity,+ui.buffer.value||8)

 const id=cine={ui,nav,controller:new AbortController(),shown:0}
 const curPos=isNavMain?P[k]:s.position[k]
 const start=restart?(dir>0?first:last):curPos+dir
 const generator=cineSequence(first,last,start,dir,ui.loop.value)
 const sequence=[],pending=new Set()
 const queued=id.queued=new Set()
 let ended=false,fetching=0,deadline=0,since=0,buffering=0
 ui.play.textContent='Ⅱ';ui.play.classList.add('on')
 const fps=()=>clamp(+ui.speed.value||20,1,60)
 const key=p=>cineKey(t,mode,p,fmt)
 function fill(){
  while(sequence.length<capacity&&!ended){
   const n=generator.next()
   if(n.done)ended=true
   else {
    sequence.push(n.value)
    if(stream||navStream)queued.add(navStream?navKey(n.value):key(n.value))
   }
  }
  if(navStream){
   if(fetching>=2)return
   const vol=volume
   const group=[]
   for(const z of new Set(sequence)){
    if(pending.has(z)||vol._cache.has(navKey(z)))continue
    // Reuse an already displayed View plane only on the very same native grid.
    const frame=!navRadius&&cachedPlane(cineKey(vol.entry,mode,z,'display'))
    if(frame&&frame.w===D[i]&&frame.h===D[j]){
     putNavStreamCache(vol,navKey(z),flipStreamPlane(frame.data,frame.w,frame.h,frame.low,frame.high),'display8')
    }else group.push(z)
    if(group.length===8)break
   }
   if(!group.length||(since&&!ended&&group.length<Math.min(4,capacity)&&
       (vol._cache.has(navKey(sequence[0]))||pending.has(sequence[0]))))return
   group.forEach(z=>pending.add(z))
   fetching++
   cineRun(vol.entry,mode,group,'display',id.controller.signal,{
    shape:D.slice(),radius:navRadius,proj:navProj,
    receive(z,meta,bytes){
     if(cine!==id||volume!==vol)return
     putNavStreamCache(vol,navKey(z),flipStreamPlane(bytes,meta.w,meta.h,meta.low,meta.high),'display8')
    }
   }).catch(error=>{if(cine===id)cineStop(error.message)}).finally(()=>{
    fetching--;group.forEach(z=>pending.delete(z))
   })
   return
  }
  if(!stream||fetching>=2)return
  const missing=[...new Set(sequence.filter(z=>!pending.has(z)&&!streamPlanes.has(key(z))))]
  if(!missing.length||since&&missing.length<Math.min(6,capacity)&&!ended&&(pending.has(sequence[0])||streamPlanes.has(key(sequence[0]))))return
  const group=missing.slice(0,8)
  fetching++
  group.forEach(z=>pending.add(z))
  cineRun(t,mode,group,fmt,id.controller.signal).catch(e=>{if(cine===id)cineStop(e.message)}).finally(()=>{
    fetching--;group.forEach(z=>pending.delete(z))
  })
 }
 function next(now){
  if(id!==cine)return
  const source=ui.source()
  if(source.entry!==t||(!isNavMain&&t.stack!==s)||source.mode!==mode||document.hidden||(isNavMain?gallery.open||!volume:(!gallery.open||nav&&!nav.open)))return cineStop()
  if(navStream&&(clamp(Math.floor(+$('#depth').value/2),0,50)!==navRadius||($('#mode')?.value||'Mean')!==navProj))return cineStop('Projection changed')
  fill()
  if(!sequence.length)return cineStop('Finished · '+id.shown+' frames')
  const z=sequence[0],frame=stream&&cachedPlane(key(z))
  const navReady=!navStream||volume._cache.has(navKey(z))
  if(navStream&&(!navReady||!since&&sequence.slice(0,lead).some(n=>!volume._cache.has(navKey(n))))){
   if(!buffering)buffering=now
   if(now-buffering>100||!id.shown)ui.report.textContent='Buffering · '+z+' · '+pending.size+' pending'
  }else if(stream&&(!frame||!since&&sequence.slice(0,lead).some(x=>!streamPlanes.has(key(x))))){
   if(!buffering)buffering=now
   if(now-buffering>100||!id.shown)ui.report.textContent='Buffering · '+z+' · '+pending.size+' pending'
  }else if(now+.5>=deadline){
   if(!since)since=now
   buffering=0
   sequence.shift()
   if((stream||navStream)&&!sequence.includes(z))queued.delete(navStream?navKey(z):key(z))
   if(isNavMain&&!navStream){P[k]=z;render()}
   else if(isNavMain){
    P[k]=z
    const planeIndex=views.findIndex(v=>v.a?.[2]===k)
    if(planeIndex<0||oblique.on)render()
    else{
     // Redraw the changing plane. Cross-plane markers share the new cursor.
     render(1<<planeIndex)
     drawGuides()
     $('#world').textContent='Voxel   '+P.join('   ')
    }
   }
   else if(nav)nav.present(mode,z,frame)
   else{
    s.position[k]=z
    cancelAnimationFrame(viewFrame);viewFrame=0
    const tone=reviewTone()
    if(stream&&fmt==='display'&&reviewZoom()===1&&!tone.filter&&!tone.relative&&viewXY.width===frame.w&&viewXY.height===frame.h){
     paintStreamPlane(s,mode)
     depthBar.value=z
     $('#galleryPlane').textContent=cineAxes[mode]+' · '+axes[k]+' '+z+' / '+(s.shape[k]-1)
    }else paintView()
   }
   if(id.lastShown){
     const times=id.frameTimes??=[]
     times.push(now-id.lastShown)
     if(times.length>180)times.shift()
     if(id.shown%10===0){
       const sorted=times.slice().sort((a,b)=>a-b)
       const p95=id.p95=sorted[Math.ceil(sorted.length*.95)-1]
       ui.report.title='Frame interval p95 '+p95.toFixed(1)+' ms · '+id.shown+' frames · '+Math.round((navStream?volume._bytes:streamBytes)/1048576)+' MiB slice cache'
     }
   }
   id.lastShown=now
   id.shown++
   id.fps=now>since?(id.shown-1)*1000/(now-since):0
   ui.report.textContent=z+' / '+last+(id.fps?' · '+id.fps.toFixed(1)+' fps':'')
   deadline=Math.max(now-70,deadline||now)+1000/fps()
  }
  id.frame=requestAnimationFrame(next)
 }
 fill();id.frame=requestAnimationFrame(next)
}
function cineUI(host,nav,entry){
 const bar=document.createElement("section")
 bar.className='cineBar'
 bar.innerHTML=`<button data-c="back" title="Play backward">◀</button><button data-c="play" title="Play or pause · Middle click">▶</button><select data-c="axis" title="Plane"><option>XY</option><option>XZ</option><option>YZ</option></select><input data-c="speed" type="number" min="1" max="60" value="20" title="Frames per second"><small>fps</small><select data-c="loop" title="Playback"><option>Loop</option><option>Ping-pong</option><option>Once</option></select><button data-c="more" title="Range and movie export">Movie ▴</button><output data-c="report">Middle click to play</output>
 <div class="cineOptions" hidden><b>Playback & export</b><label title="Preload complete frames before play. Limited by slice cache.">Buffer<select data-c="buffer"><option value="8">Quick · 8</option><option value="32">Steady · 32</option><option value="64">Long · 64</option></select></label><label>Range<select data-c="range"><option>Full</option><option>Z slab</option><option>Custom</option></select></label>
 <div><input data-c="first" type="number" min="0" aria-label="First frame"> to <input data-c="last" type="number" min="0" aria-label="Last frame"></div>
 <label>Format<select data-c="format"><option value="mp4">MP4 · H.264</option><option value="mkv">MKV · lossless</option><option value="zip">PNG · ZIP</option></select></label>
 <label><input data-c="reverse" type="checkbox"> Reverse export</label>
 <small>Server grayscale frames · no overlays or crop</small>
 <button data-c="save">Export movie</button><button data-c="cancel" hidden>Cancel</button><output data-c="status"></output></div>`
 host.append(bar)
 const ui={bar}
 for(const el of bar.querySelectorAll('[data-c]'))ui[el.dataset.c]=el
 const opts=bar.querySelector('.cineOptions')
 const isNavMain=nav==='navigate'
 if(isNavMain)ui.buffer.value='32'
 ui.source=()=>({entry:isNavMain?currentTomo:nav?entry:tomos[browsing],mode:nav?ui.axis.selectedIndex:viewMode,nav})
 ui.axis.hidden=!nav
 ui.bounds=()=>{
  const {entry:t,mode}=ui.source()
  const shape=isNavMain?D:t.stack.shape
  const n=mode===3?360:shape[viewPlanes[mode][2]]
  let a=0,b=n-1
  if(ui.range.value==='Z slab'){
   const cuts=mode===0&&(isNavMain?(profile?.cuts||reviewOf(t).slab?.cuts):reviewOf(t).slab?.cuts)
   if(!cuts)throw Error('Set an XY Z slab first')
   a=cuts[0];b=cuts[1]-1
  }else if(ui.range.value==='Custom'){
   a=ui.first.valueAsNumber;b=ui.last.valueAsNumber
  }
  if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<a||b>=n)throw Error('Check range · 0 to '+(n-1))
  return [a,b]
 }
 ui.sync=()=>{
  const {entry:t,mode}=ui.source()
  bar.hidden=isNavMain?(!t||!volume):(!t?.stack||browsing<0||mode===4||mode===3&&!t.stack.remote)
  if(!nav)$('#rayMethod').parentElement.hidden=!t?.stack?.remote
  if(bar.hidden)return
  if(ui.t!==t||ui.mode!==mode){
   ui.t=t;ui.mode=mode;ui.range.value='Full'
   ui.report.textContent=mode===3?'360° rotation':''
  }
  ui.back.hidden=ui.play.hidden=mode===3
  ui.range.options[1].disabled=mode!==0
  ui.save.disabled=!local?.streaming||t.index==null||!!ui.busy
  ui.first.disabled=ui.last.disabled=ui.range.value!=='Custom'
  if(ui.range.value!=='Custom')try{[ui.first.value,ui.last.value]=ui.bounds()}catch(e){ui.report.textContent=e.message}
 }
 ui.more.onclick=()=>{opts.hidden=!opts.hidden;ui.sync()}
 ui.buffer.onchange=ui.axis.onchange=ui.range.onchange=ui.loop.onchange=()=>{cineStop();ui.sync()}
 ui.toggle=(d=1,restart=false)=>{
  try{
   if(cine?.ui===ui&&!restart&&d>0)cineStop()
   else cineStart(ui,d,restart)
  }catch(e){cineStop();ui.report.textContent=e.message}
 }
 ui.play.onclick=()=>ui.toggle()
 ui.back.onclick=()=>ui.toggle(-1)
 ui.save.onclick=()=>exportCinema(ui)
 ui.cancel.onclick=()=>{ui.cancelled=true}
 ui.bind=(canvas,a)=>{
  let gesture,last=-1000
  canvas.addEventListener('pointerdown',e=>{
   if(e.button!==1){if(cine?.ui===ui)cineStop();return}
   if(nav&&(measuring||modOn))return
   if(!nav&&viewMode>2)return
   e.preventDefault();e.stopImmediatePropagation()
   if(nav&&a!==ui.axis.selectedIndex){cineStop();ui.axis.selectedIndex=a;ui.sync()}
   gesture={y:e.clientY,id:e.pointerId};canvas.setPointerCapture(e.pointerId)
  },true)
  canvas.addEventListener('pointermove',e=>{
   if(!gesture||gesture.id!==e.pointerId)return
   const d=gesture.y-e.clientY
   if(Math.abs(d)<6)return
   const dir=Math.sign(d)
   ui.speed.value=clamp(Math.round(Math.abs(d)/3),1,60)
   if(dir!==gesture.dir){gesture.dir=dir;cineStop();ui.toggle(dir)}
  },true)
  canvas.addEventListener('pointerup',e=>{
   if(!gesture||gesture.id!==e.pointerId)return
   e.preventDefault();e.stopImmediatePropagation()
   if(!gesture.dir){const now=performance.now();ui.toggle(1,now-last<320);last=now}
   gesture=null
  },true)
  canvas.addEventListener('pointercancel',()=>gesture=null)
  canvas.addEventListener('auxclick',e=>{if(e.button===1)e.preventDefault()})
 }
 if(isNavMain){
  [[views[0],0],[views[1],1],[views[3],2]].forEach(([v,idx])=>{if(v?.c)ui.bind(v.c,idx)})
 }else if(nav)nav.querySelectorAll('canvas').forEach(ui.bind)
 else ui.bind(viewXY,0)
 return ui
}
$('#rayMethod').onchange=()=>queueView()
const viewCinema=cineUI($('#galleryBottom'),null,null)
$('#galleryBottom').append(viewCinema.bar)
const navCinema=cineUI($('#navMovie'),'navigate',null)
$('#navMovie').ontoggle=()=>navCinema.sync()
document.addEventListener('visibilitychange',()=>{if(document.hidden)cineStop()})
window.addEventListener('wheel',()=>{if(cine)cineStop()},true)
async function exportCinema(ui){
 const {entry:t,mode,nav}=ui.source()
 const api=new window.VolumeAPI(local.key,directoryKey)
 const call=async data=>await (await api.request('/stream/movie',data)).json()
 ui.cancelled=false;ui.busy=true;ui.save.disabled=true
 const task=deskTask('Movie · '+t.name)
 try{
  const isNavMain=nav==='navigate'
  const [first,last]=ui.bounds(),r=nav?null:reviewTone()
  if(r?.filter)throw Error('Disable the image filter before exporting')
  const contrast=nav&&!isNavMain?+nav.querySelector('input[type=range]').value:1
  const navLo=volume?volume.center-volume.width/2:0,navGain=volume?255/(volume.width||1):1
  const tone=isNavMain?[(black-navLo)*navGain,(white-navLo)*navGain,gamma,brightness,inverted]:nav?[128-128/contrast,128+127/contrast,1,0,false]:[r.black,r.white,r.gamma,r.bright,r.invert]
  if(mode===3&&(!serverRay?.value||!t.stack.remote))throw Error('Wait for a server 3D frame')
  const spec={index:t.index,stamp:t.stamp,axis:mode===3?'projection':cineAxes[mode],first,last,
   reverse:ui.reverse.checked,bounce:ui.loop.value==='Ping-pong',fps:clamp(+ui.speed.value||20,1,60),
   format:ui.format.value,original:!nav&&quality()==='Original',tone,level:isNavMain?[navLo,navGain]:nav?null:[t.stack.lo,t.stack.gain],ray:mode===3?serverRay.spec:null}
  let j=await call(spec)
  ui.cancel.hidden=false
  while(j.state==='Running'){
   ui.status.textContent=task.state='Rendering · '+j.done+' / '+j.total
   await new Promise(resolve=>setTimeout(resolve,350))
   j=await call({action:ui.cancelled?'cancel':'status',id:j.id})
  }
  if(j.state==='Failed')throw Error(j.error)
  ui.status.textContent=j.path||j.state;task.finish(ui.status.textContent)
 }catch(e){ui.status.textContent=e.message;task.finish(e.message,true)}
 finally{ui.busy=false;ui.cancel.hidden=true;ui.sync()}
}
