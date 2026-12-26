// Pure geometry in physical units. No renderer, project or selection state.
const ModelAnalysis = (() => {
  function nearby(points, spacing, radius, visit) {
    if (!(radius > 0 && Number.isFinite(radius))) throw Error('Invalid distance');
    const buckets=new Map();
    if(!spacing.every(x=>x>0&&Number.isFinite(x)))throw Error("Check voxel spacing.");
    points.forEach((p,i)=>{
      const c=p.map((x,k)=>Math.floor(x*spacing[k]/radius));
      if(!c.every(Number.isSafeInteger))throw Error("Invalid position or distance.");
      for(let x=c[0]-1;x<=c[0]+1;x++)
        for(let y=c[1]-1;y<=c[1]+1;y++)
          for(let z=c[2]-1;z<=c[2]+1;z++){
            const list=buckets.get(x+','+y+','+z);
            if(list)for(const j of list)if(Math.hypot(...p.map((v,k)=>(v-points[j][k])*spacing[k]))<=radius) visit(i,j);
          }
      const key=c.join(',');
      if(!buckets.has(key))buckets.set(key,[]);
      buckets.get(key).push(i);
    });
  }
  function groups(points, spacing, radius) {
    const parent=points.map((_,i)=>i);
    function find(i){
      while(i!==parent[i])i=parent[i]=parent[parent[i]];
      return i;
    }
    nearby(points,spacing,radius,(a,b)=>{parent[find(a)]=find(b)});
    const groups=new Map();
    parent.forEach((_,i)=>{
      const root=find(i);
      if(!groups.has(root))groups.set(root,[]);
      groups.get(root).push(i);
    });
    return [...groups.values()];
  }
  function conflicts(points,spacing,radius,scores){
    const neighbors=points.map(()=>[]);
    let pairs=0;
    nearby(points,spacing,radius,(i,j)=>{
      if(++pairs>1000000)throw Error('Too many pairs. Reduce the search radius.');
      neighbors[i].push(j); neighbors[j].push(i);
    });
    const rejected=new Set();
    const rank=points.map((_,i)=>i);
    if(scores)rank.sort((a,b)=>scores[b]-scores[a]||a-b);
    for(const i of rank)if(!rejected.has(i))for(const j of neighbors[i])rejected.add(j);
    return rejected;
  }
  function traceStats(path,spacing){
    const delta=path.slice(1).map((p,i)=>p.map((v,k)=>(v-path[i][k])*spacing[k]));
    const lengths=delta.map(d=>Math.hypot(...d));
    let angle=0,index=-1;
    for(let i=1;i<delta.length;i++){
      const denom=lengths[i]*lengths[i-1];
      const dot=delta[i].reduce((n,x,j)=>n+x*delta[i-1][j],0);
      const turn=denom?Math.acos(Math.max(-1,Math.min(1,dot/denom)))*180/Math.PI:180;
      if(turn>angle){angle=turn;index=i}
    }
    return {angle,index,length:lengths.reduce((a,b)=>a+b,0),gap:lengths.reduce((a,b)=>Math.max(a,b),0)};
  }
  function surfaceArea(rows,faces,spacing){
    const pts=rows.flat();
    return faces.reduce((area,[i,j,k])=>{
      const diff=n=>pts[n].map((x,a)=>(x-pts[i][a])*spacing[a]);
      const u=diff(j),v=diff(k);
      return area+Math.hypot(...[0,1,2].map(a=>u[a]*v[(a+1)%3]-u[(a+1)%3]*v[a]))/2;
    },0);
  }
  function* sections(rows){
    yield rows[0];
    for(let i=1;i<rows.length;i++){
      const prev=rows[i-1],next=rows[i],dz=Math.round(next[0][2])-Math.round(prev[0][2]);
      if(dz<=0||prev.length!==next.length)throw Error('Match contour vertices and use separate Z sections.');
      for(let z=1;z<dz;z++)yield prev.map((p,j)=>p.map((x,k)=>x+(next[j][k]-x)*z/dz));
      yield next;
    }
  }
  // 6-connected labels. The scratch queue never exceeds the crop size.
  function islands(mask,[w,h,d],minimum,largest) {
    if(mask.length!==w*h*d||mask.length>16777216)throw Error('Use a crop up to 16 Mvox.');
    const pending=new Uint32Array(mask.length), out=new Uint8Array(mask.length);
    let max=0;
    const winner=largest?new Uint32Array(mask.length):null;
    mask=mask.slice();
    for(let start=0;start<mask.length;start++){
      if(mask[start]!==1)continue;
      let size=0;
      const push=i=>{if(mask[i]===1){mask[i]=2;pending[size++]=i}};
      push(start);
      for(let n=0;n<size;n++){
        const p=pending[n],x=p%w,y=Math.floor(p/w)%h;
        if(x)push(p-1);
        if(x<w-1)push(p+1);
        if(y)push(p-w);
        if(y<h-1)push(p+w);
        push(p-w*h);push(p+w*h);
      }
      if(largest){
        if(size>max){
          winner.set(pending.subarray(0,size));
          max=size;
        }
      }else if(size>=minimum){
        for(let i=0;i<size;i++)out[pending[i]]=1;
      }
    }
    if(largest&&max){
      for(let i=0;i<max;i++)out[winner[i]]=1;
    }
    return out;
  }
  return {groups,conflicts,traceStats,surfaceArea,sections,islands};
})();
