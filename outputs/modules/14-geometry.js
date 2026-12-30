// Physical geometry in XYZ nm. Components use inclusive/exclusive voxel spans.
const LabGeometry=(()=>{
 const plus=(p,q,k=1)=>p.map((x,i)=>x+q[i]*k)
 const sub=(p,q)=>plus(p,q,-1)
 const dot=(p,q)=>p.reduce((a,x,i)=>a+x*q[i],0)
 const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
 const unit=p=>p.map(x=>x/(Math.hypot(...p)||1))
 function pathFrames(samples){
  let previous
  return samples.map(s=>{
   const z=unit(s.tangent),a=previous||[1,0,0]
   let y=cross(z,a)
   if(Math.hypot(...y)<1e-6)y=cross(z,Math.abs(z[1])<.9?[0,1,0]:[0,0,1])
   y=unit(y)
   previous=unit(cross(y,z))
   return [previous,y,z]
  })
 }
 // Merge 6-connected spans across rows and across slab boundaries.
 function components(box,spacing){
  const [[x0,y0,z0],[x1,y1]]=box,w=x1-x0,h=y1-y0,runs=[]
  let prev=[],expected=z0
  function root(a){
   let r=a
   while(r.p!==r)r=r.p
   while(a!==r){const b=a.p;a.p=r;a=b}
   return r
  }
  function connect(row,other,face){
   if(!other)return
   for(let i=0,j=0;i<row.length&&j<other.length;){
    const a=row[i],b=other[j],n=Math.min(a.b,b.b)-Math.max(a.a,b.a)
    if(n>0){
     const u=root(a),v=root(b)
     if(u!==v)v.p=u
     a.area-=2*n*face
    }
    if(a.b<=b.b)i++;else j++
   }
  }
  const [sx,sy,sz]=spacing
  function add(data,z){
   if(z!==expected++||data.length!==w*h)throw Error('Unexpected label slab')
   const now=[]
   for(let j=0;j<h;j++){
    const row=[]
    for(let i=0;i<w;){
     if(!data[j*w+i]){i++;continue}
     const a=i++
     while(i<w&&data[j*w+i])i++
     if(runs.length>=1500000)throw Error('Too many runs. Crop or threshold the label.')
     const r={a:x0+a,b:x0+i,y:j+y0,z,area:2*(sy*sz+(i-a)*sx*(sy+sz))}
     r.p=r;row.push(r);runs.push(r)
    }
    connect(row,now[j-1],sx*sz);connect(row,prev[j],sx*sy)
    now.push(row)
   }
   prev=now
  }
  function finish(){
   const groups=new Map()
   for(const r of runs){
    const k=root(r)
    if(!groups.has(k))groups.set(k,{id:groups.size+1,n:0,area:0,sum:[0,0,0],lo:[Infinity,Infinity,Infinity],hi:[0,0,0]})
    const g=groups.get(k),n=r.b-r.a
    r.id=g.id;g.n+=n;g.area+=r.area
    g.sum=plus(g.sum,[(r.a+r.b-1)/2,r.y,r.z],n)
    g.lo=g.lo.map((v,i)=>Math.min(v,[r.a,r.y,r.z][i]))
    g.hi=g.hi.map((v,i)=>Math.max(v,[r.b,r.y+1,r.z+1][i]))
   }
   for(const r of runs)delete r.p
   const items=[...groups.values()].map(g=>({...g,center:g.sum.map(x=>x/g.n),volume:g.n*sx*sy*sz})).sort((a,b)=>b.n-a.n)
   return {runs,items,box}
  }
  return {add,finish}
 }
 function* slabs([lo,hi]){
  const step=Math.floor(4194304/((hi[0]-lo[0])*(hi[1]-lo[1])))
  if(!(step>0))throw Error('Crop XY to at most 4 megapixels.')
  for(let z=lo[2];z<hi[2];z+=step)yield [[lo[0],lo[1],z],[hi[0],hi[1],Math.min(z+step,hi[2])]]
 }
 function mesh(data,id,spacing){
  const vertices=[],faces=[],ids=new Map(),rows=new Map()
  for(const r of data.runs)if(r.id===id){
   const k=r.z+','+r.y
   if(!rows.has(k))rows.set(k,[])
   rows.get(k).push(r)
  }
  const has=([x,y,z])=>rows.get(z+','+y)?.some(r=>x>=r.a&&x<r.b)
  function vertex(p){
   const key=p.join(',')
   if(!ids.has(key)){ids.set(key,vertices.length);vertices.push(p.map((x,i)=>x*spacing[i]))}
   return ids.get(key)
  }
  const step=(p,i,s)=>p.map((v,k)=>k===i?v+s:v)
  for(const row of rows.values())for(const {a,b,y,z} of row)for(let x=a;x<b;x++){
   const p=[x,y,z]
   for(let i=0;i<3;i++)for(const d of [-1,1]){
    if(has(step(p,i,d)))continue
    if(faces.length>=250000)throw Error('Surface exceeds 250k faces. Crop to a smaller region.')
    const j=(i+1)%3,k=(i+2)%3
    const q=step(step(step(p,i,d*.5),j,-.5),k,-.5)
    const corners=[q,step(q,j,1),step(step(q,j,1),k,1),step(q,k,1)].map(vertex)
    if(d<0)corners.reverse()
    faces.push(corners.slice(0,3),[corners[0],corners[2],corners[3]])
   }
  }
  return {vertices,faces}
 }
 function analyse({vertices:v,faces}){
  const adj=v.map(()=>new Set()),normals=v.map(()=>[0,0,0])
  let area=0
  for(const f of faces){
   const [a,b,c]=f.map(i=>v[i]),n=cross(sub(b,a),sub(c,a))
   area+=Math.hypot(...n)/2
   for(const i of f){
    normals[i]=plus(normals[i],n)
    for(const j of f)if(j!==i)adj[i].add(j)
   }
  }
  const delta=adj.map((a,i)=>[...a].reduce((p,j)=>plus(p,sub(v[j],v[i]),1/a.size),[0,0,0]))
  return {area,normals:normals.map(unit),delta,bend:delta.map(d=>Math.hypot(...d))}
 }
 function simplify(m,step){
  if(!(step>0&&Number.isFinite(step)))throw Error('Choose a positive grid step')
  const vertices=[],faces=[],map=new Map(),seen=new Set()
  const idx=m.vertices.map(p=>{
   const k=p.map(x=>Math.round(x/step)).join(',')
   if(!map.has(k)){map.set(k,vertices.length);vertices.push(p)}
   return map.get(k)
  })
  for(const face of m.faces){
   const f=face.map(i=>idx[i]),k=f.slice().sort((a,b)=>a-b).join(',')
   if(new Set(f).size===3&&!seen.has(k)){faces.push(f);seen.add(k)}
  }
  if(!faces.length)throw Error('Grid step too large')
  return {vertices,faces}
 }
 return {plus,sub,dot,cross,unit,pathFrames,components,slabs,mesh,analyse,simplify}
})()
if(typeof module!=='undefined')module.exports=LabGeometry
