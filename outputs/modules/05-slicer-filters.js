// Keep the exact display codes for cheap tone mapping during playback.
const navCodes=new WeakMap();
function flipStreamPlane(data,w,h,low,high){
 const out=new Float32Array(w*h)
 if(data instanceof Uint8ClampedArray||data instanceof Uint8Array){
  const lo=Number.isFinite(low)?low:0, hi=Number.isFinite(high)&&high>lo?high:lo+1
  const scale=(hi-lo)/255
  navCodes.set(out,{data,lo,scale})
  for(let y=0;y<h;y++){
   const srcOff=(h-1-y)*w,dstOff=y*w
   for(let x=0;x<w;x++)out[dstOff+x]=lo+data[srcOff+x]*scale
  }
  return out
 }
 for(let y=0;y<h;y++){
  const srcOff=(h-1-y)*w,dstOff=y*w
  for(let x=0;x<w;x++)out[dstOff+x]=data[srcOff+x]
 }
 return out
}
const planeCost=p=>p?p.byteLength+(navCodes.get(p)?.data.byteLength||0):0
function putNavStreamCache(vol,key,plane,quality){
 if(vol._cacheQ?.get(key)==='float'&&quality!=='float'&&vol._cache.has(key))return
 const old=vol._cache.get(key)
 vol._bytes=(vol._cache.size?vol._bytes||0:0)+planeCost(plane)-planeCost(old)
 vol._cache.delete(key)
 vol._cache.set(key,plane)
 if(!vol._cacheQ)vol._cacheQ=new Map()
 vol._cacheQ.set(key,quality)
 const budget=(+$('#qualityLimit').value||256)*1048576
 while(vol._cache.size>1&&(vol._bytes>budget||vol._cache.size>320)){
  const firstKey=cineEvictionKey(vol._cache,cine?.nav==='navigate'?cine.queued:null)
  vol._bytes-=planeCost(vol._cache.get(firstKey))
  vol._cache.delete(firstKey);vol._cacheQ.delete(firstKey)
 }
}
function prefetchNavStreamNeighbors(vol,i,j,k,axisName,pos,radius,proj,dir){
 if(cine||!+$('#qualityAhead').value)return
 if(!vol._prefetching)vol._prefetching=new Set()
 const step=dir<0?-1:1
 const offsets=[step,step*2,step*3,-step]
 for(const off of offsets){
  const np=pos+off
  if(np<0||np>=D[k])continue
  const nkey=axisName+'/'+np+'/'+radius+'/'+proj
  if(vol._cache.has(nkey)||vol._prefetching.has(nkey)||vol._prefetching.size>=2)continue
  vol._prefetching.add(nkey)
  streamRead(vol.entry,axisName,np,'display8',undefined,radius,proj).then(res=>{
   vol._prefetching.delete(nkey)
   if(volume!==vol||!res?.data)return
   const w=D[i],h=D[j]
   if(res.data.length!==w*h)return
   if(!vol._cache.has(nkey))putNavStreamCache(vol,nkey,flipStreamPlane(res.data,w,h,res.low,res.high),'display8')
  }).catch(()=>{vol._prefetching.delete(nkey)})
 }
}
function requestNavStreamPlane(vol,v,i,j,k,axisName,pos,radius,proj,key){
 if(vol._pendingKey[k]===key)return
 const prevCtrl=vol._inflight[k]
 if(prevCtrl)prevCtrl.abort()
 if(!vol._lastPos)vol._lastPos=[null,null,null]
 const prevPos=vol._lastPos[k]
 const dir=prevPos==null||pos===prevPos?1:(pos>prevPos?1:-1)
 vol._lastPos[k]=pos
 const ctrl=new AbortController()
 vol._inflight[k]=ctrl;vol._pendingKey[k]=key
 // Fast 8-bit full-res display8 transfer (75% less bandwidth vs float32)
 streamRead(vol.entry,axisName,pos,'display8',ctrl.signal,radius,proj).then(res=>{
  if(volume!==vol||ctrl.signal.aborted)return
  const w=D[i],h=D[j]
  if(!res?.data||res.data.length!==w*h)return
  const flipped=flipStreamPlane(res.data,w,h,res.low,res.high)
  putNavStreamCache(vol,key,flipped,'display8')
  vol._lastPlane[k]=flipped
  if(vol._retries)vol._retries[k]=0
  if(vol._pendingKey[k]===key){vol._pendingKey[k]=null;vol._inflight[k]=null}
  if(P[k]===pos){v.raw=flipped;v.planeKey=key;v.histogram=null;v.realKey=null;v.densitySlice=null;render()}
  // Predictive directional Z±3 prefetch for instant next-slice scrolling
  prefetchNavStreamNeighbors(vol,i,j,k,axisName,pos,radius,proj,dir)
  // Optional full-precision float32 settle after pause when filters are active
  if(!vol._hqTimers)vol._hqTimers=[0,0,0]
  clearTimeout(vol._hqTimers[k])
  vol._hqTimers[k]=setTimeout(()=>{
   if(volume!==vol||P[k]!==pos||vol._cacheQ?.get(key)==='float')return
   const needFloat=(typeof filterActive==='function'&&filterActive())||!!$('#filters')?.open
   if(!needFloat)return
   streamRead(vol.entry,axisName,pos,'float',undefined,radius,proj).then(fres=>{
    if(volume!==vol||!fres?.data||fres.data.length!==w*h)return
    const full=flipStreamPlane(fres.data,w,h)
    putNavStreamCache(vol,key,full,'float')
    vol._lastPlane[k]=full
    if(P[k]===pos){v.raw=full;v.planeKey=key;v.histogram=null;v.realKey=null;v.densitySlice=null;render()}
   }).catch(()=>{})
  },150)
 }).catch(err=>{
  if(err?.name==='AbortError')return
  if(vol._pendingKey[k]===key){vol._pendingKey[k]=null;vol._inflight[k]=null}
  if(!vol._retries)vol._retries=[0,0,0]
  if(volume===vol&&P[k]===pos&&vol._retries[k]<2){
   vol._retries[k]++
   const delay=vol._retries[k]===1?350:800
   setTimeout(()=>{if(volume===vol&&P[k]===pos&&!vol._cache.has(key))requestNavStreamPlane(vol,v,i,j,k,axisName,pos,radius,proj,key)},delay)
  }else if(volume===vol&&P[k]===pos&&$('#status')){
   $('#status').textContent='Stream retry failed · '+(err?.message||'Cannot fetch slice')
  }
 })
}
function imageFor(v,i,j,k){
 if(volume?.streaming){
  const axisName=k===2?'XY':k===1?'XZ':'YZ'
  const pos=clamp(Math.round(P[k]),0,D[k]-1)
  const radius=clamp(Math.floor(+$('#depth').value/2),0,50)
  const proj=$('#mode')?.value||'Mean'
  const key=axisName+'/'+pos+'/'+radius+'/'+proj
  const hit=volume._cache.get(key)
  if(hit){
   volume._cache.delete(key);volume._cache.set(key,hit)
   if(v.raw!==hit||v.planeKey!==key){v.raw=hit;v.planeKey=key;v.histogram=null;v.realKey=null}
  }else{
   requestNavStreamPlane(volume,v,i,j,k,axisName,pos,radius,proj,key)
   if(!v.raw||v.raw.length!==D[i]*D[j]){
    const fb=volume._lastPlane[k]
    if(fb&&fb.length===D[i]*D[j])v.raw=fb
    else{const blank=new Float32Array(D[i]*D[j]);blank.fill(volume.center||0);v.raw=blank}
    v.planeKey=null;v.histogram=null;v.realKey=null
   }
  }
  return mappedPlane(v,D[i],D[j])
 }
 const [l,u]=viewBox(),half=clamp(Math.floor(+$('#depth').value/2),0,50)
 const start=Math.max(l[k],P[k]-half),end=Math.min(u[k],P[k]+half+1)
 const mode=$('#mode').value,key=[start,end,mode,zRange?.start,zRange?.end].join()
 if(!v.raw||key!==v.planeKey){
  v.raw=projectPlane(i,j,k,start,end,mode)
  v.planeKey=key;v.histogram=null;v.realKey=null
 }
 return mappedPlane(v,D[i],D[j])
}
let activeFilter=null
const filterFields={
 low:[['Cutoff (cyc/px)',.18,.02,.49,.01]],
 high:[['Cutoff (cyc/px)',.06,.02,.49,.01]],
 band:[['Low (cyc/px)',.05,.02,.48,.01],['High (cyc/px)',.22,.03,.49,.01]],
 gaussian:[['Sigma (px)',.8,.2,6,.1]],
 wiener:[['Window (px)',5,3,15,2],['Strength (%)',70,0,100,5]]
}
const filterMode=$('#filterMode')
const frequencyMode=()=>['low','high','band'].includes(filterMode.value)
const calibrated=()=>metric().every(Science.validSpacing)
function filterSteps(v){
 const s=metric()
 if(v!==oblique)return v.a.slice(0,2).map(i=>s[i])
 return [v.right,v.up].map((basis,i)=>Math.hypot(...basis.map((x,k)=>x*s[k]))*(i?v.h/v.H:v.w/v.W))
}
function filterCaption(config){
 if(!config)return 'Original'
 const mode=Array.from(filterMode.options).find(o=>o.value===config.mode)?.text
 const args=[config.a,config.b].filter(Number.isFinite).map(n=>+n.toPrecision(5))
 const units=config.angstrom?'Å':config.mode==='gaussian'?'px':config.mode==='wiener'?'px / %':'cyc/px'
 return mode+' · '+args.join(' / ')+' '+units
}
const navCtl=id=>$('#'+id)
function filterEditor(ctl,steps,config){
 const mode=ctl('filterMode').value,unit=ctl('filterUnit')
 const frequency=['low','high','band'].includes(mode)
 unit.hidden=!frequency
 unit.disabled=!steps
 if(!steps)unit.value='px'
 const physical=steps&&frequency&&unit.value==='A'
 ctl('filterError').textContent=''
 ctl('filterParams').replaceChildren(...filterFields[mode].map(([caption,value,min,max,step],i)=>{
  const label=document.createElement('label'),input=document.createElement('input')
  if(physical){
   const pixel=Math.min(...steps)
   caption=(mode==='band'?(i?'Low-pass':'High-pass'):'Resolution')+' (Å)'
   value=Number((pixel/value).toPrecision(5));min=2*pixel;max=1e9;step='any'
  }
  label.textContent=caption
  Object.assign(input,{type:'number',min,max,step,value:config?.[i?'b':'a']??value})
  label.append(input);return label
 }))
}
function filterPending(ctl,active){
 ctl('filterState').textContent='Pending · Active: '+filterCaption(active)
}
function filterControls(){
 filterEditor(navCtl,calibrated()?metric():null)
}
filterMode.onchange=$('#filterUnit').onchange=()=>{filterControls();filterPending(navCtl,activeFilter)}
$('#filterParams').oninput=()=>filterPending(navCtl,activeFilter)
filterControls()
function fillEstimate(ctl,values,steps){
 ctl('filterParams').querySelectorAll('input').forEach((el,i)=>{
  const n=steps?Math.min(...steps)/values[i]:values[i]
  const step=Number(el.step),min=+el.min
  const aligned=step?min+Math.round((n-min)/step)*step:n
  el.value=+clamp(aligned,min,+el.max).toPrecision(7)
 })
 ctl('runFilter').click()
}
function setFilter(config){
 activeFilter=config?{...config,bounds:copy(viewBox())}:null
 $('#filterState').textContent=filterCaption(config)
 $('#filterError').textContent=''
 for(const v of [...views,oblique]){v.processed=null;v.realKey=null}
 render()
}
$('#clearFilter').onclick=()=>setFilter(null)
$('#runFilter').onclick=()=>{
 const inputs=Array.from(document.querySelectorAll('#filterParams input'))
 for(const input of inputs)if(!Number.isFinite(input.valueAsNumber)||!input.validity.valid){
  $('#filterError').textContent='Range '+input.min+'–'+input.max+' · Step '+input.step;input.focus();return
 }
 const [a,b]=inputs.map(i=>i.valueAsNumber),mode=filterMode.value
 const angstrom=frequencyMode()&&calibrated()&&$('#filterUnit').value==='A'
 if(mode==='band'&&(angstrom?a<=b:a>=b)){
  $('#filterError').textContent=angstrom?'High-pass Å > Low-pass Å':'Low must be below High';return
 }
 setFilter({mode,a,b,angstrom})
}
// Estimate relative noise from a robust intensity span and adjacent differences.
// This is a display heuristic, not a measurement of physical resolution.
$('#autoFilter').onclick=()=>{
 const v=oblique.on?oblique:imageView
 if(!v?.raw){$('#filterError').textContent='No slice';return}
 const {bins,count,min,max}=sliceStats(v)
 const quantile=q=>{
  let total=0
  for(let i=0;i<bins.length;i++)if((total+=bins[i])>=count*q)return min+i*(max-min)/255
  return max
 }
 const span=quantile(.95)-quantile(.05)||max-min
 if(!count||!(span>0)){$('#filterError').textContent='No intensity variation';return}
 const width=v===oblique?v.W:D[v.a[0]],height=v.raw.length/width
 const [i,j]=v.a,[lo,hi]=v!==oblique?viewBox():[[0,0],[width,height]]
 const x0=v!==oblique&&(crop||zRange)?lo[i]:0,x1=v!==oblique&&(crop||zRange)?hi[i]:width
 const y0=v!==oblique&&(crop||zRange)?height-hi[j]:0,y1=v!==oblique&&(crop||zRange)?height-lo[j]:height
 const stride=Math.max(1,Math.ceil(Math.sqrt(count/60000))),diff=[]
 for(let y=y0;y<y1;y+=stride)for(let x=x0;x<x1;x+=stride){
  const n=y*width+x,c=v.raw[n]
  if(x+1<x1&&Number.isFinite(c-v.raw[n+1]))diff.push(Math.abs(c-v.raw[n+1]))
  if(y+1<y1&&Number.isFinite(c-v.raw[n+width]))diff.push(Math.abs(c-v.raw[n+width]))
 }
 diff.sort((a,b)=>a-b)
 const noise=clamp((diff[diff.length>>1]||0)*3.5/span,0,1)
 const low=.34-.2*noise,high=.025+.035*noise
 const values={low:[low],high:[high],band:[high,low],gaussian:[.4+.9*noise],wiener:[3+2*Math.round(3*noise),25+5*Math.round(13*noise)]}[filterMode.value]
 fillEstimate(navCtl,values,frequencyMode()&&calibrated()&&$('#filterUnit').value==='A'?filterSteps(v):null)
}
// Normalized separable Gaussian or Hann-windowed sinc, with reflected boundaries.
function lowPlane(src,w,h,params,gaussian=false){
 const [px,py]=Array.isArray(params)?params:[params,params]
 const radiusFor=f=>gaussian?Math.ceil(3*f):Math.min(192,Math.max(24,Math.ceil(1.5/f)))
 const out=new Float32Array(src.length),line=new Float64Array(Math.max(w,h)+2*Math.max(radiusFor(px),radiusFor(py)))
 function pass(input,length,rows,stride,step,param){
  if(!gaussian&&param>=.5){if(input!==out)out.set(input);return}
  const radius=radiusFor(param)
  const kernel=new Float64Array(radius+1)
  let sum=0
  for(let i=0;i<=radius;i++){
   const x=Math.PI*i
   kernel[i]=gaussian?Math.exp(-.5*(i/param)**2):i?Math.sin(2*param*x)/x*(.5+.5*Math.cos(x/(radius+1))):2*param
   sum+=kernel[i]*(i?2:1)
  }
  for(let i=0;i<=radius;i++)kernel[i]/=sum
  for(let r=0;r<rows;r++){
   const base=r*step
   for(let x=0;x<length;x++)line[x+radius]=input[base+x*stride]
   for(let k=1;k<=radius;k++){
    line[radius-k]=line[radius+k-1]
    line[radius+length+k-1]=line[radius+length-k]
   }
   for(let x=0;x<length;x++){
    const center=x+radius
    let y=kernel[0]*line[center]
    for(let k=1;k<=radius;k++)y+=kernel[k]*(line[center-k]+line[center+k])
    out[base+x*stride]=y
   }
  }
 }
 pass(src,w,h,1,w,px);pass(out,h,w,w,1,py)
 return out
}
// Adaptive local Wiener estimate using sliding column moments.

