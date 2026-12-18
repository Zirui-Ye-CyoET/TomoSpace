function startRing(e,v){
 if(segPeek||!ball)return
 if(ball.a&&ball.a!==v.a)return segMsg('Use '+axes[ball.a[0]]+axes[ball.a[1]]+' for all three circles.')
 const p=measurePoint(e,v,false)
 if(!p)return
 const z=P[v.a[2]]
 const old=ball.rings.find(r=>r.z===z)
 const r=old?structuredClone(old):{x:p[0],y:p[1],r:0,z,a:v.a}
 let mode='new'
 if(old){
  const {x,y,s}=v.transform,g=v.g
  ringPath(g,old,x,y,s)
  const h=handleOf(old)
  if(Math.hypot(p[0]-h[0],p[1]-h[1])*s<9||!old.points&&Math.abs(Math.hypot(old.x-p[0],old.y-p[1])-old.r)*s<5)mode='scale'
  else if(g.isPointInPath(e.offsetX,e.offsetY,'evenodd'))mode='move'
  else return segMsg('Drag inside to move or drag the square to resize. Delete point to redraw.')
  ball.active=old;ball.browse=false
 }else if(ball.browse||ball.active)return segMsg('Click + Contour to draw on a new slice.')
 else if($('#guideShape').value==='Freehand')r.points=[p]
 e.preventDefault();v.c.setPointerCapture(e.pointerId)
 drag={id:e.pointerId,circle:r,old,mode,p}
}
function moveRing(e,v,end=false){
 const {circle:r,old,p:anchor,mode}=drag,p=measurePoint(e,v,true)
 if(!ball){drag=null;return}
 if(old){
  const dx=mode==='move'?p[0]-anchor[0]:0,dy=mode==='move'?p[1]-anchor[1]:0
  const ratio=mode==='scale'?Math.max(.75/old.r,Math.hypot(p[0]-old.x,p[1]-old.y)/Math.max(.01,Math.hypot(anchor[0]-old.x,anchor[1]-old.y))):1
  r.x=old.x+dx;r.y=old.y+dy;r.r=old.r*ratio
  if(old.points)r.points=old.points.map(([x,y])=>[r.x+(x-old.x)*ratio,r.y+(y-old.y)*ratio])
 }else if(r.points){
  if(Math.hypot(...p.map((n,i)=>n-r.points.at(-1)[i]))*v.transform.s>1)r.points.push(p)
  if(r.points.length>6&&Math.hypot(p[0]-anchor[0],p[1]-anchor[1])*v.transform.s<4&&r.points.some(q=>Math.hypot(q[0]-anchor[0],q[1]-anchor[1])*v.transform.s>9))end=true
  if(end){
   const xs=r.points.map(t=>t[0]),ys=r.points.map(t=>t[1])
   r.x=(Math.min(...xs)+Math.max(...xs))/2;r.y=(Math.min(...ys)+Math.max(...ys))/2
   r.r=Math.max(...r.points.map(([x,y])=>Math.hypot(x-r.x,y-r.y)))
  }
 }else r.r=Math.hypot(p[0]-r.x,p[1]-r.y)
 if(!end){
  const {g,c}=v
  g.clearRect(0,0,c.width,c.height);g.save();slice(v,c.width,c.height);modelOverlay(v);barOnScreen(v);drawRings(v);g.restore()
  return
 }
 drag=null
 if(!['pointerup','pointermove'].includes(e.type)||r.r<.75||r.points&&r.points.length<3){render();return}
 ball.a=v.a
 ball.rings=ball.rings.filter(t=>t.z!==r.z).concat(r).sort((a,b)=>a.z-b.z)
 if(old)ball.active=r
 invalidateBall()
 if(ball.rings.length>=3)runBall()
 else segMsg('Add another contour or click Update preview.')
}
function ballSections(b){
 const guides=b.rings,sections=[],extra=marginPercent()/100
 let j=0
 for(let z=guides[0].z;z<=guides.at(-1).z;z++){
  while(j+1<guides.length-1&&z>guides[j+1].z)j++
  const s=guides[j],t=guides[j+1]||s,u=(z-s.z)/(t.z-s.z||1)
  let rad=s.r+(t.r-s.r)*u
  if(guides.length===3&&!guides.some(g=>g.points)){
   const [p,q,r]=guides,f=(a,c,d)=>a.r*a.r*(z-c.z)*(z-d.z)/((a.z-c.z)*(a.z-d.z))
   const fit=Math.sqrt(f(p,q,r)+f(q,p,r)+f(r,p,q))
   if(fit>=.8*rad&&fit<=1.5*Math.max(p.r,q.r,r.r))rad=fit
  }
  sections.push({x:s.x+u*(t.x-s.x),y:s.y+u*(t.y-s.y),r:rad*(1+extra)+.5,z,s,t,u})
 }
 return sections
}
function contourField(r,x0,y0,w,h){
 const c=document.createElement('canvas');c.width=w;c.height=h
 const g=c.getContext('2d');ringPath(g,r,x=>x-x0,y=>y-y0,1);g.fill('evenodd')
 const data=g.getImageData(0,0,w,h).data,mask=new Uint8Array(w*h)
 for(let i=0;i<mask.length;i++)mask[i]=+(data[i*4+3]>=128)
 return signedField(mask,w,h,1,1)
}
function ballLimits(b){
 const [i,j,k]=b.a,[l,h]=b.box,stride=volume.stride,inside=[],outside=[]
 for(const r of b.rings){
  const path=r.points?document.createElement('canvas').getContext('2d'):null
  if(path)ringPath(path,r,x=>x,y=>y,1)
  const step=Math.max(1,Math.floor(r.r/45)),edge=1.55*r.r+2
  for(let y=Math.max(l[j],Math.floor(r.y-edge));y<Math.min(h[j],r.y+edge);y+=step)
   for(let x=Math.max(l[i],Math.floor(r.x-edge));x<Math.min(h[i],r.x+edge);x+=step){
    const d=Math.hypot(x+.5-r.x,y+.5-r.y)
    const target=(path?path.isPointInPath(x+.5,y+.5,'evenodd'):d<.72*r.r)?inside:d>1.15*r.r+1&&d<=edge?outside:null
    if(!target)continue
    const val=voxel(volume,x*stride[i]+y*stride[j]+r.z*stride[k])
    if(Number.isFinite(val))target.push(val)
   }
 }
 const median=a=>a.sort((x,y)=>x-y)[a.length>>1]
 const core=median(inside),bg=median(outside),mode=$('#ballMode').value
 if(mode==='band')return band.slice()
 let cut=$('#ballCut').valueAsNumber
 if(mode==='auto'||!Number.isFinite(cut)){
  if(!Number.isFinite(core)||!Number.isFinite(bg)||core===bg)throw Error('No reliable inside/outside contrast. Set a raw threshold or use Density band.')
  cut=(core+bg)/2;$('#ballCut').value=+cut.toPrecision(8)
 }
 return (mode==='auto'?core<bg:mode==='low')?[-Infinity,cut]:[cut,Infinity]
}
function invalidateBall(){
 clearTimeout(ball?.timer)
 $('#marginBox').hidden=$('#ballMargin').value!=='custom'
 if(!ball)return
 ball.ticket++;segBusy=false
 if(segPreview){segPreview=null;paintRevision++}
 $('#ballInfo').textContent='';segMsg('Update preview to use the new settings.');render()
}
for(const id of ['ballMode','ballCut','ballMargin','marginValue','ballSmooth','ballFill'])$('#'+id).oninput=invalidateBall
$('#ballRun').onclick=runBall
async function runBall(){
 const b=ball
 clearTimeout(b?.timer)
 if(!b||!b.rings.length||drag)return
 const ticket=++b.ticket
 const live=()=>ball===b&&ticket===b.ticket&&activeLayer===b.m&&String(viewBox())===String(b.box)
 segBusy=true;segPreview=null;paintRevision++;$('#ballInfo').textContent='';render()
 try{
  const [i,j,k]=b.a,[l,h]=b.box,mid=b.rings[Math.floor(b.rings.length/2)]
  const sections=ballSections(b),[low,high]=ballLimits(b)
  const limits=low===-Infinity?'≤ '+pretty(high):high===Infinity?'≥ '+pretty(low):pretty(low)+' … '+pretty(high)
  $('#ballInfo').textContent='Raw density '+limits
  const start=(axis,d)=>Math.max(l[d],Math.floor(Math.min(...sections.map(s=>s[axis]-s.r))))
  const end=(axis,d)=>Math.min(h[d],Math.ceil(Math.max(...sections.map(s=>s[axis]+s.r))))
  const x0=start('x',i),x1=end('x',i),y0=start('y',j),y1=end('y',j)
  const w=x1-x0,height=y1-y0,n=w*height,d=sections.length
  if(n*d>2147483647)throw Error('Use a smaller ROI for this volume.')
  const bits=new Uint8Array(Math.ceil(n*d/8)),stride=volume.stride,src=volume
  const smooth=$('#ballSmooth').checked
  const fields=new Map(),pad=marginPercent()/100
  let best=Infinity,seed=-1,time=performance.now()
  const pause=async text=>{
   segMsg(text);await new Promise(r=>setTimeout(r,0));time=performance.now()
  }
  for(let z=0;z<d;z++){
   const s=sections[z]
   if(s.s.points||s.t.points){
    for(const key of fields.keys())if(key!==s.s&&key!==s.t)fields.delete(key)
    for(const r of [s.s,s.t])if(!fields.has(r))fields.set(r,contourField(r,x0,y0,w,height))
   }
   const A=fields.get(s.s),B=fields.get(s.t)
   for(let y=Math.max(y0,Math.floor(s.y-s.r));y<Math.min(y1,s.y+s.r);y++){
    const span=Math.sqrt(s.r*s.r-(y+.5-s.y)**2)
    const right=Math.min(x1,Math.floor(s.x+span-.5)+1)
    let offset=y*stride[j]+s.z*stride[k]
    for(let x=Math.max(x0,Math.ceil(s.x-span-.5));x<right;x++){
     if(A&&B&&(s.s.points||s.t.points)){
      const u=(y-y0)*w+x-x0
      if((1-s.u)*A[u]+s.u*B[u]+s.r*pad/(1+pad)<=0)continue
     }
     const index=offset+x*stride[i]
     let value=voxel(src,index)
     if(!Number.isFinite(value))continue
     if(smooth&&x>l[i]&&x+1<h[i]&&y>l[j]&&y+1<h[j]&&z>0&&z+1<d){
      value=(2*value+voxel(src,index-stride[i])+voxel(src,index+stride[i])+voxel(src,index-stride[j])+voxel(src,index+stride[j])+voxel(src,index-stride[k])+voxel(src,index+stride[k]))/8
     }
     if(!(value>=low&&value<=high))continue
     const idx=z*n+(y-y0)*w+x-x0
     bits[idx>>3]|=1<<(idx&7)
     if(s.z===mid.z){
      const dist=(x+.5-mid.x)**2+(y+.5-mid.y)**2
      if(dist<best){best=dist;seed=idx}
     }
    }
    if((y&31)===0&&performance.now()-time>14){
     await pause('Density · '+Math.round(100*z/d)+'%')
     if(!live())return
    }
   }
  }
  if(seed<0||!mid.points&&best>Math.max(1,mid.r*.65)**2)throw Error('No matching density near the middle center. Adjust threshold or redraw.')
  // Flood six-connected runs. Remove a run from the candidate bitset when queued.
  const out=sections.map(s=>{
   const [lo,hi]=copy(b.box)
   lo[i]=x0;hi[i]=x1;lo[j]=y0;hi[j]=y1;lo[k]=s.z;hi[k]=s.z+1
   return {kind:'Density',lo,hi,a:b.a,center:s.z,depth:1,w,clip:b.box,bits:new Uint8Array(Math.ceil(n/8))}
  })
  let count=0,top=0,stack=new Int32Array(8192),exterior=false
  const has=t=>bits[t>>3]&(1<<(t&7))
  function push(t){
   let left=t,right=t,base=t-t%w
   while(left>base&&has(left-1))left--
   while(right+1<base+w&&has(right+1))right++
   const z=Math.floor(t/n),dst=out[z].bits
   for(let q=left;q<=right;q++){
    bits[q>>3]&=~(1<<(q&7))
    if(!exterior){const p=q-z*n;dst[p>>3]|=1<<(p&7)}
   }
   if(!exterior)count+=right-left+1
   if(top===stack.length){const next=new Int32Array(top*2);next.set(stack);stack=next}
   stack[top++]=left;stack[top++]=right
   return right
  }
  function scan(a,c){for(let t=a;t<=c;t++)if(has(t))t=push(t)}
  async function flood(){
   let runs=0
   while(top){
    const right=stack[--top],left=stack[--top],pos=left%n
    if(pos>=w)scan(left-w,right-w)
    if(pos<n-w)scan(left+w,right+w)
    if(left>=n)scan(left-n,right-n)
    if(left<n*(d-1))scan(left+n,right+n)
    if((++runs&2047)===0&&performance.now()-time>14){
     await pause(exterior?'Checking enclosed gaps…':'Connected · '+count.toLocaleString()+' vox')
     if(!live())return
    }
   }
  }
  push(seed);await flood()
  if(!live())return
  const fill=$('#ballFill').checked,rawCount=count
  if(fill){
   // Reuse candidate storage for the complement. All six faces lead outside.
   exterior=true;bits.fill(255)
   for(let z=0;z<d;z++){
    const dst=out[z].bits
    for(let p=0,t=z*n;p<n;p++,t++)if(dst[p>>3]&(1<<(p&7)))bits[t>>3]&=~(1<<(t&7))
    if(performance.now()-time>14){await pause('Checking enclosed gaps…');if(!live())return}
   }
   for(let z=0;z<d;z++){
    const base=z*n
    if(z===0||z===d-1)scan(base,base+n-1)
    else{
     scan(base,base+w-1);scan(base+n-w,base+n-1)
     for(let y=1;y<height-1;y++){
      const t=base+y*w
      if(has(t))push(t)
      if(has(t+w-1))push(t+w-1)
     }
    }
    await flood()
    if(!live())return
   }
   for(let z=0;z<d;z++){
    const dst=out[z].bits
    for(let p=0,t=z*n;p<n;p++,t++)if(has(t)){dst[p>>3]|=1<<(p&7);count++}
    if(performance.now()-time>14){await pause('Filling enclosed gaps…');if(!live())return}
   }
   $('#ballInfo').textContent+=' · filled '+(count-rawCount).toLocaleString()+' vox'
  }
  if(!live())return
  const planes=out.filter(s=>s.bits.some(Boolean))
  const note='Contours · '+axes[k]+' '+b.rings.map(r=>r.z).join('/')+' · density '+limits+' · margin '+marginPercent()+'%'+(smooth?' · smoothed':'')
  for(const p of planes)p.note=note+(fill?' · fill enclosed gaps':'')
  segPreview={m:b.m,out:planes};paintRevision++
  if(!b.active&&b.rings.length===3){P[k]=mid.z;P[i]=clamp(Math.floor(mid.x),l[i],h[i]-1);P[j]=clamp(Math.floor(mid.y),l[j],h[j]-1)}
  segMsg((planes.length<d?'Partial · check end slices. ':'Preview · ')+planes.length+'/'+d+' slices · '+count.toLocaleString()+' vox')
 }catch(err){if(live())segMsg(err.message)}
 finally{if(ball===b&&ticket===b.ticket){segBusy=false;render();$('#segMsg').scrollIntoView({block:'nearest'})}}
}


