// Review intensities are in the stack's display coordinates, before clamping.
function reviewCurve(a,b,c,d){return .5*d*((c-a)+d*(a+c-2*b))}
function saveReceipt(folder,file){
 const root=startDirectory(),sep=root.includes('\\')?'\\':'/'
 return 'Saved · '+[root.replace(/[\\/]+$/,''),folder,file].join(sep)
}
function defaultReviewImage(){
 return {black:0,white:255,gamma:1,bright:0,invert:false,high:true,filter:null}
}
function reviewTone(){
 const r=reviewNow()
 if(!r.image){
  r.image=defaultReviewImage()
  const gain=r.imageContrast||1
  r.image.black=127.5-127.5/gain;r.image.white=127.5+127.5/gain
 }
 return r.image
}
const imageCtl=id=>$('#vi'+id)
let viewBins,viewHistDrag,viewRaw
// Share the exact Navigate controls without sharing the current volume's state.
for(let source=$('#hist');source&&source.id!=='levelNote';source=source.nextElementSibling){
 const el=source.cloneNode(true)
 for(const node of [el,...el.querySelectorAll('[id]')])if(node.id)node.id='vi'+node.id
 for(const label of el.querySelectorAll('label[for]'))label.htmlFor='vi'+label.htmlFor
 $('#viewImage').append(el)
}
function initReviewImage(){
 const t=reviewTone()
 if(t.filter){
  const fields=Object.hasOwn(filterFields,t.filter.mode)?filterFields[t.filter.mode]:null
  if(!fields||fields.some(([,value,min,max],i)=>{
   const n=t.filter[i?'b':'a']
   return !Number.isFinite(n)||n<min||n>max
  }))t.filter=null
  else t.filter.angstrom=false
 }
 viewHistDrag=null
 imageCtl('filterMode').value=t.filter?.mode||'low'
 reviewFilterFields(t.filter)
 imageCtl('filterState').textContent=t.filter?imageCtl('filterMode').selectedOptions[0].text:''
 imageCtl('pngNote').textContent=''
 syncReviewInputs(0,255)
}
function syncReviewInputs(lo,hi){
 const t=reviewTone()
 for(const k of ['black','white','gamma','bright']){
  const slider=imageCtl(k),number=imageCtl(k+'Read')
  if(k==='black'||k==='white'){slider.min=Math.min(0,lo,t.black);slider.max=Math.max(255,hi,t.white)}
  slider.value=t[k]
  if(document.activeElement!==number)number.value=Number(t[k].toPrecision(7))
 }
 imageCtl('invert').checked=t.invert
 imageCtl('pseudoHR').classList.toggle('on',t.high)
 imageCtl('pseudoHR').setAttribute('aria-pressed',t.high)
 imageCtl('pseudoHR').disabled=viewMode===3
 viewXY.style.imageRendering=t.high?'auto':'pixelated'
}
function setReviewTone(patch){
 Object.assign(reviewTone(),patch);touchProject();queueView()
}
function limitReviewValue(k,v){
 const t=reviewTone()
 if(!Number.isFinite(v))return
 if(k==='black')v=Math.min(t.white-.000001,v)
 else if(k==='white')v=Math.max(t.black+.000001,v)
 else v=clamp(v,+imageCtl(k).min,+imageCtl(k).max)
 setReviewTone({[k]:v})
}
for(const k of ['black','white','gamma','bright']){
 const number=imageCtl(k+'Read')
 imageCtl(k).oninput=e=>limitReviewValue(k,e.target.valueAsNumber)
 number.onchange=()=>{limitReviewValue(k,number.valueAsNumber);number.value=reviewTone()[k]}
 number.onkeydown=e=>{if(e.key==='Enter')number.blur()}
}
imageCtl('invert').onchange=e=>setReviewTone({invert:e.target.checked})
imageCtl('pseudoHR').onclick=()=>setReviewTone({high:!reviewTone().high})
imageCtl('resetLevels').onclick=()=>setReviewTone({...defaultReviewImage(),filter:reviewTone().filter})
function reviewQuantile(f){
 const {bins,count,min,max}=viewBins
 let sum=0
 for(let i=0;i<256;i++)if((sum+=bins[i])>=f*count)return min+(max-min)*i/255
 return max
}
imageCtl('autoLevels').onclick=()=>{
 const a=reviewQuantile(.005),b=reviewQuantile(.995)
 if(b>a)setReviewTone({black:a,white:b,gamma:1,bright:0})
}
const viewHist=imageCtl('hist')
function slideReviewMarker(e){
 const {lo,hi}=viewHistDrag||viewBins
 const x=(e.clientX-viewHist.getBoundingClientRect().left)/viewHist.clientWidth
 const v=lo+(hi-lo)*clamp((x*448-12)/424,0,1)
 if(!viewHistDrag){
  const t=reviewTone()
  viewHistDrag={lo,hi,k:Math.abs(v-t.black)<Math.abs(v-t.white)?'black':'white'}
  viewHist.setPointerCapture(e.pointerId)
 }
 limitReviewValue(viewHistDrag.k,v)
}
viewHist.onpointerdown=slideReviewMarker
viewHist.onpointermove=e=>{if(viewHistDrag)slideReviewMarker(e)}
viewHist.onlostpointercapture=()=>{viewHistDrag=null;queueView()}
function reviewPixels(raw,im){
 const t=reviewTone(),w=im.width,h=im.height
 viewRaw=raw
 densityHistogram(raw)
 let values=raw
 if(t.filter){
  values=filterPlane(raw,w,h,t.filter)
  if(['high','band'].includes(t.filter.mode))for(let i=0;i<values.length;i++)values[i]+=127.5
 }
 let min=Infinity,max=-Infinity,count=0
 for(let i=0;i<values.length;i++){
  const v=values[i]
  if(!Number.isFinite(v)||!Number.isFinite(raw[i]))continue
  if(v<min)min=v
  if(v>max)max=v
  count++
 }
 if(!count){min=0;max=255}
 const lo=viewHistDrag?.lo??Math.min(min,t.black),hi=viewHistDrag?.hi??Math.max(max,t.white)
 const bins=new Uint32Array(256),scale=255/(max-min||1)
 viewBins={bins,lo,hi,min,max,count}
 const pixels=im.data,span=t.white-t.black,power=1/t.gamma
 function map(v){
  let f=clamp((v-t.black)/span,0,1)
  if(power!==1)f=Math.pow(f,power)
  return clamp(t.bright+255*(t.invert?1-f:f),0,255)
 }
 for(let i=0,p=0;i<values.length;i++,p+=4){
  const v=values[i],valid=Number.isFinite(v)&&Number.isFinite(raw[i])
  if(valid)bins[Math.round((v-min)*scale)]++
  pixels[p]=pixels[p+1]=pixels[p+2]=valid?map(v):0
  pixels[p+3]=255
 }
 if(t.relative&&count&&max>min){delete t.relative;const a=reviewQuantile(.005),b=reviewQuantile(.995);if(b>a){t.black=a;t.white=b;return reviewPixels(raw,im)}}
 viewXY.getContext('2d').putImageData(im,0,0)
 syncReviewInputs(lo,hi)
 const g=viewHist.getContext('2d'),peak=Math.sqrt(Math.max(1,...bins)),X=v=>12+424*(v-lo)/(hi-lo)
 g.clearRect(0,0,448,166)
 g.fillStyle='#557889'
 for(let i=0;i<256;i++){
  const height=108*Math.sqrt(bins[i])/peak
  g.fillRect(X(min+(max-min)*i/255),124-height,2,height)
 }
 g.beginPath()
 for(let x=0;x<=424;x++){
  const v=map(lo+(hi-lo)*x/424)
  g.fillStyle='rgb('+v+','+v+','+v+')';g.fillRect(12+x,130,1,16);g.lineTo(12+x,123-v*105/255)
 }
 g.strokeStyle='#67dcc6';g.lineWidth=2;g.stroke()
 for(const [value,color] of [[t.black,'#ffb669'],[t.white,'#f6f9ff']]){
  const x=X(value);g.fillStyle=color;g.fillRect(x-1,8,2,144)
  g.beginPath();g.moveTo(x,141);g.lineTo(x-10,160);g.lineTo(x+10,160);g.fill()
 }
 imageCtl('histAxis').firstChild.textContent=+lo.toPrecision(5)
 imageCtl('histAxis').lastChild.textContent=+hi.toPrecision(5)
 imageCtl('autoLevels').disabled=!count||max===min
 viewHist.title='View display intensity · '+count+' pixels · drag black / white'
}
function reviewFilterFields(config){
 const mode=imageCtl('filterMode').value
 imageCtl('filterError').textContent=''
 imageCtl('filterParams').replaceChildren(...filterFields[mode].map(([caption,value,min,max,step],i)=>{
  const label=document.createElement('label'),input=document.createElement('input')
  label.textContent=caption
  Object.assign(input,{type:'number',min,max,step,value:config?.[i?'b':'a']??value})
  label.append(input);return label
 }))
}
imageCtl('filterMode').onchange=()=>reviewFilterFields()
imageCtl('clearFilter').onclick=()=>{imageCtl('filterState').textContent='';setReviewTone({filter:null})}
imageCtl('runFilter').onclick=()=>{
 const mode=imageCtl('filterMode'),inputs=[...imageCtl('filterParams').querySelectorAll('input')]
 if(inputs.some(el=>!Number.isFinite(el.valueAsNumber)||!el.validity.valid))return imageCtl('filterError').textContent='Check filter range and step.'
 const [a,b]=inputs.map(el=>el.valueAsNumber)
 if(mode.value==='band'&&a>=b)return imageCtl('filterError').textContent='Low must be below high.'
 imageCtl('filterState').textContent=mode.selectedOptions[0].text
 imageCtl('filterError').textContent=''
 setReviewTone({filter:{mode:mode.value,a,b}})
}
imageCtl('autoFilter').onclick=()=>{
 const span=reviewQuantile(.95)-reviewQuantile(.05)||1,diffs=[]
 for(let i=1;i<viewRaw.length;i+=Math.max(1,Math.ceil(viewRaw.length/60000))){
  const d=Math.abs(viewRaw[i]-viewRaw[i-1]);if(Number.isFinite(d))diffs.push(d)
 }
 diffs.sort((a,b)=>a-b)
 const noise=clamp((diffs[diffs.length>>1]||0)*3.5/span,0,1)
 const low=.34-.2*noise,high=.025+.035*noise
 const values={low:[low],high:[high],band:[high,low],gaussian:[.4+.9*noise],wiener:[3+2*Math.round(3*noise),25+5*Math.round(13*noise)]}[imageCtl('filterMode').value]
 imageCtl('filterParams').querySelectorAll('input').forEach((el,i)=>el.value=+(Math.round(values[i]/el.step)*el.step).toFixed(4))
 imageCtl('runFilter').click()
}
imageCtl('png').onclick=async()=>{
 const note=imageCtl('pngNote'),fmt=imageCtl('snapFormat').value
 try{
  rvFlush()
  const meta=rvState(tomos[browsing]),c=rvCapture(meta)
  const blob=fmt==='PNG'?await pngWithMeta(c,meta):fmt==='TIFF'?snapshotTIFF(c):await new Promise(resolve=>c.toBlob(resolve,'image/'+fmt.toLowerCase(),.96))
  if(!blob||blob.type!=='image/'+fmt.toLowerCase())throw Error('Format unavailable')
  await saveSnapshot(blob,note,fmt)
 }catch(err){note.textContent=err.message}
}