function wienerPlane(src,w,h,window,strength){
 const r=window>>1,mean=new Float32Array(src.length),variance=new Float32Array(src.length)
 const sums=new Float64Array(w),squares=new Float64Array(w)
 function row(y,sign){
  for(let x=0;x<w;x++){
   const a=src[y*w+x]
   sums[x]+=sign*a;squares[x]+=sign*a*a
  }
 }
 let noise=0
 for(let y=0;y<Math.min(r,h);y++)row(y,1)
 for(let y=0;y<h;y++){
  if(y+r<h)row(y+r,1)
  if(y>r)row(y-r-1,-1)
  const rows=Math.min(y+r+1,h)-Math.max(0,y-r)
  let total=0,total2=0
  for(let x=0;x<Math.min(r,w);x++){total+=sums[x];total2+=squares[x]}
  for(let x=0;x<w;x++){
   if(x+r<w){total+=sums[x+r];total2+=squares[x+r]}
   if(x>r){total-=sums[x-r-1];total2-=squares[x-r-1]}
   const n=rows*(Math.min(w,x+r+1)-Math.max(0,x-r)),i=y*w+x,m=total/n
   mean[i]=m;variance[i]=Math.max(0,total2/n-m*m);noise+=variance[i]
  }
 }
 noise=noise/src.length*strength/100
 for(let i=0;i<src.length;i++)mean[i]=src[i]+(mean[i]-src[i])*(variance[i]?Math.min(1,noise/variance[i]):0)
 return mean
}
function filterPlane(src,w,h,{mode,a,b,angstrom},v){
 if(angstrom){
  const steps=filterSteps(v)
  a=steps.map(s=>s/a)
  if(mode==='band')b=steps.map(s=>s/b)
 }
 if(src.some(n=>!Number.isFinite(n)))src=src.map(n=>Number.isFinite(n)?n:0)
 if(mode==='wiener')return wienerPlane(src,w,h,a,b)
 const low=lowPlane(src,w,h,a,mode==='gaussian')
 if(mode==='low'||mode==='gaussian')return low
 const upper=mode==='band'?lowPlane(src,w,h,b):src
 for(let i=0;i<low.length;i++)low[i]=upper[i]-low[i]
 return low
}
function mappedPlane(v,width,height){
 const filterSig=activeFilter?JSON.stringify(activeFilter):''
 const mapping=[black,white,gamma,brightness,inverted,filterSig].join()
 if(v.realKey===mapping)return v.real
 const img=v.real??document.createElement('canvas')
 if(img.width!==width)img.width=width
 if(img.height!==height)img.height=height
 if(!activeFilter){v.processed=null;v._filterKey=null;v._filterJobId=0}
 else if(v._filterKey!==(v.planeKey+'|'+filterSig)||!v.processed){
  const fKey=v.planeKey+'|'+filterSig
  const canWorker=typeof SharedImageUI!=='undefined'&&typeof SharedImageUI.runFilterAsync==='function'&&!(v!==oblique&&activeFilter.bounds)&&width*height>=65536
  if(canWorker){
   if(v._filterPendingKey!==fKey){
    v._filterPendingKey=fKey
    let a=activeFilter.a, b=activeFilter.b
    if(activeFilter.angstrom){
     const steps=filterSteps(v)
     a=steps.map(s=>s/a)
     if(activeFilter.mode==='band')b=steps.map(s=>s/b)
    }
    const rawRef=v.raw
    const jobId=SharedImageUI.runFilterAsync(rawRef,width,height,{mode:activeFilter.mode,a,b},out=>{
     if(v._filterJobId!==jobId||v.raw!==rawRef)return
     v.processed=out;v._filterKey=fKey;v._filterPendingKey=null;v.realKey=null
     const vIdx=views.indexOf(v)
     if(typeof queueRender==='function')queueRender(vIdx>=0?(1<<vIdx)|4:15)
     else render()
    })
    v._filterJobId=jobId
   }
  }else{
   if(v!==oblique&&activeFilter.bounds){
    const [i,j,k]=v.a,[a,b]=activeFilter.bounds
    const w=b[i]-a[i],h=b[j]-a[j],start=(height-b[j])*width+a[i]
    v.processed=v.raw.slice()
    if(P[k]>=a[k]&&P[k]<b[k]){
     const region=new Float32Array(w*h)
     for(let r=0;r<h;r++)region.set(v.raw.subarray(start+r*width,start+r*width+w),r*w)
     const result=filterPlane(region,w,h,activeFilter,v)
     for(let r=0;r<h;r++)v.processed.set(result.subarray(r*w,r*w+w),start+r*width)
    }
   }else v.processed=filterPlane(v.raw,width,height,activeFilter,v)
   v._filterKey=fKey
  }
 }
 const useProcessed=activeFilter&&v.processed&&v._filterKey===(v.planeKey+'|'+filterSig)
 const pixels=useProcessed?v.processed:v.raw
 const residual=useProcessed&&(activeFilter?.mode==='high'||activeFilter?.mode==='band')
 const gain=v.contrast?.gain??1,bias=residual?(black+white)/2:(v.contrast?.bias??0)
 const hasScopedResidual=residual&&activeFilter.bounds&&v!==oblique
 const codes=navCodes.get(pixels)
 if(codes&&!activeFilter&&cine?.nav==='navigate'){
  // Dedicated 2D canvas avoids synchronous GPU readback on software WebGL.
  const frame=v.cineSurface??=document.createElement('canvas')
  if(frame.width!==width||frame.height!==height){frame.width=width;frame.height=height;v.cineBuffer=null}
  const ctx=frame.getContext('2d'), im=v.cineBuffer??=ctx.createImageData(width,height)
  const lut=new Uint32Array(256), target=new Uint32Array(im.data.buffer)
  for(let n=0;n<256;n++)lut[n]=0xff000000|Math.round(grayFor(Math.fround(codes.lo+n*codes.scale)*gain+bias))*0x10101
  for(let y=0;y<height;y++){
    let dst=(height-1-y)*width,src=y*width
    for(let x=0;x<width;x++)target[dst++]=lut[codes.data[src++]]
  }
  ctx.putImageData(im,0,0)
  v.realKey=null
  return frame
 }
 if(!hasScopedResidual&&typeof SharedImageUI!=='undefined'&&SharedImageUI.gpuMapPlane(img,pixels,width,height,{black,white,gamma,bright:brightness,invert:inverted,gain,bias})){
  v.real=img
  if(!activeFilter||useProcessed)v.realKey=mapping
  v.textureRevision=(v.textureRevision||0)+1
  return img
 }
 const ctx=img.getContext('2d'),im=ctx.createImageData(img.width,img.height),data=im.data
 for(let n=0,p=0;n<v.raw.length;n++){
  const value=pixels[n]
  let offset=bias
  if(hasScopedResidual){
   const [a,b]=activeFilter.bounds,[i,j,k]=v.a,x=n%width,y=height-1-Math.floor(n/width)
   if(x<a[i]||x>=b[i]||y<a[j]||y>=b[j]||P[k]<a[k]||P[k]>=b[k])offset=0
  }
  const gray=Number.isFinite(value)?grayFor(value*gain+offset):0
  data[p++]=gray;data[p++]=gray;data[p++]=gray;data[p++]=255
 }
 ctx.putImageData(im,0,0);v.real=img
 if(!activeFilter||useProcessed)v.realKey=mapping
 v.textureRevision=(v.textureRevision||0)+1
 return img
}