function clearGap(){
 dropBall()
 if(segPreview){paintRevision++;segPreview=null}
 segAnchor=null
}
function segTools(){
 if(ball&&String(viewBox())!==String(ball.box)){clearGap();segMsg('Region changed. Draw again.')}
 $('#segmentPanel').hidden=!volume||modOn||oblique.on
 if(!painting&&segActive){segActive=false;segPeek=false;clearGap();hideBrush()}
 if(!$('#segmentPanel').open)return
 const label=$('#segLabel')
 const key=JSON.stringify(layers.map(l=>[l.group,l.name]))
 if(label.dataset.key!==key){
  label.dataset.key=key;label.replaceChildren(...layers.map((l,i)=>new Option(l.group+' / '+l.name,i)))
 }
 label.selectedIndex=layers.indexOf(activeLayer)
 $('#segBegin').textContent=segActive?'Finish · Esc':'Edit label'
 $('#segBegin').classList.toggle('on',segActive)
 $('#segNew').disabled=layers.length>=32||draw||pending||segBusy||!!segPreview
 $('#segBegin').disabled=!activeLayer||draw||pending
 $('#segEdit').hidden=!segActive
 $('#segShape').value=$('#paintShape').value
 if(document.activeElement!==$('#segRadius'))$('#segRadius').value=$('#paintRadius').value
 $('#segRadius').disabled=$('#segShape').value!=='Brush'
 $('#segErase').classList.toggle('on',$('#eraseOn').classList.contains('on'))
 $('#segMrc').disabled=!activeLayer?.strokes.length||exporting||segBusy||!!segPreview
 $('#segSave').disabled=!layers.length||segBusy||!!segPreview
 $('#segLoad').disabled=segBusy||draw||pending||exporting||!!segPreview
 $('#segAccept').hidden=!segPreview
 $('#segCancel').hidden=!segAnchor
 $('#segAnchor').disabled=!!segPreview||segBusy
 $('#segAnchor').textContent=segAnchor?'Preview gap':'Set first slice'
 $('#segPrevious').disabled=$('#segNext').disabled=!!segAnchor||segBusy
 $('#segLabel').disabled=!!segPreview||segBusy
 const k=imageView.a[2]
 $('#segPlane').textContent=planeName(imageView)+' · '+axes[k]+' '+P[k]+' · 1 slice'+(segAnchor?' · from '+axes[segAnchor.a[2]]+' '+segAnchor.z:'')
 $('#segName').disabled=!activeLayer
 if(document.activeElement!==$('#segName'))$('#segName').value=activeLayer?.name||''
 $('#segUndo').disabled=false;ballTools()
}
function beginSeg(){
 if(!volume||oblique.on||modOn||draw||pending||!activeLayer)return
 clearGap();polygonDraft=null;segActive=true
 $('#paintDepth').value=1;$('#paintIntersect').checked=false
 $('#paintShape').value=$('#segShape').value||'Brush'
 $('#eraseOn').classList.remove('on')
 $('#paintGate').checked=false;$('#paintTint').checked=true
 $('#paintMode').value='Highlight';$('#dimOutside').value=100
 $('#mode').value='Mean';$('#depth').value=1
 segMsg('Draw on a single slice. Hold Space to hide the overlay.')
 paintMode(true)
}
$('#segmentPanel').ontoggle=()=>{
 if($('#segmentPanel').open){segTools();$('#segmentPanel').scrollIntoView({block:'nearest'})}
 else if(segActive&&!drag){paintMode(false);segMsg('')}
}
$('#segNew').onclick=()=>{
 if(layers.length>=32)return
 addLayer();beginSeg()
 $('#segName').focus();$('#segName').select()
}
$('#segLabel').onchange=e=>{
 activeLayer=layers[+e.target.value];selectionPath=activeLayer.group;paintRevision++;paintList();beginSeg()
}
$('#segName').onchange=e=>{
 if(!activeLayer)return
 activeLayer.name=e.target.value.trim()||activeLayer.name;paintList();render()
}
$('#segName').onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')e.target.blur()}
$('#segBegin').onclick=()=>segActive?paintMode(false):beginSeg()
$('#segErase').onclick=()=>{$('#eraseOn').classList.toggle('on');segTools()}
$('#segRadius').oninput=e=>{$('#paintRadius').value=e.target.value}
$('#segShape').onchange=e=>{$('#paintShape').value=e.target.value;polygonDraft=null;hideBrush();render()}
$('#segOpacity').oninput=()=>{if(segActive)render()}
$('#segOutline').onchange=()=>render()
$('#segUndo').onclick=()=>{if(segPreview)cancelGap();else jump7(logbook.pos-1)}
$('#segMrc').onclick=()=>exportPaint(true)
function hideBrush(){for(const el of document.querySelectorAll('.segCursor'))el.hidden=true}
function brushCursor(v,e){
 if(ball||!segActive||segPreview||$('#paintShape').value!=='Brush')return
 if(!v.ring){
  v.ring=document.createElement('div');v.ring.className='segCursor';v.c.after(v.ring)
  v.c.addEventListener('pointerleave',()=>v.ring.hidden=true)
 }
 const r=paintSize('paintRadius',512)*v.transform.s
 v.ring.hidden=false
 Object.assign(v.ring.style,{left:e.offsetX+'px',top:(v.c.offsetTop+e.offsetY)+'px',width:2*r+'px',height:2*r+'px',borderColor:e.altKey||$('#eraseOn').classList.contains('on')?'#ff6486':activeLayer.color})
}
window.addEventListener('keydown',e=>{
 if(!segActive||e.target.closest('input:not([type=range]),textarea,select,[contenteditable=true]'))return
 if(e.key==='Escape'&&(segAnchor||ball)&&!drag){e.stopImmediatePropagation();e.preventDefault();cancelGap();return}
 if(e.code==='Space'&&!drag){
  e.preventDefault();e.stopImmediatePropagation()
  if(!segPeek){segPeek=true;hideBrush();render()}
 }
},true)
function releasePeek(){if(segPeek){segPeek=false;render()}}
window.addEventListener('keyup',e=>{if(e.code==='Space')releasePeek()})
window.addEventListener('blur',releasePeek)

