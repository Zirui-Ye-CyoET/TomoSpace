// XYZ in angstroms. A point is an array and its identity is independent of its position.
if(typeof importScripts==='function' && typeof ScientificIO==='undefined')importScripts('02-scientific-io.js');
const Geometry=((io)=>{
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const unit=a=>{const d=Math.hypot(...a);return d>1e-12?a.map(x=>x/d):null};
  const check=p=>{if(p?.length!==3||!p.every(Number.isFinite))throw Error('Invalid XYZ')};
  function buildSpatialIndex(points,cell,leaf=false){
    if(!(cell>0&&Number.isFinite(cell)))throw Error('Invalid cell size');
    const buckets=new Map();
    points.forEach((p,i)=>{
      check(p);
      if(leaf&&points.length<=256)return;
      const key=p.map(x=>Math.floor(x/cell)).join();
      if(!buckets.has(key))buckets.set(key,[]);
      buckets.get(key).push(i);
    });
    return {points,cell,buckets};
  }
  function search({points,cell,buckets},p,r,k,skip){
    check(p);
    const hits=[],r2=r*r;
    function visit(i){
      if(i===skip)return;
      const q=points[i],d=(q[0]-p[0])**2+(q[1]-p[1])**2+(q[2]-p[2])**2;
      if(d<=r2)hits.push({index:i,distance:Math.sqrt(d)});
    }
    // A bounded leaf scan avoids string buckets for small per-tomogram sets.
    if(points.length<=256&&k<=32){
      const order=[],dist=[];
      for(let i=0;i<points.length;i++){
        if(i===skip)continue;
        const q=points[i],d=(p[0]-q[0])**2+(p[1]-q[1])**2+(p[2]-q[2])**2;
        if(d>=dist[k-1])continue;
        let j=Math.min(dist.length,k-1);
        while(j&&dist[j-1]>d){dist[j]=dist[j-1];order[j]=order[j-1];j--}
        order[j]=i;dist[j]=d;
      }
      return order.map((index,i)=>({index,distance:Math.sqrt(dist[i])}));
    }
    if(points.length<=256){
      for(let i=0;i<points.length;i++)visit(i);
      return hits.sort((a,b)=>a.distance-b.distance||a.index-b.index).slice(0,k);
    }
    const c=p.map(x=>Math.floor(x/cell));
    const edge=Math.min(...c.map((x,i)=>Math.min(p[i]-x*cell,(x+1)*cell-p[i])));
    for(let s=0;;s++){
      // Bound empty-cell traversal in sparse or highly anisotropic volumes.
      if((2*s+1)**3>Math.max(30,points.length*2)){
        hits.length=0;
        for(let i=0;i<points.length;i++)visit(i);
        break;
      }
      for(let a=-s;a<=s;a++)for(let b=-s;b<=s;b++)for(let d=-s;d<=s;d++){
        if(Math.max(Math.abs(a),Math.abs(b),Math.abs(d))!==s)continue;
        const list=buckets.get((c[0]+a)+','+(c[1]+b)+','+(c[2]+d));
        if(list)list.forEach(visit);
      }
      const bound=s*cell+edge;
      if(bound>r)break;
      if(hits.length>=k&&hits.filter(h=>h.distance<bound).length>=k)break;
    }
    return hits.sort((a,b)=>a.distance-b.distance||a.index-b.index).slice(0,k);
  }
  function queryRadius(idx,p,r,skip=-1){
    if(!Number.isFinite(r)||r<0)throw Error('Invalid radius');
    return search(idx,p,r,Infinity,skip);
  }
  function queryKNearest(idx,p,k,skip=-1){
    if(!Number.isInteger(k)||k<1)throw Error('Invalid neighbor count');
    return search(idx,p,Infinity,k,skip);
  }
  const key=r=>String(r.uid??r.id??r.particle_uid??r.point.join());
  const groups=(rows,scope)=>{
    const m=new Map();
    rows.forEach((r,i)=>{
      const g=scope?JSON.stringify([r.tomo,r[scope]??key(r)]):r.tomo;
      if(!m.has(g))m.set(g,[]);
      m.get(g).push(i);
    });
    return m.values();
  };
  const numeric=x=>x==null||x===''||!Number.isFinite(+x)?-Infinity:+x;
  const scores=r=>[numeric(r.score??r._rlnMaxValueProbDistribution),numeric(r.logLike??r._rlnLogLikeliContribution),Number(!!(r.imported||r.starId))];
  function deduplicateByDistance(rows,d,priority=scores){
    if(!Number.isFinite(d)||d<0)throw Error('Invalid minimum distance');
    const keep=rows.map(()=>true);
    if(!d)return keep;
    const ranks=rows.map(r=>priority===scores?scores(r):[].concat(priority(r)).map(numeric)),ids=rows.map(key);
    for(const indexes of groups(rows)){
      const idx=buildSpatialIndex(indexes.map(i=>rows[i].point),d,true);
      const order=indexes.map((_,i)=>i).sort((a,b)=>{
        const i=indexes[a],j=indexes[b];
        for(let n=0;n<ranks[i].length;n++)if(ranks[i][n]!==ranks[j][n])return ranks[j][n]-ranks[i][n];
        return ids[i]<ids[j]?-1:ids[i]>ids[j]?1:0;
      });
      for(const a of order)if(keep[indexes[a]])
        for(const h of queryRadius(idx,idx.points[a],d,a))if(h.distance<d)keep[indexes[h.index]]=false;
    }
    return keep;
  }
  function computeAxisVectors(r){
    const frame=r.frame??(r.tail&&r.head?io.relFrame(r,r.spacing||[1,1,1]):(r.rel?.a||r.rel?.b)?(r.rel.a&&r.rel.b?io.combined(r.rel):io.relMatrix(r.rel.a||r.rel.b)):null);
    return frame?{z:unit(frame[2]),x:unit(frame[0])}:null;
  }
  // Jacobi diagonalization of the axial second moment. The spectral gap
  // measures how well the leading unoriented axis is determined.
  function axial(v){
    const m=[0,1,2].map(i=>[0,1,2].map(j=>v.reduce((n,u)=>n+u[i]*u[j],0)/v.length));
    const axes=[[1,0,0],[0,1,0],[0,0,1]];
    for(let pass=0;pass<12;pass++){
      let changed=false;
      for(const [a,b] of [[0,1],[0,2],[1,2]]){
        if(Math.abs(m[a][b])<1e-14)continue;
        changed=true;
        const t=Math.atan2(2*m[a][b],m[a][a]-m[b][b])/2,c=Math.cos(t),s=Math.sin(t);
        const rotate=(x,y,i,j)=>{const u=x[i],w=y[j];x[i]=c*u+s*w;y[j]=c*w-s*u};
        for(let i=0;i<3;i++){rotate(m[a],m[b],i,i);rotate(axes[a],axes[b],i,i)}
        for(const row of m)rotate(row,row,a,b);
      }
      if(!changed)break;
    }
    const [p,q]=[0,1,2].sort((a,b)=>m[b][b]-m[a][a]);
    return [axes[p],m[p][p]-m[q][q]];
  }
  function analyzeNeighborhood(rows,{radiusAngst=300,densityRadius=radiusAngst,k=8,mode='directed',flipThresholdDeg=135,scope='',minNeighbors=4,minConsensus=.7}={}){
    const z=rows.map(r=>computeAxisVectors(r)?.z);
    const result=rows.map(()=>({nnDistAngst:null,neighborCount:0,localDensity:0,angleDevDeg:null,suggestFlip:false,consensus:null,uncertain:true}));
    for(const ids of groups(rows,scope)){
      ids.sort((a,b)=>{const x=key(rows[a]),y=key(rows[b]);return x<y?-1:x>y?1:0});
      const idx=buildSpatialIndex(ids.map(i=>rows[i].point),radiusAngst,true);
      ids.forEach((i,j)=>{
        const p=idx.points[j],near=queryRadius(idx,p,radiusAngst,j),out=result[i];
        const neighbors=k?queryKNearest(idx,p,k,j):near;
        out.nnDistAngst=(neighbors[0]||queryKNearest(idx,p,1,j)[0])?.distance??null;
        out.neighborCount=densityRadius===radiusAngst?near.length:queryRadius(idx,p,densityRadius,j).length;
        out.localDensity=out.neighborCount/(4*Math.PI/3*(densityRadius/1e4)**3);
        if(!z[i])return;
        const v=[],sum=[0,0,0];
        for(const h of neighbors){
          const axis=z[ids[h.index]];
          if(!axis)continue;
          v.push(axis);
          for(let a=0;a<3;a++)sum[a]+=axis[a];
        }
        if(!v.length)return;
        const len=Math.sqrt(dot(sum,sum));
        const [ref,confidence]=mode==='axial'?axial(v):[len>1e-12?[sum[0]/len,sum[1]/len,sum[2]/len]:null,len/v.length];
        out.consensus=confidence;
        if(!ref||confidence<1e-10)return;
        const c=dot(z[i],ref);
        out.angleDevDeg=Math.acos(Math.max(-1,Math.min(1,mode==='axial'?Math.abs(c):c)))*180/Math.PI;
        out.uncertain=v.length<minNeighbors||confidence<minConsensus;
        out.suggestFlip=!out.uncertain&&mode==='directed'&&out.angleDevDeg>flipThresholdDeg;
      });
    }
    return result;
  }
  function preview(rows,opts){
    const rank=opts.priority==='imported'?r=>[Number(!!r.imported),...scores(r)]:opts.priority==='stable'?()=>0:scores;
    const keep=deduplicateByDistance(rows,opts.minDist||0,rank);
    const metrics=analyzeNeighborhood(rows,opts);
    metrics.forEach((v,i)=>v.duplicate=!keep[i]);
    return metrics;
  }
  return {buildSpatialIndex,queryRadius,queryKNearest,deduplicateByDistance,computeAxisVectors,analyzeNeighborhood,preview};
})(typeof module==='object'?require('./02-scientific-io.js'):ScientificIO);
if(typeof module==='object')module.exports=Geometry;
if(typeof importScripts==='function')self.onmessage=({data})=>{
  try{self.postMessage({metrics:Geometry.preview(data.rows,data.options)})}
  catch(e){self.postMessage({error:e.message})}
};