// Slicer coordinates refer to voxel centers, with Y up. Rows of Rx Ry Rz
// are the output unit vectors expressed in the original XYZ grid.
const oblique={axis:0,pan:[0,0],cursor:[0,0],pin:false,rotate:false,high:true,a:[0,1,2],on:false,angles:[0,0,0],offset:0,c:$('#sliceCanvas')}
const sliceAxes=['X','Y','Z','Position']
function sliceBasis(a){return Runtime.sliceBasis(a)}
function sliceFrame(v=oblique){
 const [lo,hi]=viewBox()
 const [right,up,normal]=sliceBasis(v.angles)
 let min=0,max=0
 for(let i=0;i<3;i++){
  const a=(lo[i]-v.pivot[i])*normal[i],b=(hi[i]-1-v.pivot[i])*normal[i]
  min+=Math.min(a,b);max+=Math.max(a,b)
 }
 v.offset=clamp(v.offset,min,max)
 const center=v.pivot.map((p,i)=>p+normal[i]*v.offset-right[i]*v.cursor[0]-up[i]*v.cursor[1])
 Object.assign(v,{right,up,normal,center,lo,hi,w:hi[0]-lo[0],h:hi[1]-lo[1],min,max})
}
function syncSlice(){
 const v=oblique
 sliceFrame()
 sliceAxes.forEach((name,i)=>{
  const range=$('#sl'+name),field=$('#sl'+name+'Value'),n=i===3?v.offset:v.angles[i]
  range.min=field.min=i===3?v.min:-180
  range.max=field.max=i===3?v.max:180
  range.disabled=range.min===range.max
  range.value=n
  if(document.activeElement!==field)field.value=+n.toFixed(5)
  field.title=String(n)
 })
}
// A small continuous 3D phantom is used only for the built-in demonstration.
function demoGrid(){
 const blocks=[new Uint8Array(256*256*128)],data=blocks[0]
 let r=381
 for(let i=0;i<data.length;i++){
  r=(Math.imul(1664525,r)+1013904223)>>>0
  data[i]=116+(r>>>26)
 }
 for(const [a,b,c,size] of cells){
  const x=a/4,y=b/4,z=c/4,r=size/4
  for(let k=Math.max(0,Math.floor(z-r));k<=Math.min(127,z+r);k++)
   for(let j=Math.max(0,Math.floor(y-r));j<=Math.min(255,y+r);j++)
    for(let i=Math.max(0,Math.floor(x-r));i<=Math.min(255,x+r);i++){
     const d=Math.sqrt((i-x)**2+(j-y)**2+(k-z)**2)
     if(d<=r)data[k*65536+j*256+i]*=r-d<1.2 ? .35 : .92
    }
 }
 return {blocks,stride:[1,256,65536],shape:[256,256,128]}
}
// Sample the original XYZ lattice. HQ fits a local quadratic from the
// central voxel and its six axial neighbours (no extra smoothing pass).
function sliceSampler(v,hq){
 const data=volume||(v.demo??=demoGrid())
 const {blocks,stride:[sx,sy,sz],lut}=data
 const scale=volume?1:.25
 const [lx,ly,lz]=v.lo.map(x=>Math.floor(x*scale))
 const [hx,hy,hz]=v.hi.map(x=>Math.floor((x-1)*scale))
 const read=data.streaming?n=>voxel(data,n):(lut?n=>lut[blocks[n>>>23][n&(chunk-1)]]:n=>blocks[n>>>23][n&(chunk-1)])
 function curve(a,b,c,d){return .5*d*((c-a)+d*(a+c-2*b))}
 const [x0,y0,z0]=v.lo.map(n=>n-.5),[x1,y1,z1]=v.hi.map(n=>n-.5)
 return (x,y,z)=>{
  if(x<x0||x>=x1||y<y0||y>=y1||z<z0||z>=z1)return NaN
  x*=scale;y*=scale;z*=scale
  const i=Math.min(hx,Math.floor(x+.5)),j=Math.min(hy,Math.floor(y+.5)),k=Math.min(hz,Math.floor(z+.5))
  const p=i*sx+j*sy+k*sz,b=read(p)
  if(!hq)return b
  let result=b
  if(i!==x)result+=curve(i===lx?b:read(p-sx),b,i===hx?b:read(p+sx),x-i)
  if(j!==y)result+=curve(j===ly?b:read(p-sy),b,j===hy?b:read(p+sy),y-j)
  if(k!==z)result+=curve(k===lz?b:read(p-sz),b,k===hz?b:read(p+sz),z-k)
  return result
 }
}
// Match the appearance of a thick mean projection to one central slice.
// Estimate contrast on the central 80%, leaving raw intensities intact.
function stackContrast(raw,W,H,reference){
 const marginX=Math.floor(W/10),marginY=Math.floor(H/10)
 const step=Math.max(1,Math.ceil(Math.sqrt(W*H/10000)))
 let n=0,a=0,b=0,aa=0,bb=0
 for(let y=marginY;y<H-marginY;y+=step)for(let x=marginX;x<W-marginX;x+=step){
  const m=raw[x+y*W],s=reference(x,y)
  if(!Number.isFinite(m)||!Number.isFinite(s))continue
  n++
  const da=m-a,db=s-b
  a+=da/n;b+=db/n;aa+=da*(m-a);bb+=db*(s-b)
 }
 if(n<2||aa<=0||bb<=0)return null
 const gain=Math.sqrt(bb/aa)
 return {gain,bias:b-a*gain}
}
// Single-step mean projection. Traverse each row once, sharing every
// overlapping plane. With large stacks, resample only the outgoing edge.
function* slideMean(v,previous,stack,raw,sample,W,H,rows,shift,half,fill,x0,y0,dx,dy){
 const {center:C,right:A,up:B,normal:N}=v
 const edge=shift*half,count=2*half+1
 const incoming=stack.planes?.[edge+half],outgoing=previous.planes?.[half-edge]
 const {sum,valid}=stack,oldSum=previous.sum,oldValid=previous.valid
 const ox=(edge+shift)*N[0],oy=(edge+shift)*N[1],oz=(edge+shift)*N[2]
 const ex=edge*N[0],ey=edge*N[1],ez=edge*N[2]
 for(let j=0,p=0;j<H;j++){
  if(j&&j%rows===0)yield j/H
  const y=y0-j*dy
  const a=C[0]+y*B[0],b=C[1]+y*B[1],c=C[2]+y*B[2]
  for(let i=0;i<W;i++,p++){
   const x=x0+i*dx,X=a+x*A[0],Y=b+x*A[1],Z=c+x*A[2]
   const old=outgoing?outgoing[p]:sample(X-ox,Y-oy,Z-oz)
   let value=sample(X+ex,Y+ey,Z+ez)
   if(incoming){value=Math.fround(value);incoming[p]=value}
   let n=oldValid[p],total=oldSum[p]
   if(Number.isFinite(old)){total-=old;n--}
   if(Number.isFinite(value)){total+=value;n++}
   sum[p]=total;valid[p]=n
   raw[p]=n?(total+(count-n)*fill)/count:NaN
  }
 }
}
function* sampleSlice(v,preview,native=false){
 const {center:C,right:A,up:B,normal:N,w,h}=v
 const requested=clamp(Math.round(+$('#slImg').value)||1,1,1000),mode=$('#slMode').value
 // Unrotated slices use the same native XY grid and display mapping as Navigate.
 const axial=v.angles.every(a=>a===0)&&C[0]===v.lo[0]+Math.floor(w/2)&&C[1]===v.lo[1]+Math.floor(h/2)
 const xy=views[0]
 if(axial&&!crop&&!zRange&&C[2]===P[2]&&requested===+$('#depth').value&&mode===$('#mode').value){
  imageFor(xy,0,1,2)
  if(v.raw!==xy.raw||v.planeKey!=='navigate'){
   Object.assign(v,{raw:xy.raw,planeKey:'navigate',realKey:null,histogram:null,W:w,H:h,
    contrast:null,interactive:false,count:requested,stack:null})
  }
  return
 }
 const fit=Math.min(1,v.zoom??Math.min(v.c.clientWidth/w,v.c.clientHeight/h))
 const interactive=preview&&w*h*requested>160000
 const count=interactive?Math.min(requested,requested%2?3:4):requested
 const half=(count-1)/2,hq=v.high&&!interactive
 const ratio=native||axial&&requested===1?1:interactive?Math.min(fit,Math.sqrt(620000/(w*h*count))):fit
 const W=Math.max(1,Math.round(w*ratio)),H=Math.max(1,Math.round(h*ratio))
 const key=[...C,...v.angles,W,H,mode,count,hq,interactive].join()
 if(v.planeKey===key)return
 // Parallel stacks overlap when the wheel advances one or more whole slices.
 // Reuse only a completed stack. Never mutate the old one in a cancellable job.
 const reusable=!preview&&!native&&mode==='Mean'&&count>1&&W*H<=2097152
 const signature=reusable?[...v.pivot,...v.cursor,...v.angles,W,H,count,hq].join():null
 const previous=reusable&&v.stack?.signature===signature?v.stack:null
 const shift=previous?v.offset-previous.offset:NaN
 const roll=Number.isInteger(shift)&&Math.abs(shift)<count&&(previous.planes||Math.abs(shift)*2<=count)
 const work=roll?Math.max(1,2*Math.abs(shift)):count
 const rows=Math.max(1,Math.floor((hq?50000:160000)/(W*work)))
 if(!preview&&rows<H)yield 0
 const x0=.5*w/W-.5-Math.floor(w/2),y0=h-.5-.5*h/H-Math.floor(h/2)
 const dx=w/W,dy=h/H
 if(volume?.streaming&&volume.entry&&local?.key){
  const localGrid=Motion3D.native(volume.entry)
  const fastMode=!localGrid&&(interactive||preview)
  const cap=Math.min(fastMode?768:1800,Math.floor(Math.sqrt((fastMode?1800000:16000000)/count)))
  const scaleCap=Math.min(1,cap/Math.max(1,W,H))
  const reqW=Math.min(1800,Math.max(1,Math.round(W*scaleCap))),reqH=Math.min(1800,Math.max(1,Math.round(H*scaleCap))),reqC=Math.min(99,Math.max(1,count))
  const rdx=w/reqW,rdy=h/reqH
  const rx0=.5*w/reqW-.5-Math.floor(w/2),ry0=h-.5-.5*h/reqH-Math.floor(h/2)
  const origin=C.map((c,idx)=>c+rx0*A[idx]+ry0*B[idx])
  const basis=[0,1,2].map(idx=>[A[idx]*rdx,-B[idx]*rdy,N[idx],origin[idx]])
  const qMode=fastMode||localGrid&&!localGrid.roi&&!(typeof filterActive==='function'&&filterActive())?'display8':'float'
  const obKey=JSON.stringify([volume.entry.index,volume.entry.stamp,mode,qMode,reqW,reqH,reqC,basis.map(r=>r.map(n=>+n.toFixed(4)))])
  const launchNavOblique=(req)=>{
   v._obInFlight=true
   v._obKey=req.obKey
   const started=performance.now(),ctrl=v._obCtrl=new AbortController()
   v._obPromise=new window.VolumeAPI(local.key).slice({index:req.entry.index,stamp:req.entry.stamp,axis:'oblique',localDisplay:true,proj:req.mode,rawOnly:true,quality:req.qMode,pos:null,radius:0,basis:req.basis,w:req.reqW,h:req.reqH,count:req.reqC},ctrl.signal)
    .then(async res=>{
     const hdr=JSON.parse(res.headers.get('X-Plane')||'{}')
     const ab=await res.arrayBuffer()
     if(v._obCtrl!==ctrl||ctrl.signal.aborted)return
     v.engine=(hdr.renderer||'Server')+' · '+req.reqW+'×'+req.reqH+' · '+Math.round(performance.now()-started)+' ms'+(req.fastMode?' · preview':'')
     v._obInFlight=false
     if(!oblique.on||volume?.entry!==req.entry)return
     let out
     if(req.qMode==='display8'||hdr.bits===8){
      const u8=new Uint8Array(ab)
      const low=hdr.low??0,high=hdr.high??1,sc=(high-low)/254
      out=new Float32Array(u8.length)
      for(let i=0;i<u8.length;i++)out[i]=u8[i]===255?NaN:low+u8[i]*sc
     }else{
      out=new Float32Array(ab)
     }
     if(out.length===req.reqW*req.reqH){
      Object.assign(v,{raw:out,planeKey:req.key,realKey:null,histogram:null,W:req.reqW,H:req.reqH,contrast:null,interactive:req.fastMode,count:req.reqC})
      if(!v._obPending)paintSlicer(req.fastMode)
      else paintSlicer(true)
     }
     if(v._obPending){
      const next=v._obPending;v._obPending=null
      if(next.obKey!==v._obKey)launchNavOblique(next)
     }
    }).catch(err=>{
     if(v._obCtrl!==ctrl)return
     v._obKey=null;v.planeKey=null;v._obInFlight=false
     if(err?.name!=='AbortError')console.warn('Oblique stream:',err)
     if(v._obPending){
      const next=v._obPending;v._obPending=null
      launchNavOblique(next)
     }
    })
  }
  if(v._obKey===obKey)v._obPending=null
  if(v._obKey!==obKey){
   const req={obKey,mode,entry:volume.entry,qMode,basis,reqW,reqH,reqC,key,fastMode}
   if(v._obInFlight)v._obPending=req
   else launchNavOblique(req)
  }
  if(!v.raw){
   const blank=new Float32Array(reqW*reqH);blank.fill(volume.center??0)
   Object.assign(v,{raw:blank,planeKey:null,realKey:null,histogram:null,W:reqW,H:reqH,contrast:null,interactive:fastMode,count:reqC})
  }
  return
 }
 const raw=new Float32Array(W*H),sample=sliceSampler(v,hq)
 const mean=mode==='Mean',max=mode==='Max',fill=volume?.center??128
 const stack=reusable?{signature,offset:v.offset,sum:new Float64Array(W*H),valid:new Uint16Array(W*H)}:null
 // Retain at most 48 MiB of contributions. Overlapping planes are immutable.
 const planes=stack&&W*H*count<=12582912?Array.from({length:count},(_,i)=>
  (roll&&previous.planes?.[i+shift])||new Float32Array(W*H)):null
 if(stack)stack.planes=planes
 const enter=shift>0?half-shift+1:-half,leave=shift>0?-half-shift:half+1
 const first=roll?enter:-half,end=roll?enter+Math.abs(shift):half+1
 if(roll&&Math.abs(shift)===1){
  yield* slideMean(v,previous,stack,raw,sample,W,H,rows,shift,half,fill,x0,y0,dx,dy)
 }else for(let j=0,p=0;j<H;j++){
  if(!preview&&j&&j%rows===0)yield j/H
  const y=y0-j*dy
  const a=C[0]+y*B[0],b=C[1]+y*B[1],c=C[2]+y*B[2]
  for(let i=0;i<W;i++){
   const x=x0+i*dx
   const X=a+x*A[0],Y=b+x*A[1],Z=c+x*A[2]
   if(!half){raw[p++]=sample(X,Y,Z);continue}
   let n=0,sum=mean?0:max?-Infinity:Infinity
   if(roll){
    sum=previous.sum[p];n=previous.valid[p]
    for(let k=leave;k<leave+Math.abs(shift);k++){
     const old=planes?previous.planes[k+half+shift][p]:sample(X+k*N[0],Y+k*N[1],Z+k*N[2])
     if(Number.isFinite(old)){sum-=old;n--}
    }
   }
   for(let k=first;k<end;k++){
    const d=interactive&&half?k*(requested-1)/(2*half):k
    let value=sample(X+d*N[0],Y+d*N[1],Z+d*N[2])
    if(planes){value=Math.fround(value);planes[k+half][p]=value}
    if(!Number.isFinite(value))continue
    n++;sum=mean?sum+value:max?Math.max(sum,value):Math.min(sum,value)
   }
   if(stack){stack.sum[p]=sum;stack.valid[p]=n}
   raw[p++]=n?(mean?(sum+(count-n)*fill)/count:sum):NaN
  }
 }
 let contrast=null
 if(mean&&requested>4){
  const central=sliceSampler(v,false)
  contrast=stackContrast(raw,W,H,(i,j)=>{
   const x=x0+i*dx,y=y0-j*dy
   return central(C[0]+x*A[0]+y*B[0],C[1]+x*A[1]+y*B[1],C[2]+x*A[2]+y*B[2])
  })
 }
 if(!preview&&!native)v.stack=stack
 Object.assign(v,{raw,planeKey:key,realKey:null,histogram:null,W,H,contrast,interactive,count})
}