function segPlaneAt(a,z,box){
 const [l,u]=copy(box),k=a[2]
 l[k]=z;u[k]=z+1
 return selectionGrid(l,u,u.map((n,i)=>n-l[i]),activeLayer)
}
function planeStroke(mask,a,z,box,note){
 const [lo,hi]=copy(box),[i,j,k]=a,w=hi[i]-lo[i],bits=new Uint8Array(Math.ceil(mask.length/8))
 let n=0
 for(let q=0;q<mask.length;q++)if(mask[q]){bits[q>>3]|=1<<(q&7);n++}
 if(!n)return null
 lo[k]=z;hi[k]=z+1
 return {kind:'Plane',note,a,lo,hi,w,bits,clip:copy(box),depth:1,center:z}
}
function copyAdjacent(dir){
 if(!segActive||segAnchor||polygonDraft||drag)return
 const a=imageView.a,k=a[2],z=P[k]+dir,box=viewBox()
 if(z<box[0][k]||z>=box[1][k])return segMsg('Outside this region.')
 if(segPlaneAt(a,z,box).some(Boolean))return segMsg('Destination already marked. No change.')
 const s=planeStroke(segPlaneAt(a,P[k],box),a,z,box,'Copy '+axes[k]+' '+P[k]+' → '+z)
 if(!s)return segMsg('Current slice is empty.')
 const m=activeLayer
 m.strokes.push(s);P[k]=z;paintChange(()=>m.strokes.pop())
 segMsg('Copied to '+axes[k]+' '+z+'. Check the boundary.')
}
$('#segPrevious').onclick=()=>copyAdjacent(-1)
$('#segNext').onclick=()=>copyAdjacent(1)

