// A preview owns a revision, an original grid and an ordered list of record references.
const CleaningPro=(()=>{
  const el=k=>document.getElementById('cp'+k),panel=$('#cleanPro');
  let owner,rev,session,serial=0,timer,work,request,tints=new WeakMap(),metricsCache,maskCache,linkList=[];
  const sets=()=>ParticleStyle.sets().filter(o=>!o.locked);
  const links=()=>sourceGrid(currentTomo)?.auxiliary?.filter(a=>a.kind==='Mask')||[];
  const message=text=>el('Stats').textContent=text;
  const original=()=>relInfo(currentTomo).spacing;
  const gridKey=()=>JSON.stringify([original(),currentTomo?.stamp,currentTomo?.variant?.inverse]);
  let calibration;
  function criteria(){
    const knn=el('Search').value==='knn',directed=el('Mode').value==='directed',kind=el('Kind').value;
    for(const [key,visible] of Object.entries({K:knn,Radius:!knn,FlipDeg:directed,
      Side:['near','range'].includes(kind),Low:kind==='range',High:kind==='range'})){
      el(key).closest('label').hidden=!visible;
    }
    el('Flip').hidden=!directed;
  }
  criteria();
  function options(){
    const data={};
    for(const x of panel.querySelectorAll('input[id],select[id]')){
      if(!x.id.startsWith('cp')||x.id==='cpMap'||x.id==='cpRecipe')continue;
      const group={cpDist:'Dedup',cpAngle:'Orient',cpLow:'Mask',cpHigh:'Mask',cpMargin:'Mask',cpMin:'Meta',cpMax:'Meta',cpScore:'Meta',cpLog:'Meta'}[x.id];
      if(x.type==='number'&&(!x.validity.valid||x.value==='')&&
         (x.closest('label')?.hidden||group&&!el(group).checked)){
        data[x.id.slice(2)]=x.defaultValue===''?null:Number(x.defaultValue);
        continue;
      }
      if(x.type==='number'&&!x.validity.valid)throw Error('Check '+x.parentNode.textContent.trim());
      data[x.id.slice(2)]=x.type==='checkbox'?x.checked:x.type==='number'?x.value===''?null:x.valueAsNumber:x.value;
    }
    data.classes=[...el('Classes').querySelectorAll('input:checked')].map(x=>+x.value);
    return data;
  }
  function describe(){
    const spacing=original();
    if(!spacing.every(x=>x>0&&Number.isFinite(x)))throw Error('Set voxel sizes first.');
    const rows=[],refs=[];
    for(const o of sets())Runtime.identify(o).records.forEach((r,i)=>{
      if(r.excluded||!o.items[i]?.[0])return;
      const [record,xyz]=onSource(currentTomo,r,o.items[i][0]);
      const meta=ParticleStyle.metadata(o,r);
      const frame=record.tail?ScientificIO.relFrame(record,spacing):undefined;
      const uid=meta.imported?JSON.stringify([meta.tomo,meta.id,r.starId,r.starIndex]):r.uid;
      rows.push({...meta,uid,object:o.uid,tube:r.tubeId==null?null:JSON.stringify([r.starId||o.uid,r.tubeId]),
        frame,rel:record.rel,xyz,point:xyz.map((x,j)=>x*spacing[j]),tomo:sourceGrid(currentTomo).name});
      refs.push({o,r,i});
    });
    return {spacing,refs,rows};
  }
  function controls(){
    const prev=new Map([...el('Classes').querySelectorAll('input')].map(x=>[+x.value,x.checked]));
    const classes=new Set(),excluded=[];
    for(const o of sets())for(const r of Runtime.identify(o).records){
      classes.add(ParticleStyle.metadata(o,r).cls);
      if(r.excluded)excluded.push(r);
    }
    el('Classes').replaceChildren(...[...classes].sort((a,b)=>a-b).map(c=>{
      const label=document.createElement('label'),x=document.createElement('input');
      x.type='checkbox';x.value=c;x.checked=owner!==currentTomo||prev.get(c)!==false;
      label.append(x,'Class '+c);return label;
    }));
    el('Excluded').textContent='EXCLUDED · '+excluded.length;
    el('Reasons').textContent=excluded.slice(0,80).map(r=>r.uid+' · '+r.excluded.join(', ')).join(' | ');
    el('Restore').disabled=!excluded.length;
    globalThis.refreshCleanLog?.();
    const prior=linkList[el('Map').value];
    linkList=links();
    el('Map').replaceChildren(...linkList.map((a,i)=>{
      const op=new Option(a.name+(a.relative?' · calibrate in Segment':''),String(i));
      op.disabled=!!a.relative;return op;
    }));
    el('Map').selectedIndex=linkList.includes(prior)&&!prior.relative?linkList.indexOf(prior):linkList.findIndex(a=>!a.relative);
    el('Calibration').textContent=el('Map').selectedIndex<0?'Load and calibrate a mask in Segment.':'Signed voxel-center distance · inside negative';
  }
  const review=$('#boundaryReview'),list=$('#boundaryList')
  let reviewing=false,decisions=new Map(),undo=[],cursor=0
  function updateBoundary(s){
    const outside=s.outside.length,unknown=s.results.filter(r=>r.inside_mask===null).length
    const rest=s.boundary.filter(i=>!decisions.has(i)).length
    $('#boundaryCounts').textContent='Inside '+(s.rows.length-outside-s.boundary.length-unknown)+' · Review '+rest+'/'+s.boundary.length+' · Outside '+outside+' · Unknown '+unknown
    $('#outsideBlock').disabled=$('#outsideSelect').disabled=!outside
    $('#boundaryStart').disabled=!s.boundary.length
    if(!reviewing)return
    list.replaceChildren(...s.boundary.map(i=>new Option((decisions.get(i)||'Review')+' · '+s.rows[i].id+' · '+s.results[i].dist_to_mask_A.toFixed(1)+' Å')))
    list.selectedIndex=cursor
    const i=s.boundary[cursor],r=s.refs[i]
    $('#boundaryInfo').textContent=(cursor+1)+' / '+s.boundary.length+' · '+r.o.name+' · Score '+(s.rows[i].score??'—')
    modChoose(r.o,r.i,true)
  }
  function decide(choice){
    const s=current()
    if(!s||!reviewing)return
    const i=s.boundary[cursor]
    if(choice==='undo'){
      const last=undo.pop()
      if(!last)return
      cursor=last.cursor
      if(last.prior)decisions.set(last.i,last.prior);else decisions.delete(last.i)
    }else{
      if(typeof choice==='string'){
        undo.push({i,cursor,prior:decisions.get(i)})
        if(choice==='Skip')decisions.delete(i);else decisions.set(i,choice)
      }
      cursor=(cursor+(choice===-1?-1:1)+s.boundary.length)%s.boundary.length
    }
    for(const j of s.boundary){
      const m=s.results[j],d=decisions.get(j)
      m.reasons=m.reasons.filter(x=>x!=='boundary')
      if(d==='Block')m.reasons.push('boundary')
      m.decision=d||'Review'
      tints.set(s.refs[j].r,m.reasons.length?ParticleInk.tones.exclude:d==='Keep'?ParticleInk.tones.keep:'#FBBF24')
    }
    s.drop=s.results.flatMap((m,j)=>m.reasons.length?[j]:[])
    s.counts.boundary=s.results.filter(x=>x.reasons.includes('boundary')).length
    el('Apply').disabled=!s.drop.length
    message('Keep '+(s.rows.length-s.drop.length)+' / '+s.rows.length+' · Apply to commit')
    updateBoundary(s)
  }
  $('#boundaryStart').onclick=()=>{
    const s=current();if(!s?.boundary.length)return
    reviewing=true;review.hidden=false;cursor=0;updateBoundary(s)
  }
  list.oninput=e=>{e.stopPropagation();cursor=list.selectedIndex;if(current())updateBoundary(current())}
  $('#edgeClose').onclick=()=>{reviewing=false;review.hidden=true}
  for(const [key,action] of Object.entries({Back:-1,Next:1,Block:'Block',Skip:'Skip',Keep:'Keep'}))
    $('#edge'+key).onclick=()=>decide(action)
  globalThis.boundaryReviewKey=e=>{
    if(!reviewing||!current()||e.isComposing||e.altKey||e.metaKey||e.target.matches?.('input,textarea,[contenteditable=true]'))return
    const key=e.key.toLowerCase(),action=(e.ctrlKey&&!e.shiftKey)?(key==='z'?'undo':null):({'1':-1,'2':1,z:'Block',x:'Skip',c:'Keep',escape:'close'})[key]
    if(!action)return
    e.preventDefault();e.stopImmediatePropagation()
    if(action==='close')$('#edgeClose').click();else decide(action)
  }
  $('#outsideSelect').onclick=()=>{
    const s=current();if(!s?.outside.length)return
    const rows=s.outside.map(i=>s.refs[i]).filter(r=>r.o.shown)
    if(!rows.length){message('Show the particle set first.');return}
    modSelection=new Set(rows.map(r=>r.o.items[r.i]))
    modChoose(rows[0].o,rows[0].i,false,null,true)
    message('Selected '+rows.length+' visible outside particles · Delete to remove')
  }
  $('#outsideBlock').onclick=()=>{
    const s=current()
    if(!s?.outside.length||calibration!==gridKey())return
    modRemember()
    for(const j of s.outside)s.refs[j].r.excluded=['mask-outside']
    globalThis.recordCleaning?.(s,s.outside,'exclude')
    modSelection.clear();instance=-1;modUpdate();touchProject()
  }

  function reset(){
    reviewing=false;review.hidden=true;decisions.clear();undo=[]
    $('#outsideBlock').disabled=$('#outsideSelect').disabled=$('#boundaryStart').disabled=true
    $('#boundaryCounts').textContent='Waiting for preview…'

    clearTimeout(timer);serial++;request?.abort();
    if(!panel.open||!modOn){work?.terminate();work=null}
    session=null;tints=new WeakMap();
    for(const id of ['Apply','Flip','CSV'])el(id).disabled=true;
  }
  function refresh(){
    if(!panel.open||!modOn||!obj||obj.type||!currentTomo){
      if(session||timer)reset();
      return;
    }
    const l=links();
    if(owner===currentTomo&&rev===modelRevision&&calibration===gridKey()&&l.length===linkList.length&&l.every((a,i)=>a===linkList[i])&&session)return;
    controls();calibration=gridKey();owner=currentTomo;rev=modelRevision;metricsCache=maskCache=null;schedule();
  }
  function compute(rows,opts,signal){
    return new Promise((resolve,reject)=>{
      const worker=work??=new Worker(new URL('modules/02b-geometry.js',location.href));
      const dispose=()=>{worker.terminate();if(work===worker)work=null};
      const abort=()=>{dispose();reject(signal.reason)};
      const done=()=>{
        signal.removeEventListener('abort',abort);
        worker.onmessage=worker.onerror=null;
      };
      signal.addEventListener('abort',abort,{once:true});
      worker.onmessage=({data})=>{done();data.error?reject(Error(data.error)):resolve(data.metrics)};
      worker.onerror=()=>{done();dispose();reject(Error('Geometry worker unavailable. Use the launcher.'))};
      worker.postMessage({rows,options:opts});
    });
  }
  async function distances(a,rows,spacing,signal){
    if(!a||a.relative)throw Error('Select a calibrated mask in Segment.');
    if(maskCache?.entry===a)return maskCache.values;
    const task=deskTask('3D mask distance');
    task.state='Computing signed EDT';
    try{
      const input=await openAuxiliary(a),source=sourceGrid(currentTomo);
      if(input.index==null||source.index==null)throw Error('Open both volumes through the Linux server browser.');
      const api=new VolumeAPI(local?.key,directoryKey),values=[];
      const sourceStamp=source.stamp||(await api.meta(source.index)).stamp;
      const stamp=input.stamp||(await api.meta(input.index)).stamp;
      for(let i=0;i<rows.length;i+=4096){
        signal.throwIfAborted();
        const res=await api.request('/stream/mask-distance',{source:source.index,sourceStamp,
          index:input.index,stamp,override:a.override,spacing,allowUnknown:true,xyz:rows.slice(i,i+4096).map(x=>x.xyz)},signal);
        values.push(...await res.json());
      }
      signal.throwIfAborted();
      if(values.length!==rows.length)throw Error('Incomplete mask response');
      maskCache={entry:a,values};task.finish();return values;
    }catch(e){task.finish(signal.aborted?'Cancelled':e.message,true);throw e}
  }
  function schedule(){
    criteria();reset();
    if(!panel.open||!modOn)return;
    if(calibration!==gridKey()){calibration=gridKey();metricsCache=maskCache=null}
    message('Preparing preview…');
    const id=serial;
    timer=setTimeout(()=>run(id).catch(e=>{if(serial===id){message(e.message);modPaint()}}),100);
  }
  async function run(id){
    const params=options(),p=params;
    if(p.Mask&&p.Margin==null)throw Error('Enter a mask margin in Å.');
    if(['Dist','Angle','K','Radius','MinN','Cons','FlipDeg','Low','High','DensityR'].some(k=>p[k]==null)||
      (p.Mask&&p.Kind==='range'&&p.Low>p.High)||(p.Meta&&p.Max!=null&&p.Min>p.Max))throw Error('Check thresholds and ranges.');
    const ctrl=request=new AbortController();
    const opts={minDist:p.Dedup?p.Dist:0,priority:p.Priority,scope:p.Scope,mode:p.Mode,
      k:p.Search==='knn'?p.K:0,radiusAngst:p.Radius,densityRadius:p.DensityR,minConsensus:p.Cons,
      minNeighbors:p.MinN,flipThresholdDeg:p.FlipDeg};
    const cacheKey=JSON.stringify(opts);
    const data=metricsCache?.data||describe();
    const {rows,refs,spacing}=data;
    if(!rows.length){message('No active particles.');return}
    if(metricsCache?.key!==cacheKey){
      const metrics=await compute(rows,opts,ctrl.signal);
      if(id!==serial)return;
      metricsCache={key:cacheKey,data,metrics};
    }
    const metrics=metricsCache.metrics;
    const mask=p.Mask?await distances(linkList[el('Map').value],rows,spacing,ctrl.signal):[];
    if(id!==serial||owner!==currentTomo||rev!==modelRevision)return;
    const counts={},flips=[],drop=[];
    const classes=new Set(p.classes);
    const results=rows.map((row,i)=>{
      const m=metrics[i],d=mask[i],reasons=[];
      let unknown=false,boundary=false;
      if(m.duplicate)reasons.push('duplicate');
      if(p.Mask){
        const abs=Math.abs(d.dist_to_mask_A);
        const margin=(p.Margin??0)+(p.Boundary==='radius'?refs[i].o.size*metric()[0]:0)
        if(d.inside_mask===null||!Number.isFinite(margin))unknown=true
        else if(abs<=margin)boundary=true
        else if(p.Kind==='inside'?!d.inside_mask:p.Kind==='outside'?d.inside_mask:
          (p.Side!=='both'&&d.inside_mask!==(p.Side==='inside'))||
          (p.Kind==='near'?abs>180:abs<p.Low||abs>p.High))reasons.push('mask');
      }
      if(p.Meta){
        if(!classes.has(row.cls))reasons.push('class');
        for(const [field,min] of [['score',p.Score],['logLike',p.Log]])if(min!=null){
          if(row[field]==null)unknown=true;else if(row[field]<min)reasons.push(field);
        }
        if((p.Min!=null&&m.localDensity<p.Min)||(p.Max!=null&&m.localDensity>p.Max))reasons.push('density');
      }
      if(p.Orient&&m.uncertain)unknown=true;
      if(p.Orient&&!m.uncertain&&!m.suggestFlip&&m.angleDevDeg>p.Angle)reasons.push('angle');
      if(p.Mask&&(boundary||d.inside_mask===null))reasons.length=0;
      const flip=!boundary&&!unknown&&p.Orient&&m.suggestFlip&&!reasons.length;
      if(flip)flips.push(i);
      if(reasons.length)drop.push(i);
      for(const reason of reasons)counts[reason]=(counts[reason]||0)+1;
      if(p.Orient||p.Meta||p.Dedup||p.Mask)tints.set(refs[i].r,ParticleInk.tones[reasons.length?'exclude':flip?'flip':unknown?'uncertain':'keep']);
      if(boundary&&!reasons.length)tints.set(refs[i].r,'#FBBF24')
      return {...m,...d,reasons,flip,unknown,boundary,decision:boundary?'Review':''};
    });
    const keep=rows.length-drop.length;
    session={...data,results,flips,drop,counts,params,id,mask:p.Mask?linkList[el('Map').value]?.name:null};
    session.boundary=results.flatMap((m,j)=>m.boundary?[j]:[])
    session.outside=results.flatMap((m,j)=>m.inside_mask===false&&!m.boundary?[j]:[])
    if(p.Mask)updateBoundary(session)
    message('Keep '+keep+' / '+rows.length+' ('+(100*keep/rows.length).toFixed(1)+'%) · Flip '+flips.length+
      '\n'+Object.entries(counts).map(([k,v])=>k+' '+v).join(' · '));
    el('Apply').disabled=!drop.length;el('Flip').disabled=!flips.length;el('CSV').disabled=false;
    modPaint();
  }
  function current(){
    return session&&owner===currentTomo&&rev===modelRevision&&panel.open&&modOn&&!annDraft?session:null;
  }
  function apply(flip){
    const s=current();
    if(!s||calibration!==gridKey()){refresh();return}
    const indices=flip?s.flips:s.drop;
    if(!indices.length)return;
    const changes=indices.map(i=>[s.refs[i].r,flip?ScientificIO.flipRecord(s.refs[i].r):{excluded:s.results[i].reasons}]);
    modRemember();
    for(const [r,delta] of changes)Object.assign(r,delta);
    globalThis.recordCleaning?.(s,indices,flip?'flip':'exclude');
    modSelection.clear();instance=-1;modUpdate();touchProject();
  }
  el('Restore').onclick=()=>{
    if(!currentTomo||owner!==currentTomo||rev!==modelRevision)return;
    modRemember();
    globalThis.recordCleaning?.(null,[],"restore");
    for(const o of sets())for(const r of o.records)delete r.excluded;
    modUpdate();touchProject();
  };
  async function save(name,body,type){
    const blob=new Blob([body],{type});
    if(chosen||serverActive())message('Saved · Model/'+await saveLocal(name,blob,'Model'));
    else downloadBlob(name,blob);
  }
  el('CSV').onclick=async()=>{
    const s=current();if(!s)return;
    const lines=['tomo_name,particle_id,class_number,score,source_type,x_A,y_A,z_A,nn_dist_A,local_density,angle_dev_deg,dist_to_mask_A,inside_mask,neighbor_count,status,reasons,boundary_decision'];
    s.rows.forEach((r,i)=>{
      const m=s.results[i];
      lines.push([r.tomo,r.id,r.cls,r.score,r.source,...r.point,m.nnDistAngst,m.localDensity,m.angleDevDeg,m.dist_to_mask_A,m.inside_mask,m.neighborCount,
        m.reasons.length?'exclude':m.flip?'flip':m.unknown?'uncertain':'keep',m.reasons.join('|'),m.decision]
        .map(x=>typeof x==='string'?'"'+x.replaceAll('"','""')+'"':x??'').join(','));
    });
    await save('particle_metrics.csv',lines.join('\r\n')+'\r\n','text/csv').catch(e=>message(e.message));
  };
  el('Undo').onclick=()=>annotationStep(false);
  el('Apply').onclick=()=>apply(false);
  el('Flip').onclick=()=>apply(true);
  panel.addEventListener('input',e=>{if(!e.target.closest('#particleReview,#filCleanPanel'))schedule()});
  panel.ontoggle=()=>{if(panel.open)refresh();else{reset();modPaint()}};
  globalThis.cleanRefresh=refresh;
  globalThis.cleanPalette=()=>current()?tints:null;
  globalThis.cleanTint=r=>current()?tints.get(r):null;
  return {current,save,options,schedule,message,sets};
})();