// Orthographic overview in source coordinates. Intersect all twelve box edges
// with the current plane so the outline follows both tilt and position.
function sliceOverview(v){
 const canvas=$('#sliceOverview'),g=canvas.getContext('2d')
 const {center,lo,hi,normal,right,up}=v
 const mid=lo.map((a,i)=>(a+hi[i]-1)/2)
 const scale=200/Math.hypot(...hi.map((a,i)=>a-lo[i]))
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
 const diff=(a,b)=>a.map((x,i)=>x-b[i])
 function project(p){
  const [x,y,z]=diff(p,mid)
  return [148+scale*(.82*x-.572*y),121+scale*(.32*x+.46*y-.828*z)]
 }
 const corners=Array.from({length:8},(_,mask)=>lo.map((a,i)=>mask&(1<<i)?hi[i]-.5:a-.5))
 const polygon=[]
 g.clearRect(0,0,296,244)
 g.lineWidth=2;g.strokeStyle='#8093a8';g.beginPath()
 for(let n=0;n<8;n++)for(let bit of [1,2,4]){
  if(n&bit)continue
  const a=corners[n],b=corners[n|bit]
  g.moveTo(...project(a));g.lineTo(...project(b))
  const d=dot(diff(a,center),normal),e=dot(diff(b,center),normal)
  if(d!==e&&d*e<=0)polygon.push(a.map((x,i)=>x+(b[i]-x)*d/(d-e)))
 }
 g.stroke()
 if(polygon.length){
  const mean=lo.map((_,i)=>polygon.reduce((t,p)=>t+p[i],0)/polygon.length)
  const angle=p=>Math.atan2(dot(diff(p,mean),up),dot(diff(p,mean),right))
  polygon.sort((a,b)=>angle(a)-angle(b))
  g.beginPath();for(const p of polygon)g.lineTo(...project(p))
  g.closePath();g.fillStyle='#60ebcb48';g.fill()
  g.strokeStyle='#70f4d8';g.lineWidth=3;g.stroke()
 }
 const origin=project(cursorXYZ(v))
 g.fillStyle='#ffbb73';g.beginPath();g.arc(...origin,4,0,2*Math.PI);g.fill()
 // A short normal indicates the direction of increasing Position.
 g.beginPath();g.moveTo(...origin)
 g.lineTo(...project(cursorXYZ(v).map((a,i)=>a+normal[i]*35/scale)))
 g.strokeStyle='#ffbb73';g.stroke()
 g.font='bold 19px Consolas';g.textAlign='center';g.textBaseline='middle'
 for(let i=0;i<3;i++){
  const p=mid.slice();p[i]=hi[i]-.5+14/scale
  g.fillStyle='#d2deec';g.fillText(axes[i],...project(p))
 }
}


$('#sliceMap').onclick=()=>{
 const map=$('#sliceOverview')
 map.hidden=!map.hidden
 $('#sliceMap').classList.toggle('on',!map.hidden)
 $('#sliceMap').setAttribute('aria-pressed',!map.hidden)
 if(!map.hidden)sliceOverview(oblique)
}
function paintSlicer(panning=false){
 const v=oblique
 const {c,w,h,W,H}=v
 const img=mappedPlane(v,W,H)
 const width=c.clientWidth,height=c.clientHeight
 if(c.width!==width)c.width=width
 if(c.height!==height)c.height=height
 const fit=v.fit=Math.min(width/w,height/h),s=v.zoom??fit,x=(width-w*s)/2+v.pan[0],y=(height-h*s)/2+v.pan[1]
 const g=c.getContext('2d')
 g.clearRect(0,0,width,height)
 g.imageSmoothingEnabled=v.high||s<2||v.interactive
 g.drawImage(img,x,y,w*s,h*s)
 RawPeek.remember(v,img,g.imageSmoothingEnabled,x,y,w*s,h*s)
 if(currentTomo?.studio98&&!v.interactive&&W&&H&&W<=1800&&H<=1800){
  const dx=w/W,dy=h/H,x0=.5*dx-.5-Math.floor(w/2),y0=h-.5-.5*dy-Math.floor(h/2)
  const basis=v.center.map((p,i)=>[v.right[i]*dx,-v.up[i]*dy,v.normal[i],p+x0*v.right[i]+y0*v.up[i]])
  globalThis.Studio98?.overlay(currentTomo,g,0,0,[x,y,w*s,h*s],{w:W,h:H,basis})
 }
 syncZoom()
 const cx=x+(Math.floor(w/2)+.5)*s,cy=y+(h-Math.floor(h/2)-.5)*s
 v.screen={cx,cy,s,x,y}
 const hud=SliceHUD.begin(v)
 if(!guidesHidden()){modelOverlay(v);sliceAnnotations(v,g);scaleBar(v,g,0,height,s)}
 if(!$('#sliceOverview').hidden)sliceOverview(v)
 const mx=cx+v.cursor[0]*s,my=cy-v.cursor[1]*s
 if(!guidesHidden())SliceHUD.cross(hud,mx,my,width,height,0,1,17)
 $('#sliceTitle').textContent=v.angles.map((a,i)=>axes[i]+' '+a.toFixed(2)+'°').join('   ')+'   ·   '+v.offset.toFixed(2)+' vox'+(v.engine?' · '+v.engine:'')
 $('#world').textContent='Cursor XYZ   '+cursorXYZ(v).map(n=>n.toFixed(2)).join('   ')
 $('#local').textContent=W+' × '+H+(v.interactive?' · Preview':'')+' · Img '+v.count
 $('#state').textContent=measuring?'SLICER · MEASURE':draw?'SLICER · DRAW ROI':pending?'SLICER · ENTER / ESC':crop?'SLICER · ROI':'SLICER'
 fitMarkers(false,g,p=>sliceScreen(v,p.map(x=>x+.5)))
 if(!panning)refreshImagePanel()
}
let sliceFrameId=0,sliceTimer=0,sliceJob=null,sliceTask=0
function cancelRefinement(){
 ahead=null
 clearTimeout(sliceTask);pendingChunk=null
 scrolling=queuedPosition=false
 sliceJob=null
}
function refineSlice(){
 if(!sliceJob)return
 const start=performance.now()
 let step
 do{step=sliceJob.next()}while(!step.done&&performance.now()-start<7)
 if(step.done){
  sliceJob=null
  paintSlicer()
  prepareNext(1)
 }else{
  $('#local').textContent='Refining · '+Math.round(step.value*100)+'%'
  scheduleChunk(refineSlice)
 }
}
function previewSlice(){
 sampleSlice(oblique,true).next()
 paintSlicer()
}
// Coalesce position input without restarting a partly computed stack on each tick.
// Capture the sampling geometry and publish completed frames only.
let scrolling=false,queuedPosition=false
// Yield to input between chunks without the nested timer minimum delay.
let pendingChunk=null
const sliceChannel=new MessageChannel()
sliceChannel.port1.onmessage=()=>{
 const resume=pendingChunk
 pendingChunk=null
 if(resume)resume()
}
function scheduleChunk(resume){
 if(!pendingChunk)sliceChannel.port2.postMessage(0)
 pendingChunk=resume
}
// Prepare one adjacent mean projection in the last scroll direction.
// Keep the generator so a wheel event can resume even a partial computation.
let ahead=null
function prepareNext(direction){
 const v=oblique
 if(!direction||!v.stack||v.interactive||v.W*v.H>1100000)return
 const frame={...v,offset:v.offset+direction}
 sliceFrame(frame)
 if(frame.offset!==v.offset+direction)return
 const job=sampleSlice(frame,false)
 ahead={job,frame}
 function warm(){
  const start=performance.now()
  do{
   if(job.next().done)return
  }while(performance.now()-start<4)
  scheduleChunk(warm)
 }
 scheduleChunk(warm)
}
function queuePosition(candidate=null){
 queuedPosition=true
 if(scrolling)return
 scrolling=true
 scheduleChunk(()=>{
  queuedPosition=false
  const hit=candidate&&candidate.frame.offset===oblique.offset
  const frame=hit?candidate.frame:{...oblique}
  const direction=Math.sign(frame.offset-oblique.stack?.offset)
  const job=hit?candidate.job:sampleSlice(frame,false)
  sliceJob=job
  function advance(){
   const start=performance.now()
   do{
    if(job.next().done){
     sliceJob=null;scrolling=false
     for(const key of ['raw','planeKey','realKey','histogram','W','H','contrast','interactive','count','stack'])
      oblique[key]=frame[key]
     // Paint using the coordinates of the completed image, even if the
     // slider has already advanced to the next requested position.
     if(queuedPosition){
      const {offset,center}=oblique
      oblique.offset=frame.offset;oblique.center=frame.center
      try{paintSlicer(true)}finally{Object.assign(oblique,{offset,center})}
      queuePosition()
     }else{
      paintSlicer()
      prepareNext(direction)
     }
     return
    }
   }while(performance.now()-start<10)
   scheduleChunk(advance)
  }
  advance()
 })
}
function requestSlice(position=false){
 if(position&&oblique.raw){
  const candidate=ahead&&+$('#slImg').value===oblique.count&&$('#slMode').value==='Mean'?ahead:null
  if(!scrolling){
   cancelAnimationFrame(sliceFrameId);sliceFrameId=0
   clearTimeout(sliceTimer);sliceTimer=0
   cancelRefinement()
  }
  queuePosition(candidate);return
 }
 cancelRefinement()
 if(!sliceFrameId)sliceFrameId=requestAnimationFrame(()=>{sliceFrameId=0;previewSlice()})
 clearTimeout(sliceTimer)
 sliceTimer=setTimeout(finishSlice,95)
}
function finishPosition(){
 if(!scrolling)finishSlice()
}
function finishSlice(keepImage=false){
 cancelAnimationFrame(sliceFrameId);sliceFrameId=0;clearTimeout(sliceTimer);sliceTimer=0
 cancelRefinement()
 if(!oblique.on)return
 syncSlice()
 const job=sampleSlice(oblique,false)
 if(job.next().done){paintSlicer();return}
 if(keepImage!==true||!oblique.raw)previewSlice()
 else paintSlicer()
 sliceJob=job
 sliceTask=setTimeout(refineSlice,0)
}
function setSliceValue(i,n){
 const v=oblique
 if(i===3)v.offset=clamp(n,v.min,v.max)
 else v.angles[i]=clamp(n,-180,180)
 syncSlice();requestSlice(i===3)
}
sliceAxes.forEach((name,i)=>{
 const row=document.createElement('div'),id='sl'+name
 row.innerHTML='<label for="'+id+'">'+name+(i===3?' · vox':' · °')+'</label><input id="'+id+'Value" aria-label="'+name+' value" type="number" step="any"><input id="'+id+'" type="range" step="any">'
 $('#sliceRows').append(row)
 const range=$('#'+id),field=$('#'+id+'Value')
 row.addEventListener('pointerdown',e=>{
  if(e.button!==0)return
  setAxis(i)
  if(e.target!==field&&e.target!==range){
   e.preventDefault();range.focus({preventScroll:true})
  }
 },true)
 row.onclick=e=>{if(e.target!==field)setAxis(i)}
 moveSlider(range,i)
 range.onfocus=()=>setAxis(i)
 range.oninput=()=>{setAxis(i);setSliceValue(i,range.valueAsNumber)}
 range.onchange=i===3?finishPosition:finishSlice
 field.onfocus=()=>{setAxis(i);field.select()}
 field.onblur=()=>{
  if(Number.isFinite(field.valueAsNumber))setSliceValue(i,field.valueAsNumber)
  finishSlice(i===3)
 }
 field.onkeydown=e=>{
  if(e.key==='Enter'||e.key==='Escape'){e.stopPropagation();e.preventDefault();if(e.key==='Escape')field.value=field.title;field.blur()}
 }
 range.onkeydown=e=>{
  if(e.code.startsWith('Numpad'))return
  if(!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key))return
  e.preventDefault()
  setSliceValue(i,range.valueAsNumber+(['ArrowLeft','ArrowDown'].includes(e.key)?-1:1)*(e.shiftKey ? .01:.1))
 }
})
function resetSlicer(entering=false){
 const v=oblique,[lo,hi]=viewBox()
 // Keep P as the rotation pivot. The sampled origin is the volume/ROI midpoint,
 // including the upper middle voxel for even dimensions (see sampleSlice).
 v.cursor=[0,1].map(i=>P[i]-Math.floor((lo[i]+hi[i])/2))
 const xy=views[0]
 v.zoom=entering===true?xy.zoom:null
 v.pan=entering===true?xy.pan.slice():[0,0]
 v.angles=[0,0,0];v.offset=0;v.pivot=P.slice();finishSlice()
}
function slicerMode(on){
 if(on)painting=false
 $('#scopeBack').disabled=on
 const v=oblique
 if(v.on===on)return
 if(drag||on&&(pending||draw||exporting))return
 if(!on){
  if(draw||pending)exitPicking()
  if(ruler?.waiting)ruler=null
 }
 pointFit=null;alignHint();v.on=on
 document.body.classList.toggle('slicing',on)
 $('#slicer').classList.toggle('on',on);$('#slicer').setAttribute('aria-pressed',on)
 $('#slicePanel').hidden=$('#sliceViewport').hidden=!on
 if(on){
  if(!v.right)v.right=[1,0,0]
  if(!v.up)v.up=[0,1,0]
  if(!v.normal)v.normal=[0,0,1]
  measuring=false;ruler=null
  v.previous=imageView;imageView=v
  setAxis(0)
  showTool('slicePanel');$('#nav').classList.remove('on')
  $('aside').scrollTop=0
  $('#slImg').value=$('#depth').value
  $('#slMode').value=$('#mode').value
  resetSlicer(true)
  updatePanel()
 }else{
  showTool(modOn?'modInspector':measuring?'measurePanel':mainView()===views[2]?'scenePanel':'');viewDrag=null;imageView=v.previous
  v.stack=v.raw=v.real=v.histogram=v.planeKey=null;v.interactive=false
  v._obCtrl?.abort();v._obCtrl=null;v._obKey=null;v._obInFlight=false;v._obPending=null;v.engine=null
  finishSlice();render()
 }
}
$('#slicer').onclick=()=>slicerMode(!oblique.on)
$('#sliceReset').onclick=()=>resetSlicer()
$('#sliceClose').onclick=()=>slicerMode(false)
oblique.c.onwheel=e=>{
 if(drag){e.preventDefault();return}
 if(!e.deltaY||e.ctrlKey)return
 e.preventDefault()
 setSliceValue(3,oblique.offset+Math.sign(e.deltaY)*(e.shiftKey ? .1:1))
}
// View coordinates increase rightward and upward. The cursor is a point in
// the sampled plane, while pan is a display offset in CSS pixels.
function cursorXYZ(v){
 return v.center.map((a,i)=>a+v.cursor[0]*v.right[i]+v.cursor[1]*v.up[i])
}
function setAxis(i,focus=false){
 oblique.axis=i
 Array.from($('#sliceRows').children).forEach((row,j)=>row.classList.toggle('activeAxis',j===i))
 if(focus)$('#sl'+sliceAxes[i]).focus({preventScroll:true})
}
function adjustAxis(i,delta){
 setAxis(i)
 setSliceValue(i,delta===null?0:(i===3?oblique.offset:oblique.angles[i])+delta)
}
function axisKeys(e){
 if(e.ctrlKey||e.metaKey||e.altKey)return false

 if(e.target.matches('input:not([type=range]),textarea,select'))return false
 if((e.code==='Digit0'||e.key==='0')&&!e.shiftKey){
  e.preventDefault();adjustAxis(oblique.axis,null);return true
 }
 if(e.key==='['||e.key===']'){
  e.preventDefault();changeImg(e.key===']'?1:-1);return true
 }
 const key=e.code.replace(/^Numpad/,'')
 const nudges={'0':null,1:-15,3:15,2:-.5,8:.5,4:-.1,6:.1}
 if(!e.code.startsWith('Numpad')||(!Object.hasOwn(nudges,key)&&!(e.shiftKey&&key==='9')))return false
 e.preventDefault()
 const turn={4:[0,-1,0],6:[0,1,0],2:[-1,0,0],8:[1,0,0],9:[0,0,1],3:[0,0,-1]}
 if(e.shiftKey&&turn[key])rotateView(...turn[key])
 else adjustAxis(oblique.axis,nudges[key])
 return true
}
// Compose incremental rotations in viewer coordinates, then recover the
// equivalent Rx Ry Rz angles. Keep the nearest Euler branch across ±90°.
function rotateView(dx,dy,dz,pose=null){
 const v=pose||oblique,old=v.angles
 const m=sliceBasis(old),r=sliceBasis([dx,dy,dz])
 const [a,b,c]=r.map(row=>[0,1,2].map(i=>row[0]*m[0][i]+row[1]*m[1][i]+row[2]*m[2][i]))
 const deg=180/Math.PI,wrap=n=>((n+540)%360)-180
 const cy=Math.hypot(a[0],a[1])
 let next
 if(cy<1e-9){
  const sign=Math.sign(a[2])
  next=[old[0],90*sign,wrap(Math.atan2(b[0],b[1])*deg-sign*old[0])]
 }else{
  next=[Math.atan2(-b[2],c[2])*deg,Math.atan2(a[2],cy)*deg,Math.atan2(-a[1],a[0])*deg]
  const alt=[wrap(next[0]+180),wrap(180-next[1]),wrap(next[2]+180)]
  const distance=q=>q.reduce((sum,n,i)=>sum+wrap(n-old[i])**2,0)
  if(distance(alt)<distance(next))next=alt
 }
 if(pose){if(typeof bumpRvWheel==='function')bumpRvWheel();pose.angles=next;queueView();return}
 const point=cursorXYZ(v)
 v.angles=next
 v.pivot=point.map((p,i)=>p-c[i]*v.offset)
 syncSlice();requestSlice()
}
function toggleSliceTool(button,on){
 button.classList.toggle('on',on)
 button.setAttribute('aria-pressed',String(on))
}
function locateCursor(point,uv,pinned){
 const v=oblique
 v.cursor=pinned?[0,0]:uv
 v.pivot=point.map((p,i)=>p-v.normal[i]*v.offset)
 if(pinned)v.pan=[0,0]
 finishSlice()
}
$('#slPin').onclick=()=>{
 const v=oblique
 v.pin=!v.pin;toggleSliceTool($('#slPin'),v.pin)
 if(v.pin)locateCursor(cursorXYZ(v),[0,0],true)
}
$('#slRotate').onclick=()=>{
 const v=oblique
 v.rotate=!v.rotate;toggleSliceTool($('#slRotate'),v.rotate)

 v.c.style.cursor=v.rotate?'grab':'crosshair'
}
$('#pseudoHR').onclick=$('#slHigh').onclick=()=>{
 const v=oblique
 v.high=!v.high;toggleSliceTool($('#slHigh'),v.high)
 toggleSliceTool($('#pseudoHR'),v.high)
 render()
}
$('#slImg').onchange=e=>{
 e.target.value=clamp(Math.round(+e.target.value)||1,1,1000)
 $('#slMode').value='Mean'
 finishSlice()
}
function changeImg(delta){
 const input=$('#slImg')
 input.value=clamp((Math.round(+input.value)||1)+delta,1,1000)
 $('#slMode').value='Mean'
 requestSlice()
}
$('#slImg').addEventListener('wheel',e=>{
 if(!e.deltaY||e.ctrlKey)return
 e.preventDefault();changeImg(-Math.sign(e.deltaY))
},{passive:false})
$('#slMode').onchange=finishSlice
$('#slImg').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
function moveSlider(el,i){
 let hold=null
 const change=n=>{
  if(i!==null)setSliceValue(i,n)
  else{el.value=n;el.dispatchEvent(new Event('input',{bubbles:true}))}
 }
 el.onpointerdown=e=>{
  if(e.button!==0||hold)return
  e.preventDefault();el.focus({preventScroll:true})
  el.setPointerCapture(e.pointerId)
  if(i!==null)setAxis(i)
  const rect=el.getBoundingClientRect(),length=Math.max(1,rect.width-16)
  const span=+el.max-+el.min,step=span/length
  const pos=e.clientX-rect.left-8
  if(!e.shiftKey&&Math.abs(pos-(el.valueAsNumber-el.min)/step)>9)change(+el.min+pos*step)
  hold={x:e.clientX,step}
 }
 el.onpointermove=e=>{
  if(!hold||!el.hasPointerCapture(e.pointerId))return
  const step=e.shiftKey?(i===null?hold.step*.05:.01):hold.step
  change(el.valueAsNumber+(e.clientX-hold.x)*step)
  hold.x=e.clientX
 }
 el.onlostpointercapture=()=>{if(hold&&i!==null)(i===3?finishPosition:finishSlice)();hold=null}
 el.addEventListener('wheel',e=>{
  if(e.ctrlKey||!e.deltaY)return
  e.preventDefault()
  const dir=-Math.sign(e.deltaY)
  if(i!==null){
   el.focus({preventScroll:true})
   adjustAxis(i,dir*(e.shiftKey ? .01:1))
  }else{
   const step=el.id==='gamma' ? .05:el.id==='bright'?1:(el.max-el.min)/200
   change(el.valueAsNumber+dir*step*(e.shiftKey ? .1:1))
  }
 },{passive:false})
}
for(const key of ['black','white','gamma','bright'])moveSlider($('#'+key),null)
let viewDrag=null

