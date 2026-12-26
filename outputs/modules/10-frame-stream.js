// Cine operates on the existing source plane LRU. Buffered runs never skip a layer.
const cineAxes=["XY","XZ","YZ"]
const cineKey=(t,mode,pos,fmt)=>[t.index,t.stamp,cineAxes[mode],pos,fmt].join("/")
let cine=null, ahead86=null
async function cineRun(t,mode,positions,fmt,signal,nav=null){
 const stamp=t.stamp,stack=t.stack
 const response=await new window.VolumeAPI(local.key).request('/stream/frames',{index:t.index,stamp,axis:cineAxes[mode],positions,quality:fmt,radius:nav?.radius||0,proj:nav?.proj||'Mean'},signal)
 const reader=response.body.getReader()
 let chunk=new Uint8Array(),start=0
 async function read(n){
  const result=new Uint8Array(n)
  for(let at=0;at<n;){
   if(start===chunk.length){
    const part=await reader.read()
    if(part.done)throw Error('Frame stream interrupted')
    chunk=part.value;start=0
   }
   const len=Math.min(n-at,chunk.length-start)
   result.set(chunk.subarray(start,start+len),at)
   at+=len;start+=len
  }
  return result
 }
 try{
  for(const pos of positions){
   const header=new DataView((await read(8)).buffer)
   const h=header.getUint32(0,true),size=header.getUint32(4,true)
   if(h>8192||size>67108864)throw Error('Invalid frame size')
   const meta=JSON.parse(new TextDecoder().decode(await read(h)))
   const [i,j]=viewPlanes[mode]
   if(meta.pos!==pos||meta.w!==(nav?.shape||stack.shape)[i]||meta.h!==(nav?.shape||stack.shape)[j]||size!==meta.w*meta.h*(fmt==='float'?4:1))throw Error('Unexpected frame grid')
   const raw=await read(size)
   if(signal.aborted||stamp!==t.stamp||stack!==t.stack)return
   if(nav){
    nav.receive(pos,meta,raw)
    continue
   }
   const key=cineKey(t,mode,pos,fmt)
   if(!streamPlanes.has(key)){
    const data=fmt==='float'?new Float32Array(raw.buffer):new Uint8ClampedArray(raw.buffer)
    streamPlanes.set(key,{...meta,data});streamBytes+=size;trimPlanes()
   }
  }
  // Let successful responses finish. Cancelling the final HTTP chunk
  // prevents socket reuse and penalizes a high-latency tunnel.
  if(start!==chunk.length||!(await reader.read()).done)throw Error('Unexpected trailing frame bytes')
 }finally{reader.releaseLock()}
}