// Squared Euclidean distance transform via the lower envelope of parabolas.
// Keep the two in-plane spacings separate. The one-pixel rim is background.
function signedField(mask,w,h,sx,sy){
 const W=w+2,H=h+2,N=W*H,L=Math.max(W,H)
 const v=new Int32Array(L),q=new Float64Array(L+1),line=new Float64Array(L)
 function pass(data,start,n,stride,d){
  let top=-1
  for(let i=0;i<n;i++){
   const f=line[i]=data[start+i*stride]
   if(!Number.isFinite(f))continue
   let x=-Infinity
   while(top>=0){
    const j=v[top]
    x=(i+j)/2+(f-line[j])/(2*d*(i-j))
    if(x>q[top])break
    top--
   }
   v[++top]=i;q[top]=top?x:-Infinity
  }
  if(top<0)return
  for(let i=0,j=0;i<n;i++){
   while(j<top&&q[j+1]<i)j++
   data[start+i*stride]=line[v[j]]+d*(i-v[j])**2
  }
 }
 const dist=new Float64Array(N),out=new Float32Array(w*h)
 for(const inside of [false,true]){
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   const on=x>0&&x<=w&&y>0&&y<=h&&!!mask[(y-1)*w+x-1]
   dist[y*W+x]=on===inside?0:Infinity
  }
  for(let y=0;y<H;y++)pass(dist,y*W,W,1,sx*sx)
  for(let x=0;x<W;x++)pass(dist,x,H,W,sy*sy)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)out[y*w+x]+=(inside?-1:1)*Math.sqrt(dist[(y+1)*W+x+1])
 }
 return out
}
function cancelGap(){if(ball){$('#paintMode').value=ball.priorMode;painting=false}clearGap();segMsg('Preview cleared. Labels unchanged.');render()}
$('#segCancel').onclick=cancelGap
$('#segAnchor').onclick=async()=>{
 if(!segActive||segBusy||segPreview||drag||polygonDraft)return
 const a=imageView.a,[i,j,k]=a,z=P[k],box=copy(viewBox()),m=activeLayer
 const end=segPlaneAt(a,z,box)
 if(!end.some(Boolean))return segMsg('Draw this slice first.')
 if(!segAnchor){
  segAnchor={a,z,box,m};segTools();segMsg('Draw the other endpoint in this view, then Preview gap.');return
 }
 const anchor=segAnchor
 if(anchor.a!==a||anchor.m!==m||String(box)!==String(anchor.box))return segMsg('Use the same label, view and region or cancel.')
 const n=Math.abs(z-anchor.z),dir=Math.sign(z-anchor.z)
 if(n<2)return segMsg('Leave at least one empty slice between endpoints.')
 if(n>65||end.length>4194304||n*end.length>80000000)return segMsg('Use closer endpoints or a smaller crop.')
 const start=segPlaneAt(a,anchor.z,box)
 if(!start.some(Boolean))return segMsg('First slice is empty.')
 const version=paintRevision
 segBusy=true;segTools()
 try{
  const sizes=lengths(box),s=metric(),scaled=[i,j].every(t=>s[t]>0&&Number.isFinite(s[t]))
  const field=mask=>signedField(mask,sizes[i],sizes[j],scaled?s[i]:1,scaled?s[j]:1)
  const A=field(start),B=field(end),out=[],tmp=new Uint8Array(end.length)
  const note='Interpolate '+axes[k]+' '+anchor.z+' → '+z+' · '+(n-1)+' slices'
  for(let t=1;t<n;t++){
   if(t%4===1){segMsg('Checking '+t+' / '+(n-1));await new Promise(r=>setTimeout(r,0))}
   if(anchor!==segAnchor||version!==paintRevision||!segActive||String(box)!==String(viewBox()))return
   const index=anchor.z+dir*t
   if(segPlaneAt(a,index,box).some(Boolean))return segMsg(axes[k]+' '+index+' already marked. Use shorter gaps.')
   for(let p=0;p<tmp.length;p++)tmp[p]=A[p]*(n-t)+B[p]*t>0?1:0
   const stroke=planeStroke(tmp,a,index,box,note)
   if(!stroke)return segMsg('Empty intermediate contour. Add closer anchors.')
   out.push(stroke)
  }
  segPreview={m,out};paintRevision++;P[k]=anchor.z+dir*Math.floor(n/2)
  segMsg('Preview · '+out.length+' slices. Scroll to check. Apply or cancel.');render()
 }finally{segBusy=false;segTools()}
}
$('#segAccept').onclick=()=>{
 if(!segPreview||segPreview.m!==activeLayer)return
 const fromCircles=!!ball
 const {m,out}=segPreview
 m.strokes.push(...out);clearGap();paintChange(()=>m.strokes.splice(-out.length))
 if(fromCircles){
  $('#paintShape').value='Brush';$('#eraseOn').classList.remove('on');segTools()
 }
 segMsg('Applied '+out.length+' slices. Check both orthogonal views.')
}