// Annotation positions are XYZ grid edges. Slicer samples use integer voxel centers.
function sliceExtents(m){
 return sliceBasis(m.sliceFrame.angles).slice(0,2).map(axis=>axis.reduce((n,a,i)=>n+a*(m.end[i]-m.start[i]),0))
}
function sliceCorners(m){
 const [a]=sliceExtents(m),[axis]=sliceBasis(m.sliceFrame.angles)
 return [m.start,m.start.map((x,i)=>x+a*axis[i]),m.end,m.end.map((x,i)=>x-a*axis[i])]
}
function validSliceMeasurement(m){
 const triple=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite)
 const f=m.sliceFrame
 if(!triple(f?.angles)||!triple(f?.center)||!triple(m.start)||!triple(m.end))return false
 return [m.start,m.end].every(p=>Math.abs(sliceDepth(f,p))<1e-5)
}
function sliceDepth(f,p){
 const normal=f.normal||sliceBasis(f.angles)[2]
 return normal.reduce((s,a,i)=>s+a*(p[i]-.5-f.center[i]),0)
}
function slicePoint(e,v){
 const {cx,cy,s}=v.screen,x=(e.offsetX-cx)/s,y=(cy-e.offsetY)/s
 return v.center.map((n,i)=>n+.5+x*v.right[i]+y*v.up[i])
}
function sliceInside(v,p){return p.every((n,i)=>n>=v.lo[i]&&n<=v.hi[i])}
function sliceScreen(v,p){return modProject(v,p.map(n=>n-.5)).slice(0,2)}
function sliceAnnotations(v,g){
 g.save()
 g.lineWidth=1.7;g.font='bold 12px Consolas'
 function outline(points,color){
  g.strokeStyle=color;g.beginPath()
  for(const p of points)g.lineTo(...p)
  g.closePath();g.stroke()
 }
 // Intersect the twelve parent-box edges with the oblique plane.
 if(!crop&&visible()){
  const pts=[]
  for(let k=0;k<8;k++)for(let i=0;i<3;i++)if(!(k>>i&1)){
   const a=R[0].map((_,j)=>R[k>>j&1][j]),b=a.slice()
   b[i]=R[1][i]
   const x=sliceDepth(v,a),y=sliceDepth(v,b)
   if(Math.abs(x)<1e-7)pts.push(sliceScreen(v,a))
   if(Math.abs(y)<1e-7)pts.push(sliceScreen(v,b))
   if(x*y<0)pts.push(sliceScreen(v,a.map((n,j)=>n+(b[j]-n)*x/(x-y))))
  }
  if(pts.length>=3){
   const [x,y]=[0,1].map(i=>pts.reduce((sum,p)=>sum+p[i],0)/pts.length)
   const angle=p=>Math.atan2(p[1]-y,p[0]-x)
   outline(pts.sort((a,b)=>angle(a)-angle(b)),'#ffab57')
  }
 }
 if(drag?.sliceROI)outline(sliceCorners(drag.sliceROI).map(p=>sliceScreen(v,p)),'#ffab57')
 const m=ruler
 if(measuring&&m?.space&&[m.start,m.end].every(p=>Math.abs(sliceDepth(v,p))<.501&&sliceInside(v,p))){
  const [a,b]=[m.start,m.end].map(p=>sliceScreen(v,p))
  if(m.box)outline(sliceCorners(m).map(p=>sliceScreen(v,p)),'#ff89ed')
  if(m.box||m.waiting)g.setLineDash([4,3])
  g.strokeStyle='#ff89ed';g.beginPath();g.moveTo(...a);g.lineTo(...b);g.stroke();g.setLineDash([])
  g.fillStyle='#ffaff5'
  for(const p of [a,b]){g.beginPath();g.arc(...p,4,0,2*Math.PI);g.fill()}
  const label=measureText(m),w=g.measureText(label).width+12,x=clamp((a[0]+b[0]-w)/2,1,g.canvas.width-w),y=clamp((a[1]+b[1])/2-25,0,g.canvas.height-21)
  g.fillStyle='#28152cf5';g.fillRect(x,y,w,20);g.fillStyle='#ffb0f4';g.fillText(label,x+6,y+14)
 }
 g.restore()
}
function sliceStart(e,v){
 if(modOn||e.altKey||!(measuring&&[0,1].includes(e.button)||draw&&e.button===0))return false
 e.preventDefault();v.c.focus({preventScroll:true})
 const p=slicePoint(e,v)
 if(!sliceInside(v,p))return true
 const frame={angles:v.angles.slice(),center:v.center.slice()}
 const line={start:p,end:p.slice(),sliceFrame:frame}
 if(measuring){
  if(e.button===1&&ruler?.sliceFrame&&ruler.waiting&&Math.abs(sliceDepth(ruler.sliceFrame,p))<1e-6){
   ruler.end=p;ruler.waiting=false;commitMeasure();return true
  }
  const edit=e.button===0&&ruler?.sliceFrame&&!ruler.waiting&&JSON.stringify(frame)===JSON.stringify(ruler.sliceFrame)
  let grip=edit&&['start','end'].find(k=>{
   const [x,y]=sliceScreen(v,ruler[k])
   return Math.hypot(e.offsetX-x,e.offsetY-y)<8
  })
  if(edit&&!grip){
   const [a,b]=[ruler.start,ruler.end].map(q=>sliceScreen(v,q))
   const [x,y]=[e.offsetX,e.offsetY],dx=b[0]-a[0],dy=b[1]-a[1]
   const t=clamp(((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy),0,1)
   if(ruler.box?(x-a[0])*(x-b[0])<0&&(y-a[1])*(y-b[1])<0:Math.hypot(x-a[0]-dx*t,y-a[1]-dy*t)<6)grip='move'
  }
  if(!grip)ruler={...line,v:views[2],folder,checked:false,space:true,box:e.button===0,waiting:e.button===1,
    location:p.map((n,i)=>clamp(Math.floor(n),v.lo[i],v.hi[i]-1)),region:crop?copy(R):null,bounds:copy(viewBox()),mode:$('#slMode').value,thickness:clamp(Math.round(+$('#slImg').value)||1,1,1000)}
  if(e.button===1){paintSlicer(true);return true}
  drag={id:e.pointerId,sliceMeasure:true,anchor:p,grip:grip||'end',before:grip?geometry(ruler):null}
 }else drag={id:e.pointerId,sliceROI:line}
 v.c.setPointerCapture(e.pointerId)
 return true
}
function sliceMotion(e,v,finish=false){
 if(!drag||drag.id!==e.pointerId||!(drag.sliceROI||drag.sliceMeasure))return false
 const d=drag,p=slicePoint(e,v)
 if(sliceInside(v,p)){
  if(d.grip==='move'){
   const shifted=[d.before.start,d.before.end].map(q=>q.map((x,i)=>x+p[i]-d.anchor[i]))
   if(shifted.every(q=>sliceInside(v,q)))[ruler.start,ruler.end]=shifted
  }else if(d.sliceMeasure)ruler[d.grip]=p
  else d.sliceROI.end=p
 }
 if(!finish){paintSlicer(true);return true}
 drag=null
 if(e.type!=='pointerup'){
  if(d.sliceMeasure){if(d.before)Object.assign(ruler,d.before);else ruler=null}
  render();return true
 }
 if(d.sliceMeasure){commitMeasure(d.before);return true}
 if(sliceExtents(d.sliceROI).every(n=>Math.abs(n)>.25)){
  // Store the smallest grid-aligned box containing the oriented Img stack.
  const corners=sliceCorners(d.sliceROI),half=(clamp(Math.round(+$('#slImg').value)||1,1,1000)-1)/2
  R=[0,1].map(t=>v.normal.map((n,i)=>{
   const vals=corners.map(q=>q[i]),margin=half*Math.abs(n)
   return t?clamp(Math.ceil(Math.max(...vals)+margin-1e-8),v.lo[i]+1,v.hi[i]):
    clamp(Math.floor(Math.min(...vals)-margin+1e-8),v.lo[i],v.hi[i]-1)
  }))
  draw=false;pending=true;picked=true;centerROI()
 }
 render();return true
}
oblique.c.onauxclick=e=>{if(e.button===1&&measuring)e.preventDefault()}
oblique.c.onpointerdown=e=>{
 if(pointFit&&!pointFit.view&&e.button===0){
  fitPick(false,slicePoint(e,oblique).map(x=>x-.5),oblique.angles);return
 }
 if(drag||sliceStart(e,oblique))return
 if(viewDrag||![0,1,2].includes(e.button))return
 const v=oblique
 e.preventDefault();v.c.focus({preventScroll:true});v.c.setPointerCapture(e.pointerId)
 viewDrag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false,mode:e.button===1||!v.rotate?'pan':e.button===2||e.altKey?'roll':'turn'}
 v.c.style.cursor='grabbing'
}
oblique.c.oncontextmenu=e=>e.preventDefault()
oblique.c.onpointermove=e=>{
 if(sliceMotion(e,oblique))return
 if(!drag&&measuring&&ruler?.sliceFrame&&ruler.waiting){
  const p=slicePoint(e,oblique)
  if(sliceInside(oblique,p)&&Math.abs(sliceDepth(ruler.sliceFrame,p))<1e-6){ruler.end=p;paintSlicer(true)}
  return
 }
 const d=viewDrag,v=oblique
 if(!d||d.id!==e.pointerId)return
 const dx=e.clientX-d.x,dy=e.clientY-d.y
 if(!d.moved&&Math.hypot(dx,dy)<2)return
 d.moved=true;d.x=e.clientX;d.y=e.clientY
 const factor=e.shiftKey ? .08:1
 if(d.mode==='pan'){
  if(v.pin)return
  const {s}=v.screen
  const limitX=(v.c.width+v.w*s)/2-20,limitY=(v.c.height+v.h*s)/2-20
  v.pan=[clamp(v.pan[0]+dx*factor,-limitX,limitX),clamp(v.pan[1]+dy*factor,-limitY,limitY)]
  paintSlicer(true)
 }else{
  const step=180/Math.max(200,Math.min(v.c.width,v.c.height))*factor
  if(d.mode==='roll')rotateView(0,0,-dx*step)
  else rotateView(dy*step,dx*step,0)
 }
}
oblique.c.onpointercancel=e=>sliceMotion(e,oblique,true)
oblique.c.onpointerup=e=>{
 if(sliceMotion(e,oblique,true))return
 const d=viewDrag,v=oblique
 if(!d||d.id!==e.pointerId)return
 if(!d.moved&&e.button===0){
  if(modOn&&!v.rotate){
   modClick(e,v)
   if(e.defaultPrevented)return
  }
  const {cx,cy,s}=v.screen,uv=[(e.offsetX-cx)/s,(cy-e.offsetY)/s]
  const point=v.center.map((n,i)=>n+uv[0]*v.right[i]+uv[1]*v.up[i])
  if(point.every((n,i)=>n>=v.lo[i]&&n<=v.hi[i]-1))locateCursor(point,uv,v.pin)
 }else if(d.mode!=='pan')finishSlice()
}
oblique.c.onlostpointercapture=e=>{
 sliceMotion(e,oblique,true)
 viewDrag=null
 oblique.c.style.cursor=oblique.rotate?'grab':'crosshair'
}


