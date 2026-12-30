// Temporary picking plans use physical nm, stored centers and endpoints use voxel XYZ.
const PickTools=(()=>{
 const G=typeof module==="undefined"?LabGeometry:require("./14-geometry.js")
 function axis(p,normal,s,options,dims){
  const {reverse,offset,length}=options
  if(!Number.isFinite(offset)||!(length>0&&Number.isFinite(length))||Math.hypot(...normal)<1e-9)throw Error('Check surface normal, offset and axis length.')
  const unit=G.unit(normal).map((x,k)=>(reverse?-x:x)/s[k])
  const center=G.plus(p,unit,offset),tail=G.plus(center,unit,-length/2),head=G.plus(center,unit,length/2)
  if([center,tail,head].some(q=>q.some((v,i)=>!Number.isFinite(v)||v<0||v>dims[i]-1)))return null
  return {center,tail,head,qc:'Uncertain'}
 }
 // Keep faces near the cursor. Cache the physical bounds separately from the mesh.
 const bounds=new WeakMap()
 function near(m,p,s,options,dims,nearest){
  const point=p.map((x,i)=>x*s[i]),max=options.distance
  if(!Number.isFinite(max)||max<0)throw Error('Enter a non-negative search distance.')
  if(!bounds.has(m)){
   const a=new Float64Array(m.faces.length*6)
   m.faces.forEach((f,i)=>{
    for(let j=0;j<3;j++){
     const x=f.map(k=>m.vertices[k][j])
     a[6*i+j]=Math.min(...x);a[6*i+j+3]=Math.max(...x)
    }
   })
   bounds.set(m,a)
  }
  const a=bounds.get(m)
  let best,conflict=false
  for(let i=0;i<m.faces.length;i++){
   let dist=0
   for(let k=0;k<3;k++)dist+=Math.max(0,a[6*i+k]-point[k],point[k]-a[6*i+3+k])**2
   if(dist>Math.min(max,(best?.distance??max)+.25)**2)continue
   const v=m.faces[i].map(j=>m.vertices[j])
   if(Math.hypot(...G.cross(G.sub(v[1],v[0]),G.sub(v[2],v[0])))<1e-9)continue
   const n=nearest(point,v,[[0,1,2]],[1,1,1])
   if(n.distance>max)continue
   if(!best||n.distance<best.distance-.25)conflict=false
   else if(Math.abs(n.distance-best.distance)<=.25&&G.dot(n.unit,best.unit)<.5)conflict=true
   if(!best||n.distance<best.distance)best=n
  }
  if(!best)throw Error('No surface in range. Adjust distance or pick closer.')
  const out=axis(p,best.unit,s,options,dims)
  if(!out)throw Error('Axis extends outside the volume.')
  return {...out,axisSource:m.uid,distanceNm:best.distance,ambiguous:conflict,source_type:'surface'}
 }
 function sample(m,s,opt,dims,step){
  if(!(step>0&&Number.isFinite(step)))throw Error('Enter positive spacing.')
  const bins=new Map(),out=[]
  for(const f of m.faces){
   const [a,b,c]=f.map(i=>m.vertices[i]),n=G.cross(G.sub(b,a),G.sub(c,a))
   if(Math.hypot(...n)<1e-9)continue
   const mid=a.map((v,k)=>(v+b[k]+c[k])/3/s[k]),pick=axis(mid,n,s,opt,dims)
   if(!pick)continue
   const p=pick.center.map((v,k)=>v*s[k]),q=p.map(v=>Math.floor(v/step))
   let overlap=false
   for(let i=-1;i<=1&&!overlap;i++)for(let j=-1;j<=1&&!overlap;j++)for(let k=-1;k<=1&&!overlap;k++)
    overlap=bins.get([q[0]+i,q[1]+j,q[2]+k].join(','))?.some(r=>G.dot(G.sub(p,r),G.sub(p,r))<step*step)
   if(overlap)continue
   const key=q.join(',')
   if(!bins.has(key))bins.set(key,[])
   bins.get(key).push(p)
   out.push({...pick,axisSource:m.uid,source_type:'surface'})
   if(out.length>20000)throw Error('Increase spacing to stay below 20,000 picks.')
  }
  return out
 }
 function preview(o,spacing,step,path,resample){
  const traces=[];let count=0
  for(let i=0;i<o.items.length;i++)if(o.items[i].length>1){
   const samples=resample(path(o,i),spacing,step).samples
   count+=samples.length
   if(count>50000)throw Error('Increase spacing to stay below 50,000 picks.')
   traces.push(samples.map(v=>v.point))
  }
  return {traces,count}
 }
 return {near,axis,sample,preview}
})()
if(typeof module!=='undefined')module.exports=PickTools