function segEncode(bits){
 let str=''
 for(let i=0;i<bits.length;i+=16384)str+=String.fromCharCode(...bits.subarray(i,i+16384))
 return btoa(str)
}
function segIdentity(){
 return {source:source(),shape:D.slice(),spacing:metric().slice(),start:toParent([0,0,0]),origin:[49,50,51].map(i=>volume.header.getFloat32(i*4,volume.le))}
}
$('#segSave').onclick=async()=>{
 if(!volume||!layers.length||segBusy||segPreview)return
 try{
  const project={format:'TomoSpace-labels-1',groups:selectionGroups,image:segIdentity(),layer:currentImage.name,
   labels:layers.map(m=>({...m,strokes:m.strokes.map(s=>({...s,bits:segEncode(s.bits)}))}))}
  const blob=new Blob([JSON.stringify(project)],{type:'application/json'})
  if(blob.size>128*1024*1024)throw Error('Over 128 MiB. Export individual masks or split labels across layers.')
  let name=modelStem()+'.labels.json'
  if(chosen||serverActive())name=await saveLocal(name,blob,'Selection')
  else downloadBlob(name,blob)
  segMsg('Saved · '+name)
 }catch(e){segMsg(e.message)}
}
function unpackLabels(doc){
 const expected=segIdentity()
 if(doc?.format!=='TomoSpace-labels-1'||!doc.image||Object.keys(expected).some(k=>JSON.stringify(doc.image[k])!==JSON.stringify(expected[k])))throw Error('Check source, shape, spacing and origin.')
 if(!Array.isArray(doc.labels)||!doc.labels.length||doc.labels.length>32)throw Error('Invalid label count.')
 return doc.labels.map((m,index)=>{
  if(typeof m.name!=='string'||typeof m.group!=='string'||!/^#[0-9a-f]{6}$/i.test(m.color)||!Array.isArray(m.strokes))throw Error('Invalid label.')
  const strokes=m.strokes.map(s=>{
   const {a,lo,hi,w,clip}=s
   if(!Array.isArray(a)||!views.some(v=>v.a&&JSON.stringify(v.a)===JSON.stringify(a))||!validBounds([lo,hi])||!validBounds(clip)||
    w!==hi[a[0]]-lo[a[0]]||lo.some((x,i)=>x<clip[0][i]||hi[i]>clip[1][i])||
    (s.sphere&&(!Array.isArray(s.sphere)||s.sphere.length!==2||!s.sphere.every(Number.isFinite)||!Number.isFinite(s.radius)||s.radius<=0||!Number.isFinite(s.depth)||s.depth<=0||!Number.isFinite(s.center))))throw Error('Invalid stroke geometry.')
   const bytes=Math.ceil(w*(hi[a[1]]-lo[a[1]])/8)
   if(typeof s.bits!=='string'||s.bits.length!==4*Math.ceil(bytes/3))throw Error('Invalid raster size.')
   const bits=Uint8Array.from(atob(s.bits),c=>c.charCodeAt(0))
   if(bits.length!==bytes)throw Error('Invalid raster data.')
   return {a,lo,hi,w,clip,bits,kind:'Imported',sphere:s.sphere,center:s.center,radius:s.radius,depth:s.depth,erase:!!s.erase,intersect:!!s.intersect}
  })
  return {name:m.name.slice(0,48),group:m.group.slice(0,48),serial:index+1,color:m.color,strokes}
 })
}
$('#segLoad').onclick=()=>$('#segFile').click()
$('#segFile').onchange=async e=>{
 const f=e.target.files[0],src=volume;e.target.value=''
 if(!f)return
 try{
  if(f.size>128*1024*1024)throw Error('Label project exceeds 128 MiB.')
  const doc=JSON.parse(await f.text())
  if(src!==volume||drag||draw||pending||exporting||switching||modOn||oblique.on)return
  const added=unpackLabels(doc)
  clearGap()
  const state=copyDisplay(imageStack[0].state)
  state.groups=['Common'];for(const g of doc.groups||[])if(validFolder(g))addPath(g,state.groups);for(const m of added)addPath(m.group,state.groups);state.path=added[0].group;state.marks=added;state.selection=added[0];state.controls.paintGate=false;state.controls.dimOutside='100'
  const row={name:'Labels '+(++nextImage),state}
  branch7(row,imageStack[0]);imageStack.push(row);drawStack();useImage(row)
  record7('Load '+added.length+' labels',row,'',f.name)
  $('#layerGroup').open=true;beginSeg()
  segMsg('Loaded into '+row.name+' · '+added.length+' labels.')
 }catch(err){segMsg(err.message)}
}


let selectionGroups=['Common'],selectionPath='Common',selectionPick=new Set(),selectionAnchor=null,selectionPending=null
function setGroups(state){
 selectionGroups=state?.groups?.slice()||['Common'];selectionPath=state?.path||'Common'
 selectionPick.clear();selectionAnchor=null;selectionPending=null
}
function groupEdit(path,create){
 const el=[...$('#layerRows').querySelectorAll('summary')].find(e=>e.path===path)
 if(!el)return
 const name=el.querySelector('span'),field=document.createElement('input')
 field.value=name.textContent;field.maxLength=48;field.setAttribute('aria-label','Selection folder name')
 name.replaceWith(field);field.focus();field.select()
 let cancel=false
 field.onkeydown=e=>{e.stopPropagation();if(['Escape','Enter'].includes(e.key)){cancel=e.key==='Escape';field.blur()}}
 field.onblur=()=>{
  const next=path.slice(0,path.lastIndexOf('/')+1)+field.value.trim()
  if(cancel&&create){selectionGroups=selectionGroups.filter(g=>g!==path);selectionPath='Common'}
  else if(!cancel&&validFolder(next)&&!field.value.includes('/')&&!selectionGroups.includes(next)){
   const rename=g=>g===path||g.startsWith(path+'/')?next+g.slice(path.length):g
   selectionGroups=selectionGroups.map(rename);selectionPath=rename(selectionPath)
   for(const m of layers)m.group=rename(m.group)
  }
  paintChange()
 }
}
function newSelectionGroup(parent=''){
 if(selectionPending)return
 let n=1,path
 do{path=(parent?parent+'/':'')+'Folder '+n++}while(selectionGroups.includes(path))
 selectionGroups.push(path);selectionPath=path;paintList();groupEdit(path,true)
}
$('#selectionFolder').onclick=()=>newSelectionGroup()
function settleSelectionMove(ok){
 const move=selectionPending
 if(!move)return
 selectionPending=null
 if(!ok){selectionPath=move.path;for(const [m,g] of move.old)m.group=g}
 paintChange()
}
$('#selectionOK').onclick=()=>settleSelectionMove(true)
$('#selectionBack').onclick=()=>settleSelectionMove(false)
$('#layerGroup').tabIndex=-1
$('#layerGroup').addEventListener('keydown',e=>{
 if(e.target.matches('input:not([readonly]):not([type=checkbox])'))return
 if(selectionPending&&['Escape','Enter'].includes(e.key)){
  e.preventDefault();e.stopPropagation();settleSelectionMove(e.key==='Enter');return
 }
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){
  e.preventDefault();e.stopPropagation()
  selectionPick=new Set(e.shiftKey?[]:layers);paintList();$('#layerGroup').focus({preventScroll:true})
 }
 if(e.key==='Delete'&&e.target.matches('summary')&&!selectionPending){e.preventDefault();e.stopPropagation();e.target.eraseGroup?.();return}
 if(e.key==='Escape'&&e.target.matches('summary')){
  e.preventDefault();e.stopPropagation();e.target.querySelector('[title="Delete folder"]')?.click()
 }
},true)
function resetPaint(){
 setGroups()

 clearGap();segActive=segPeek=false;hideBrush();segMsg('Single-slice labels · shared with Spatial Selection')
 layers=[];activeLayer=null;painting=false;polygonDraft=null;paintUndo=[];paintRevision++
 $('#paintMode').value='Highlight';$('#paintHist').checked=false;$('#eraseOn').classList.remove('on')
 $('#paintStatus').textContent=''
 paintList()
}
function paintList(){
 const panel=$('#layerRows')
 panel.replaceChildren()
 $('#layerGroup').hidden=false
 $('#selectionMove').hidden=!selectionPending
 for(const layer of layers)addPath(layer.group,selectionGroups)
 if(!selectionGroups.includes(selectionPath))selectionPath='Common'
 $('#layerNames').replaceChildren(...selectionGroups.map(g=>new Option(g,g)))
 const groups=new Map()
 for(const path of folderOrder(selectionGroups)){
  const details=document.createElement('details'),title=document.createElement('summary'),label=document.createElement('span')
  title.path=path;title.classList.toggle('focused',path===selectionPath)
  label.textContent=path.split('/').at(-1);label.title=path
  label.onclick=e=>{
   e.preventDefault();title.focus({preventScroll:true});selectionPath=path;details.open=true
   for(const h of panel.querySelectorAll('summary'))h.classList.toggle('focused',h===title)
  }
  label.ondblclick=e=>{e.preventDefault();if(path!=='Common'&&!selectionPending)groupEdit(path,false)}
  title.append(label)
  function action(text,tip,fn){
   const btn=document.createElement('button');btn.textContent=text;btn.title=tip
   btn.onclick=e=>{e.preventDefault();e.stopPropagation();if(!selectionPending)fn()};title.append(btn)
  }
  action('+','New subfolder',()=>newSelectionGroup(path))
  if(path!=='Common'){
   title.eraseGroup=(direct=true)=>{
   const contains=g=>g===path||g.startsWith(path+'/')
   const erase=()=>{
    selectionGroups=selectionGroups.filter(g=>!contains(g))
    layers=layers.filter(m=>!contains(m.group))
    selectionPick.clear();selectionPath='Common'
    if(!layers.includes(activeLayer)){activeLayer=layers[0]||null;painting=false;clearGap()}
    paintUndo=[];paintChange()
   }
   if(direct||!layers.some(m=>contains(m.group))){erase();return}
   title.replaceChildren(label);action('✓','Confirm delete',erase);action('↶','Cancel',paintList)
   };action('×','Delete folder',()=>title.eraseGroup(false))
  }
  title.ondragover=e=>{if(selectionPick.size)e.preventDefault()}
  title.ondrop=e=>{
   e.preventDefault()
   if(selectionPending)return
   const old=layers.filter(m=>selectionPick.has(m)&&m.group!==path).map(m=>[m,m.group])
   if(!old.length)return
   selectionPending={old,path:selectionPath};selectionPath=path
   for(const [m] of old)m.group=path
   paintList()
  }
  details.open=true;details.append(title)
  const parent=path.includes('/')?groups.get(path.slice(0,path.lastIndexOf('/'))):null
  if(parent)details.style.marginLeft='10px'
  ;(parent||panel).append(details);groups.set(path,details)
 }
 for(const layer of layers){
  const row=document.createElement('div')
  row.className='layerRow'+(layer===activeLayer?' chosen':'')
  const input=document.createElement('input'),name=document.createElement('input'),remove=document.createElement('button')
  input.type='color';input.value=layer.color;input.title='Selection color'
  input.onchange=()=>{const old=layer.color;layer.color=input.value;paintChange(()=>layer.color=old)}
  name.value=layer.name;name.maxLength=48;name.readOnly=true;name.title='Click to select · double-click to rename'
  row.draggable=true
  row.ondragstart=e=>{if(!selectionPick.has(layer))selectionPick=new Set([layer]);e.dataTransfer.setData('text/plain',layer.name)}
  const tick=document.createElement('input');tick.type='checkbox';tick.checked=selectionPick.has(layer)
  row.classList.toggle('checked',tick.checked)
  function pick(e){
   if(e.shiftKey&&selectionAnchor&&layers.includes(selectionAnchor)){
    const order=folderOrder(selectionGroups).flatMap(g=>layers.filter(m=>m.group===g))
    const [a,b]=[order.indexOf(selectionAnchor),order.indexOf(layer)].sort((x,y)=>x-y)
    for(const m of order.slice(a,b+1))selectionPick.add(m)
   }else if(selectionPick.has(layer))selectionPick.delete(layer);else selectionPick.add(layer)
   selectionAnchor=layer;paintList();$('#layerGroup').focus({preventScroll:true})
  }
  tick.onclick=pick
  name.onclick=e=>{if(e.ctrlKey||e.metaKey||e.shiftKey){pick(e);return}
   selectionPath=layer.group;selectionAnchor=layer;clearGap();activeLayer=layer;listSelectionActive=false;paintRevision++
   $('#paintTint').checked=true
   if($('#paintMode').value==='Off')$('#paintMode').value='Highlight'

   for(const r of panel.querySelectorAll(".layerRow"))r.classList.toggle('chosen',r===row)
   render()}
  name.ondblclick=()=>{name.readOnly=false;name.select()}
  name.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape')name.value=layer.name
   if(['Enter','Escape'].includes(e.key))name.blur()}
  name.onblur=()=>{name.readOnly=true;name.value=layer.name=name.value.trim()||layer.name;trackImage()}
  remove.textContent='×';remove.title='Delete selection'
  remove.onclick=()=>{
   const prev=activeLayer,i=layers.indexOf(layer)
   layers.splice(i,1);if(activeLayer===layer)activeLayer=layers[0]||null
   if(!layers.length)painting=false
   paintChange(()=>{layers.splice(i,0,layer);activeLayer=prev})
  }
  if(selectionPending){input.disabled=name.disabled=tick.disabled=remove.disabled=true}
  row.append(input,name,tick,remove);groups.get(layer.group).append(row)
 }
}