// Histogram uses projected source values before clipping and overlays.
function sliceStats(v){
 const [i,j]=v.a,[l,u]=v===oblique?[[0,0],[v.W,v.H]]:viewBox(),key=[l[i],l[j],u[i],u[j]].join()
 const width=v===oblique?v.W:D[i],height=v===oblique?v.H:D[j]
 if(v.histogram?.key===key)return v.histogram
 let {bins,min,max,count}=Science.histogram(v.raw,width,height,l,u,i,j)
 if(!count){min=black;max=white}
 return v.histogram={key,bins,min,max,count}
}
$('#autoLevels').onclick=()=>{
 const {min,max,bins,count}=sliceStats(imageView)
 if(!count)return
 function percentile(q){
  let sum=0
  for(let n=0;n<256;n++)if((sum+=bins[n])>count*q)return min+(max-min)*n/255
 }
 const a=percentile(.005),b=percentile(.995)
 if(a<b)setLevels(a,b)
 else if(min<max)setLevels(min,max)
 else {const delta=Math.max(.5,Math.abs(min)*1e-6);setLevels(min-delta,max+delta)}
 $('#bright').value=brightness=0;syncSliders();render()
}
const hist=$('#hist')
let domain,grip

let _histMemoKey='',_histMemoRaw=null
function drawHistogram(v){
 const hKey=[v.planeKey,black,white,gamma,bright,invert,v.filter?.mode||'',grip||''].join('|')
 if(hKey===_histMemoKey&&v.raw===_histMemoRaw&&!grip)return
 _histMemoKey=hKey;_histMemoRaw=v.raw
 const {bins,min,max,count}=sliceStats(v),g=hist.getContext('2d')
 if(!grip)domain=[Math.min(min,black),Math.max(max,white)]
 if(min<levelRange[0]||max>levelRange[1]){
  levelRange=[Math.min(min,levelRange[0]),Math.max(max,levelRange[1])]
  syncSliders()
 }
 const [lo,hi]=domain
 $('#histAxis').firstChild.textContent=+lo.toPrecision(5)
 $('#histAxis').lastChild.textContent=+hi.toPrecision(5)
 SharedImageUI.drawHistogramCanvas(hist,{bins,min,max,lo,hi,black,white,mapFn:grayFor})
 $('#autoLevels').disabled=!count
 hist.title=count?'Raw range: '+min+' to '+max+' · '+count+' pixels · √count':'No finite pixels'
}
function histValue(e){
 const box=hist.getBoundingClientRect(),[a,b]=domain
 return a+clamp(((e.clientX-box.left)*448/box.width-12)/424,0,1)*(b-a)
}
function slideLevel(e){
 if(!grip)return
 const value=+histValue(e).toPrecision(9),gap=Math.min((domain[1]-domain[0])/4096,(white-black)/2)
 if(grip==='low')setLevels(Math.min(value,white-gap),white,gamma)
 else setLevels(black,Math.max(value,black+gap),gamma)
 queueRender(15)
}
hist.onpointerdown=e=>{
 const value=histValue(e)
 grip=value<(black+white)/2?'low':'high'
 hist.setPointerCapture(e.pointerId);slideLevel(e)
}
hist.onpointermove=slideLevel
hist.onlostpointercapture=()=>{grip=null;drawHistogram(imageView)}

function planeName(v){return v===oblique?'Slicer':axes[v.a[0]]+axes[v.a[1]]}
const barUnits=SharedScaleBar.units
function barSpec(v){
 if(!$('#barOn')?.checked)return {}
 const i=v.a[0],steps=metric()
 const right=v===oblique?(v.right||[1,0,0]):null
 const spacingA=v===oblique?Math.hypot(...right.map((n,d)=>n===0?0:steps[d]>0?n*steps[d]:NaN)):steps[i]
 const [l,u]=viewBox()
 return SharedScaleBar.computeSpec({
  on:$('#barOn').checked,
  size:$('#barSize').valueAsNumber,
  unitKey:$('#barUnit').value,
  spacingA,
  maxWidthPx:u[i]-l[i],
  axisLabel:v===oblique?'XYZ':axes[i],
 })
}
function scaleBar(v,g,left,bottom,zoom){
 const {pixels,label}=barSpec(v)
 if(!pixels)return
 const screen=g.canvas===v.c
 let w=g.canvas.width,h=g.canvas.height
 if(screen&&v===oblique&&v.screen){
  const {x,y,s}=v.screen
  left=Math.max(0,x);bottom=Math.min(h,y+v.h*s)
  w=Math.min(w,x+v.w*s)-left
  h=bottom-Math.max(0,y)
 }else if(screen&&v.transform){
  const {x,y,l,u}=v.transform,[i,j]=v.a
  left=Math.max(0,x(l[i]));bottom=Math.min(h,y(l[j]))
  w=Math.min(w,x(u[i]))-left
  h=bottom-Math.max(0,y(u[j]))
 }
 if(screen){
  w=Math.round(left+w)-Math.round(left)
  h=Math.round(bottom)-Math.round(bottom-h)
  left=Math.round(left);bottom=Math.round(bottom)
  if(w<8||h<8)return
 }
 SharedScaleBar.renderOnCanvas(g,{
  pixels,label,left,bottom,w,h,zoom,screen,
  outline:$('#barStyle').value==='outline',
  showText:$('#barText').checked,
 })
}
function mainView(){
 if(oblique.on)return oblique
 return views.find(v=>v.c.parentElement.classList.contains('big'))||views[primary]
}
function refreshImagePanel(){
 const v=imageView,[i,j,k]=v.a,[l,u]=viewBox()
 if(v!==oblique)imageFor(v,i,j,k)
 $('#plane').textContent=v===oblique?'SLICER':planeName(v)+' · '+axes[k]+' '+P[k]
 if($('#adjust').open&&!v.interactive)drawHistogram(v)
 if(densityActive()&&v!==oblique&&$('#scenePanel').open)drawBand(v)
 const warnings=new Map()
 for(const t of oblique.on?[oblique]:views.filter(t=>t.a)){
  const error=barSpec(t).error
  if(error)warnings.set(error,[...(warnings.get(error)||[]),planeName(t)])
 }
 SharedScaleBar.syncPanelControls(id=>$('#'+id),Array.from(warnings,([msg,planes])=>planes.join('/')+': '+msg).join(' '))
 const target=mainView()
 $('#png').title=target.a&&barSpec(target).error||'Snapshot · '+(target.a?planeName(target):'3D')
 $('#png').disabled=capturing||writing||exporting||!!(target.a&&barSpec(target).error)
}
$('#adjust').ontoggle=refreshImagePanel
$('#barStyle').onchange=$('#barText').onchange=$('#barOn').onchange=$('#barSize').oninput=render
$('#barUnit').onchange=()=>{
 $('#barOn').checked=true
 render()
}
// The screen and snapshot share a single projection and orientation path.
function paintPlane(g,v,left,top,zoom){
 const [i,j,k]=v.a,[l,u]=viewBox(),w=u[i]-l[i],h=u[j]-l[j]
 g.save()
 try{
  g.translate(left,top);g.scale(zoom,zoom)
  g.imageSmoothingEnabled=oblique.high||zoom<2
  if(v===oblique)g.drawImage(v.real,0,0,w,h)
  else{
   const image=imageFor(v,i,j,k)
   g.drawImage(image,l[i],D[j]-u[j],w,h,0,0,w,h)
   if(g.canvas===v.c)RawPeek.remember(v,image,g.imageSmoothingEnabled,l[i],D[j]-u[j],w,h,left,top,w*zoom,h*zoom)
   if(typeof paintServerMask2D==='function')paintServerMask2D(g,v,l,u)
   if(densityActive()&&$('#previewBand').checked&&!(hasMarks()&&$('#paintTint').checked&&$('#paintMode').value!=='Off'))paintBand(g,v,l,u)
   if(!segPeek&&hasMarks()&&$('#paintTint').checked&&$('#paintMode').value!=='Off'){
    g.imageSmoothingEnabled=false;g.drawImage(selectionSlice(v).canvas,0,0)
   }
  }
 }finally{g.restore()}
}
// Server-backed sessions share a counter across tabs. Standalone HTML uses the tab session.
let lastSlice=0
function rememberSlice(n){
 lastSlice=n
 try{sessionStorage.setItem('TomoSpace.slice',String(n))}catch{}
}
// Uncompressed RGB TIFF for viewers that need a lossless file outside PNG.
function snapshotTIFF(canvas){
 const w=canvas.width,h=canvas.height,header=new DataView(new ArrayBuffer(152))
 const u16=(p,n)=>header.setUint16(p,n,true),u32=(p,n)=>header.setUint32(p,n,true)
 u16(0,0x4949);u16(2,42);u32(4,8);u16(8,11)
 const tags=[[256,4,w],[257,4,h],[258,3,146,3],[259,3,1],[262,3,2],[273,4,152],
  [274,3,1],[277,3,3],[278,4,h],[279,4,3*w*h],[284,3,1]]
 tags.forEach(([id,type,value,count=1],i)=>{
  const p=10+12*i;u16(p,id);u16(p+2,type);u32(p+4,count);u32(p+8,value)
 })
 for(const p of [146,148,150])u16(p,8)
 const pixels=canvas.getContext('2d').getImageData(0,0,w,h).data,rgb=new Uint8Array(w*h*3)
 for(let i=0,j=0;i<pixels.length;i+=4){rgb[j++]=pixels[i];rgb[j++]=pixels[i+1];rgb[j++]=pixels[i+2]}
 return new Blob([header.buffer,rgb],{type:'image/tiff'})
}

async function saveSnapshot(blob,area,format){
 const ext=format.toLowerCase()
 let folder=null
 if(chosen)folder=await (await chosen.getDirectoryHandle('Image',{create:true})).getDirectoryHandle(format,{create:true})
 else if(local&&!serverActive())throw Error('Select a working directory.')
 if(!local||offline){
  try{lastSlice=Math.max(lastSlice,Number(sessionStorage.getItem('TomoSpace.slice'))||0)}catch{}
 }
 if(folder){
  for await(const entry of folder.keys()){
   const match=/^Slice_(\d+)\.(png|tiff|jpeg|webp)$/i.exec(entry)
   if(match&&Number.isSafeInteger(+match[1]))lastSlice=Math.max(lastSlice,+match[1])
  }
 }
 for(;;){
  let n=lastSlice+1
  if(!Number.isSafeInteger(n))throw Error('Snapshot number out of range.')
  if(local&&!offline){
   try{n=Number(await postLocal('/next-slice/'+n,null))}
   catch(err){if(!folder||!offline)throw err}
  }
  rememberSlice(n)
  const name='Slice_'+String(n).padStart(3,'0')+'.'+ext
  if(folder){
   try{await writeNew(folder,name,blob)}
   catch(err){if(err.message.startsWith('File already exists:'))continue;throw err}
  }else if(local){
   const saved=await saveLocal(name,blob,'Image')
   rememberSlice(Number(saved.slice(6,saved.lastIndexOf('.'))))
   area.textContent='Saved · Image/'+format+'/'+saved
   return
  }else{
   downloadBlob(name,blob);area.textContent='Downloaded · '+name
   return
  }
  area.textContent='Saved · Image/'+format+'/'+name
  return
 }
}
$('#png').onclick=async()=>{
 if(writing||exporting||capturing)return
 if(oblique.on){
  cancelAnimationFrame(sliceFrameId);sliceFrameId=0;clearTimeout(sliceTimer);sliceTimer=0
  cancelRefinement();syncSlice()
  const job=sampleSlice(oblique,false,true)
  while(!job.next().done){ /* native snapshot, independent of viewport scale */ }
  if(volume?.streaming&&oblique._obInFlight){
   const target=volume,pose=JSON.stringify([oblique.center,oblique.angles,oblique.offset])
   while(oblique._obInFlight&&volume===target&&oblique.on)await oblique._obPromise
   if(volume!==target||!oblique.on||oblique.interactive||!oblique.planeKey||pose!==JSON.stringify([oblique.center,oblique.angles,oblique.offset])){
    $('#pngNote').textContent='Slice changed. Wait for refinement and retry.';return
   }
  }
  paintSlicer()
 }
 const v=mainView(),img=document.createElement('canvas'),area=$('#pngNote')
 if(v.a){
  const [i,j,k]=v.a,[l,u]=viewBox()
  img.width=u[i]-l[i];img.height=u[j]-l[j]
  const g=img.getContext('2d')
  paintPlane(g,v,0,0,1)
  scaleBar(v,g,0,img.height,1)
 }else{
  img.width=v.c.width;img.height=v.c.height
  const g=img.getContext('2d')
  g.fillStyle='#10151c';g.fillRect(0,0,img.width,img.height);g.drawImage(v.c,0,0)
 }
 capturing=true;area.textContent='Saving…';updatePanel()
 try{
  const format=$('#snapFormat').value,mime='image/'+format.toLowerCase()
  const blob=format==='TIFF'?snapshotTIFF(img):await new Promise(resolve=>img.toBlob(resolve,mime,.96))
  if(!blob||blob.type!==mime)throw Error(format+' encoding unavailable.')
  await saveSnapshot(blob,area,format)
 }catch(e){area.textContent=e.message}
 finally{capturing=false;updatePanel()}
}
const fields=['#vx','#vy','#vz'].map($),editor=$('#editor')
const fmt=x=>Number.isFinite(x)&&x>0?String(+x.toPrecision(7)):'?'
const triple=a=>a.map(fmt).join(' / ')+' Å'
function showVoxel(){
 activeFilter=null;$('#filterUnit').value='A';$('#filterState').textContent='';filterControls()
 for(const v of [...views,oblique]){v.processed=null;v.realKey=null}
 if(modOn&&obj)syncRadius()
 $('#voxel').hidden=false
 $('#voxel').textContent='Voxel size · Edit   ✎\n'+triple(volume.spacing)
 $('#voxel').style.whiteSpace='pre-line'
}
const values=()=>fields.map(i=>i.valueAsNumber)
function patch(){
 const data=new DataView(new ArrayBuffer(12))
 values().forEach((x,i)=>{
  const length=x===Number(fmt(volume.disk[i]))?volume.header.getFloat32(40+4*i,volume.le):Math.fround(x*volume.grid[i])
  if(!(length>0&&Number.isFinite(length)&&volume.grid[i]>0))throw Error('Invalid sampling grid or cell size')
  data.setFloat32(i*4,length,volume.le)
 })
 return new Uint8Array(data.buffer)
}
function review(reset=true){

 const link=$('#link').checked
 for(const f of fields.slice(1)){f.disabled=link;if(link)f.value=fields[0].value}
 const valid=values().every(x=>Number.isFinite(x)&&x>0)
 let reason=''
 try{patch()}catch(e){reason=e.message}
 if(!valid)reason='Enter positive, finite values.'
 $('#apply').disabled=!valid
 $('#review').textContent='File: '+triple(volume.disk)+' → '+triple(values())
 $('#download').hidden=false
 $('#download').disabled=!!reason
 $('#message').textContent=reason||'Original locked. Apply for this session or save a calibrated copy.'
}
$('#voxel').onclick=()=>{
 fields.forEach((f,i)=>f.value=fmt(volume.spacing[i]).replace('?',''))
 $('#link').checked=fields.every(f=>f.value===fields[0].value)
 review();editor.showModal()
}
fields.forEach(f=>f.oninput=()=>review())
$('#link').onchange=()=>review()

$('#cancel').onclick=()=>editor.close()
$('#apply').onclick=async()=>{
 volume.spacing=values();showVoxel();render();$('#status').textContent='Mode '+volume.mode+' · Session only';editor.close()
}
$('#download').onclick=async()=>{
 const srcFile=volume.file instanceof Blob?volume.file:await entryFile(currentTomo);if(chosen||local)return localCopy('edited-'+volume.name,new Blob([srcFile.slice(0,40),patch(),srcFile.slice(52)]),$('#message'),'Volume')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([srcFile.slice(0,40),patch(),srcFile.slice(52)]))
 a.download='edited-'+volume.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
// Session originals are managed separately from annotation state.
const tomos=appState.tomos,tomoList=$('#tomoList'),tomoNote=$('#tomoNote')
let currentTomo=null,switching=false
appState.tools.shortcut('display',e=>{
 if(switching){e.stopImmediatePropagation();e.preventDefault()}
},true)
function listTomos(){
 for(const t of originals.keys())if(!listedGrid(t))discardOriginal(t)
 const i=tomos.indexOf(currentTomo)
 $('#tomoPanel').hidden=!tomos.length
 $('#tomoCount').textContent=(i+1)+' / '+tomos.length
 tomoList.replaceChildren(...tomos.map((t,n)=>{
  const row=new Option((n+1)+' · '+t.name+(t.failed?' ⚠':''),n)
  row.title=t.label||t.name
  return row
 }))
 tomoList.selectedIndex=i
 $('#tomoPrev').disabled=i<=0
 $('#tomoNext').disabled=i>=tomos.length-1
 $('#tomoRemove').disabled=!currentTomo||tomos.length<2
}
function rememberTomo(){
 if(!currentTomo)return
 if(currentTomo.handle)currentTomo.stamp=[volume.file.size,volume.file.lastModified].join()
 currentTomo.state={
  renderStyle:$('#renderStyle').value,
  imageStack,currentImage,nextImage,logbook,zRange,slabIndex,profile,returnScope,
  layers,activeLayer,paintUndo,band,
  primary,selected,P,R,historyROI,crop,angle,elevation,roiFolders,roiFolder,items,current,enabled,picked,removed,
  folders,folder,measures,measureUndo,managerUndo,black,white,gamma,brightness,inverted,activeFilter,
  spacing:volume.spacing.slice(),depth:$('#depth').value,mode:$('#mode').value,
  star:$('#starTomo').value,filter:filterMode.value,filterUnit:$('#filterUnit').value,params:Array.from(document.querySelectorAll('#filterParams input'),el=>el.value),
  filterText:$('#filterState').textContent,
  planes:views.map(({pan,zoom,linkRatio,manualAboveLimit,manualDetail,detail,followParticle})=>
   ({pan:pan.slice(),zoom,linkRatio,manualAboveLimit,manualDetail,detail,followParticle})),
  model:modSource===volume?{objects,obj,instance,modSelection,modAnchor,modHistory,autoName}:null
 }
}

function restoreTomo(state){
 if(!state)return
 layers=state.layers||[];activeLayer=state.activeLayer;paintUndo=state.paintUndo||[];paintRevision++;paintList();if(state.band)setBand(...state.band)
 ;({P,R,historyROI,crop,angle,elevation,roiFolders,roiFolder,items,current,enabled,picked,removed,
   folders,folder,measures,measureUndo,managerUndo,black,white,gamma,brightness,inverted,activeFilter}=state)
 $('#depth').value=state.depth;$('#mode').value=state.mode
 $('#invert').checked=inverted;syncSliders()
 $('#starTomo').value=state.star
 filterMode.value=state.filter;$('#filterUnit').value=state.filterUnit||(calibrated()?'A':'px');filterControls()
 document.querySelectorAll('#filterParams input').forEach((el,i)=>el.value=state.params[i])
 $('#filterState').textContent=state.filterText
 if(state.model){
  modSource=volume
  ;({objects,obj,instance,modSelection,modAnchor,modHistory,autoName}=state.model)
 }
 arrangePlanes(state.primary);selectView(state.selected)
 listSignature='';listItems()
}
function entryFile(...args){return features.gallery.entryFile(...args)}
const gallery=$('#gallery'),gridXY=$('#galleryGrid'),viewXY=$('#viewXY')
let browsing=-1,enterTime=null,opening=false,gridScroll=0
function formatGalleryLabel(text,maxLen=24){
 const s=String(text||'')
 if(s.length<=maxLen)return s
 const keepTail=Math.min(11,Math.max(8,Math.floor(maxLen*0.46)))
 const keepHead=Math.max(6,maxLen-keepTail-1)
 return s.slice(0,keepHead)+'…'+s.slice(-keepTail)
}
function galleryTitle(el,i,indices=null){
 const entry=tomos[i],name=document.createElement('span')
 const altName=entry.auxVariant?entry.auxVariant.name:(entry.variant?entry.variant.name:'')
 const rawLabel=altName||entry.name
 name.textContent=indices===null?formatGalleryLabel(rawLabel,24):rawLabel
 el.title=altName||entry.label||entry.name
 el.classList.toggle('altVol',!!altName)
 el.replaceChildren(name)
 function mark(end){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 6 15')
  svg.setAttribute('aria-label',end?'Last':'First')
  svg.innerHTML='<path fill="currentColor" d="'+(end?'M0 0h1v15H0zM3 0h3v15H3z':'M0 0h3v15H0zM5 0h1v15H5z')+'"/>'
  return svg
 }
 if(i===indices?.[0])el.prepend(mark(false))
 if(i===indices?.at(-1))el.append(mark(true))
}
// Reserve equal shares for the view cache, with every Z plane represented.
const viewBudget=appState.previews.budget
const viewPlanes=[[0,1,2],[0,2,1],[1,2,0]]
let warmAbort=null,warming=false,viewMode=0,viewFrame=0,orbit=null
const depthBar=$('#viewDepth')

async function buildStack(v,budget,progress){
 const [nx,ny,nz]=v.shape,bytes=(v.blocks||[]).reduce((s,a)=>s+a.byteLength,0)
 const scale=Math.min(1,Math.sqrt(budget/(nx*ny*nz)))
 const w=Math.max(1,Math.floor(nx*scale)),h=Math.max(1,Math.floor(ny*scale))
 const stack={shape:v.shape,offsetXYZ:v.offsetXYZ,position:v.shape.map(n=>n>>1),angles:[-20,24,0],w,h,lo:v.center-v.width/2,gain:255/v.width}
 if(bytes<=budget){
  stack.full=v
  return stack
 }
 // Store one byte per display voxel. Average within XY only, never between slices.
 const data=stack.data=new Uint8ClampedArray(w*h*nz)
 const [sx,sy,sz]=v.stride
 let last=performance.now()
 for(let z=0,n=0;z<nz;z++){
  for(let y=0;y<h;y++){
   const y0=Math.floor(y*ny/h),y1=Math.floor((y+1)*ny/h)
   for(let x=0;x<w;x++){
    const x0=Math.floor(x*nx/w),x1=Math.floor((x+1)*nx/w)
    let sum=0,count=0
    for(let j=y0;j<y1;j++){
     let k=z*sz+j*sy+x0*sx
     for(let i=x0;i<x1;i++,k+=sx){
      const value=voxel(v,k)
      if(Number.isFinite(value)){sum+=value;count++}
     }
    }
    data[n++]=(sum/count-stack.lo)*stack.gain
   }
  }
  if(performance.now()-last>40){
   progress((z+1)/nz);await new Promise(done=>setTimeout(done,0));last=performance.now()
  }
 }
 return stack
}
function planeImage(canvas,s,mode,limit,thumb=false){
 const [i,j,k]=viewPlanes[mode],dims=[s.w,s.h,s.shape[2]],w=dims[i],h=dims[j]
 const scale=Math.min(1,limit/Math.max(w,h)),W=Math.max(1,Math.round(w*scale)),H=Math.max(1,Math.round(h*scale))
 if(canvas.width!==W)canvas.width=W
 if(canvas.height!==H)canvas.height=H
 const ctx=canvas.getContext('2d'),im=ctx.createImageData(W,H),a=im.data
 const raw=thumb?null:new Float32Array(W*H)
 const v=s.full,stride=v?v.stride:[1,s.w,s.w*s.h]
 const pos=thumb?s.shape[k]>>1:s.position[k]
 const origin=Math.min(dims[k]-1,Math.floor((pos+.5)*dims[k]/s.shape[k]))*stride[k]
 const dx=stride[i],dy=stride[j]
 const hq=!thumb&&reviewTone().high&&(W!==w||H!==h)
 const read=n=>v?(voxel(v,n)-s.lo)*s.gain:s.data[n]
 for(let y=0,p=0;y<H;y++){
  const base=origin+(h-1-Math.floor((y+.5)*h/H))*dy
  for(let x=0;x<W;x++){
   const xx=(x+.5)*w/W,ix=Math.floor(xx),n=base+ix*dx
   const mid=read(n)
   let gray=mid
   if(hq){
    const yy=(y+.5)*h/H,iy=Math.floor(yy)
    gray+=reviewCurve(ix?read(n-dx):mid,mid,ix+1<w?read(n+dx):mid,xx-ix-.5)
    gray+=reviewCurve(iy?read(n+dy):mid,mid,iy+1<h?read(n-dy):mid,yy-iy-.5)
   }
   if(raw)raw[p>>2]=gray
   a[p++]=gray;a[p++]=gray;a[p++]=gray;a[p++]=255
  }
 }
 if(raw)reviewPixels(raw,im);else ctx.putImageData(im,0,0)
}
function buildProjection(s,budget){
 const extent=Math.max(...s.shape),scale=Math.min(1,180/extent,Math.cbrt(budget/(s.w*s.h*s.shape[2])))
 const [w,h,d]=s.shape.map(n=>Math.max(1,Math.round(n*scale)))
 const samples=new Uint8ClampedArray(w*h*d),v=s.full
 const [sx,sy,sz]=v?v.stride:[1,s.w,s.w*s.h]
 for(let z=0,n=0;z<d;z++)for(let y=0;y<h;y++){
  const base=Math.floor((z+.5)*s.shape[2]/d)*sz+Math.floor((y+.5)*s.h/h)*sy
  for(let x=0;x<w;x++){
   const i=base+Math.floor((x+.5)*s.w/w)*sx
   samples[n++]=v?(voxel(v,i)-s.lo)*s.gain:s.data[i]
  }
 }
 s.projection={w,h,d,samples}
}
let reviewRay,reviewSerial=0
function volumeOptions(){
 return reviewNow().volume??={low:0,high:110,opacity:34,invert:false}
}
function reviewVolume(s,c,side=false){
 if(s.remote&&side){if(c.width!==s.side.width)c.width=s.side.width;if(c.height!==s.side.height)c.height=s.side.height;c.getContext("2d").putImageData(s.side,0,0);return}
 const {w,h,d,samples}=s.projection,settings=side?{low:0,high:170,opacity:Math.sqrt(2/h)*100}:volumeOptions()
 const [u,v,n]=side?[[1,0,0],[0,0,1],[0,-1,0]]:sliceBasis(s.angles)
 const spacing=startSpacing(tomos[browsing])
 const units=spacing?.every(x=>x>0)?spacing:[1,1,1]
 const dims=s.shape.map((x,i)=>units[i]*x)
 const interactive3d=!side&&(!!orbit||(typeof orbitActive!=='undefined'&&orbitActive))
 const baseW=side?520:Math.min(s.remote?1024:768,Math.max(320,$('#reviewStage').clientWidth))
 const baseH=side?clamp(Math.round(baseW*dims[2]/dims[0]),65,300):Math.min(s.remote?1024:768,Math.max(200,$('#reviewStage').clientHeight))
 const cpuShrink=!s.remote&&!reviewRay&&interactive3d?Math.min(1,240/Math.max(baseW,baseH)):1
 const W=Math.max(1,Math.round(baseW*cpuShrink))
 const H=Math.max(1,Math.round(baseH*cpuShrink))
 if(c.width!==W)c.width=W
 if(c.height!==H)c.height=H
 const m=side?W/dims[0]:Math.min(W,H)/Math.max(...dims)*.9*reviewZoom()
 const g=c.getContext('2d'),down=v.map(x=>-x)
 const scale=side?[units[0],units[1],H/m/s.shape[2]]:units
 const pan=[0,0]
 if(!side)slabCamera={s,u,down,m,dims,W,H}
 if(s.remote)return paintServerRay(s,c,u,down,n,W,H,m,scale,dims,settings,interactive3d)
 try{
  if(!side&&globalThis.Studio98?.advanced(tomos[browsing])){
   const camera=u.map((a,i)=>[a*W/m,down[i]*H/m,n[i]*Math.hypot(...dims)].map(x=>x/(scale[i]*s.shape[i])))
   const spec={camera,method:$('#rayMethod').value,window:[settings.low,settings.high,settings.opacity,+settings.invert]}
   Studio98.decorate(spec,tomos[browsing])
   if(Motion3D.desktop(s.projection,spec,g,W,H,()=>({meta:{grid:[w,h,d],shape:s.shape,range:[0,255]},bytes:Uint8Array.from(samples,x=>1+Math.round(x*254/255))})))return
  }
  if(reviewRay===undefined)reviewRay=makeRayRenderer(true)
  if(reviewRay){
   s.rayId??=++reviewSerial
   reviewRay({g,pan},W,H,[0,0,0],s.shape,scale,m,u,down,n,{...settings,w,h,d,samples,id:s.rayId})
   return
  }
 }catch{reviewRay?.dispose();reviewRay=null}
 // Front-to-back compositing for hosts without WebGL2.
 const image=g.createImageData(W,H),data=image.data,extent=Math.hypot(...dims)
 const speed=Math.max(...n.map((x,i)=>Math.abs(x)*[w,h,d][i]/(scale[i]*s.shape[i])))
 const steps=Math.ceil(extent*speed),a=settings.opacity**2/10000
 const dir=n.map((x,i)=>x/(scale[i]*s.shape[i])),delta=dir.map(x=>-x*extent/steps)
 for(let y=0,k=0;y<H;y++)for(let x=0;x<W;x++,k+=4){
  const p=u.map((r,i)=>.5+(r*(x+.5-W/2)+down[i]*(y+.5-H/2))/(m*scale[i]*s.shape[i])+dir[i]*extent/2)
  let sum=0,alpha=0
  for(let j=0;j<steps&&alpha<.995;j++,p[0]+=delta[0],p[1]+=delta[1],p[2]+=delta[2]){
   if(p[0]<0||p[0]>=1||p[1]<0||p[1]>=1||p[2]<0||p[2]>=1)continue
   const val=samples[(p[0]*w|0)+w*((p[1]*h|0)+h*(p[2]*d|0))]
   if(val<settings.low||val>settings.high)continue
   const inc=a*(1-alpha)*(1-.92*(val-settings.low)/(settings.high-settings.low||1))
   sum+=inc*(1-.62*j/steps);alpha+=inc
  }
  for(let l=0;l<3;l++)data[k+l]=255*(settings.invert?1-sum*[.84,.94,1][l]:sum*[.84,.94,1][l])
  data[k+3]=255
 }
 g.putImageData(image,0,0)
}
function reviewZoom(){return viewMode===4?reviewNow().pose.zoom:reviewNow().magnification||1}
function zoomReview(delta){
 const value=delta===0?1:clamp(reviewZoom()*2**(delta/4),.25,32)
 if(viewMode===4)reviewNow().pose.zoom=value
 else reviewNow().magnification=value
 queueView()
}
let slabCamera=null,guideDrag=null,guideEdges=[]
function drawVolumeGuides(...args){return features.overlays.drawVolumeGuides(...args)}
function guidePoint(e){
 const r=viewXY.getBoundingClientRect(),k=Math.min(r.width/viewXY.width,r.height/viewXY.height)
 return [(e.clientX-r.left-r.width/2)/k+viewXY.width/2,(e.clientY-r.top-r.height/2)/k+viewXY.height/2]
}
function pickGuide(e){
 if(viewMode!==3||!$('#rvSlab').open||lockedReview()||!guideEdges.length)return
 const p=guidePoint(e)
 let best=10,hit
 for(const edge of guideEdges){
  const ab=qminus(edge.b,edge.a),ap=qminus(p,edge.a),f=clamp(qdot(ap,ab)/(qdot(ab,ab)||1),0,1)
  const d=Math.hypot(...ap.map((v,i)=>v-f*ab[i]))
  if(d<best){best=d;hit=edge}
 }
 return hit
}
$('#rvSlab').ontoggle=()=>{if(browsing>=0)drawVolumeGuides()}
let faceReturn=null
function endFaceXZ(){
 const saved=faceReturn
 if(!saved)return
 saved.stack.angles=saved.angles
 saved.stack.position=saved.position
 saved.review.magnification=saved.zoom
 faceReturn=null
 $('#rvFace').textContent='3D · Face XZ'
 $('#rvFace').setAttribute('aria-pressed','false')
 return saved
}
$('#rvFace').onclick=()=>{
 const saved=endFaceXZ()
 if(saved){chooseView(saved.mode);return}
 const stack=tomos[browsing].stack,review=reviewNow()
 faceReturn={stack,review,mode:viewMode,position:stack.position.slice(),angles:stack.angles.slice(),zoom:review.magnification??1}
 stack.angles=[-90,0,0];review.magnification=1;chooseView(3)
 $('#rvFace').textContent='↩ Return to '+['XY','XZ','YZ','3D','Slicer'][faceReturn.mode]
 $('#rvFace').setAttribute('aria-pressed','true')
}
$('#rvContrast').oninput=e=>{reviewNow().contrast=+e.target.value;slabMini()}
function miniImage(c,r){
 const gain=r.contrast??1
 if(c.applied===gain&&c.adjusted)return c.adjusted
 c.applied=gain
 const out=c.adjusted=new ImageData(c.width,c.height),src=c.base.data
 for(let i=0;i<src.length;i+=4){
  const v=128+(src[i+1]-c.mid)*gain*c.span
  out.data[i]=out.data[i+1]=out.data[i+2]=v;out.data[i+3]=255
 }
 return out
}
function slabMini(){
 const t=tomos[browsing],r=reviewNow(),c=$('#rvXZ')
 if(!t?.stack)return
 if(t.stack.remote&&!t.stack.side){c.getContext("2d",{willReadFrequently:true}).clearRect(0,0,c.width,c.height);return}
 if(c.stack!==t.stack||c.metric!==String(startSpacing(t))){
  c.metric=String(startSpacing(t))
  reviewVolume(t.stack,c,true);c.stack=t.stack
  c.base=c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,c.width,c.height)
  c.adjusted=null
  const vals=[]
  for(let i=1;i<c.base.data.length;i+=16)vals.push(c.base.data[i])
  vals.sort((a,b)=>a-b)
  c.mid=vals[vals.length>>1];c.span=100/Math.max(3,c.mid-vals[Math.floor(vals.length*.02)],vals[Math.floor(vals.length*.98)]-c.mid)
 }
 const g=c.getContext('2d',{willReadFrequently:true})
 g.putImageData(miniImage(c,r),0,0)
 if(!r.slab)return
 for(const [i,z] of r.slab.cuts.entries()){
  const y=clamp(c.height*(1-z/t.stack.shape[2]),2,c.height-2)
  g.fillStyle='#0009';g.fillRect(0,y-3,c.width,6)
  g.fillStyle=i?'#81dcff':'#ffb960';g.fillRect(0,y-1.5,c.width,3)
  g.fillRect(i?0:c.width-14,y-7,14,14)
 }
}
for(const key of ['low','high','opacity','invert']){
 const el=$('#vol'+key)
 el.oninput=()=>{
  const opt=volumeOptions()
  opt[key]=key==='invert'?el.checked:el.valueAsNumber
  if(opt.low>opt.high)opt[key==='low'?'high':'low']=opt[key]
  if(key==='invert'&&$('#rv3dInvert'))$('#rv3dInvert').setAttribute('aria-pressed',String(!!opt.invert))
  queueView()
 }
}
