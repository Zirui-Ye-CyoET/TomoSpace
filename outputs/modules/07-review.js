// Only previews change selection. Edits are explicit, undoable and tied to a revision.
function selectCandidates(indices){
  annCancel();
  adding=drawingModel=objectSelected=false;
  modSelection=new Set(indices.map(i=>obj.items[i]));
  instance=indices[0]??-1;
  modAnchor=obj.items[instance];
  modVertex=null;
  modUpdate();
}

function reviewCriteria(){
  const score=!!$('#qcScore').value,mask=!!$('#qcMask').value;
  $('#qcFloor').closest('label').hidden=!score;
  $('#qcOutside').closest('label').hidden=!mask;
  $('#qcAligned').closest('label').hidden=!score&&!mask;
  for(const id of ['qcScore','qcMask']){
   const menu=$('#'+id);
   menu.disabled=!menu.maps?.length;
   if(menu.options.length===1)menu.options[0].textContent='No linked '+id.slice(2).toLowerCase();
  }
}
function refreshReviewMaps(){
  const target=sourceGrid(currentTomo);
  const links=target?.auxiliary||[];
  for(const kind of ['Score','Mask']){
    const menu=$('#qc'+kind);
    const next=links.filter(a=>a.kind===kind);
    if(menu.maps && menu.owner===currentTomo && next.length===menu.maps.length && next.every((a,i)=>menu.maps[i]===a))continue;
    menu.owner=currentTomo;
    menu.maps=next;
    menu.replaceChildren(new Option('Off',''),...next.map((a,i)=>{
      const o=new Option(a.name+(a.relative?' · grid mismatch':''),String(i));
      o.disabled=!!a.relative;return o;
    }));
    $('#qcAligned').checked=false;
    appState.review?.cancel();
  }
  reviewCriteria();
}

async function mapValues(entry,points,source,signal){
  const input=entry instanceof Blob?{file:entry}:entry;
  const h=await compareHeader(input);
  const origin=source.origin || (source.header&&Science.origin(source.header,source.le,source.order,source.spacing));
  const ok=(a,b,tol)=>a?.length===3&&b?.length===3&&a.every((v,i)=>Number.isFinite(v)&&Math.abs(v-b[i])<=tol);
  if(!ok(h.shape,source.shape,0)||!ok(h.origin,origin,1e-4)||
    !ok(h.spacing,source.spacing,.001)||!h.spacing.every(v=>v>0))throw Error('Map grid mismatch. Check dimensions, spacing and origin.');
  const xyz=points.map(p=>p.map(Math.round));
  if(xyz.some(p=>p.some((v,i)=>!Number.isSafeInteger(v)||v<0||v>=source.shape[i])))throw Error('Point outside map.');
  const values=new Float32Array(points.length);
  if(input.index!=null){
    const api=new VolumeAPI(local.key,directoryKey);
    for(let i=0;i<xyz.length;i+=8192){
      const part=xyz.slice(i,i+8192);
      const res=await api.request('/stream/points',{index:input.index,stamp:input.stamp,xyz:part,shape:h.shape},signal);
      const batch=new Float32Array(await res.arrayBuffer());
      if(batch.length!==part.length)throw Error('Incomplete map response.');
      values.set(batch,i);
    }
  }else{
    // Bounded local range reads, coalesced by byte offset.
    const file=await middleFile(input,signal);
    const header=new DataView(await file.slice(0,1024).arrayBuffer());
    const {offset,stride,bytes,mode,le}=Science.parseHeader(header,file.size);
    const method={0:header.getInt32(152,le)===1146047817&&!(header.getInt32(156,le)&1)?'getUint8':'getInt8',1:'getInt16',2:'getFloat32',6:'getUint16',12:'getFloat16'}[mode];
    if(!DataView.prototype[method])throw Error('Use the workstation for this map type.');
    const offsets=xyz.map((p,i)=>[offset+bytes*p.reduce((n,x,j)=>n+x*stride[j],0),i]).sort((a,b)=>a[0]-b[0]);
    let start=-1,block;
    for(const [at,index] of offsets){
      signal.throwIfAborted();
      if(!block||at+bytes>start+block.byteLength){
        start=at;block=new DataView(await file.slice(start,start+65536).arrayBuffer());
      }
      values[index]=block[method](at-start,le);
    }
  }
  if(!values.every(Number.isFinite))throw Error('Non-finite values at particle centers. Check map.');
  return values;
}

(()=>{
  const panel=$('#particleReview'),result=$('#qcResult');
  const map=kind=>{const el=$('#qc'+kind);return el.value===''?null:el.maps[+el.value]};
  const state=appState.review={
    cancel(message=''){
      state.task?.abort();state.task=null;state.preview=null;
      $('#qcRemove').disabled=$('#qcReject').disabled=true;
      result.textContent=message;
    },
    valid(p){
      return p && p.owner===obj && p.vol===volume && p.tomo===currentTomo && p.rev===modelRevision &&
        p.crop===String(viewBox()) && p.idsRef===obj.items && p.size===obj.items.length && !obj.locked && obj.shown && p.spacing===String(metric()) &&
        p.maps.every(a=>!a||sourceGrid(currentTomo)?.auxiliary?.includes(a));
    }
  };
  panel.oninput=e=>{
    if(e.target.matches('#qcScore,#qcMask'))$('#qcAligned').checked=false;
    reviewCriteria();
    state.cancel('Preview again after changing criteria.');
  };
  panel.ontoggle=()=>{if(panel.open)refreshReviewMaps()};
  $('#qcClear').onclick=()=>{state.cancel();if(obj?.type===0)selectCandidates([])};
  $('#qcPreview').onclick=async()=>{
    state.cancel();
    const ctrl=state.task=new AbortController();
    try{
      if(!obj||obj.type!==0||!obj.shown||obj.locked||!obj.items.length)throw Error('Choose an editable particle object.');
      const radius=$('#qcRadius').valueAsNumber, threshold=$('#qcFloor').valueAsNumber, outside=$('#qcOutside').valueAsNumber;
      const score=map('Score'),mask=map('Mask');
      if(!Number.isFinite(radius)||radius<0||(score&&!Number.isFinite(threshold))||(mask&&!Number.isFinite(outside)))throw Error('Check numeric criteria.');
      if(!score&&!mask&&!radius)throw Error('Choose a map or set a duplicate radius.');
      if(score||mask){
        if(!$('#qcAligned').checked)throw Error('Check alignment in Compare first.');
        if(!volume||!currentTomo||currentTomo!==sourceGrid(currentTomo)||currentTomo?.variant||resampledGrid(currentTomo)||volume.offsetXYZ?.some(Boolean))throw Error('Switch to the original, unbinned grid.');
      }
      const p={idsRef:obj.items,size:obj.items.length,owner:obj,vol:volume,tomo:currentTomo,rev:modelRevision,crop:String(viewBox()),spacing:String(metric()),maps:[score,mask]};
      const ids=obj.items.flatMap(([pt],i)=>inCrop(pt)?[i]:[]);
      if(!ids.length)throw Error('No particles in crop.');
      const pts=ids.map(i=>obj.items[i][0].slice());
      result.textContent='Checking '+pts.length+' centers…';
      const sample=async a=>a?mapValues(await openAuxiliary(a),pts,p.vol,ctrl.signal):null;
      const [scores,masks]=await Promise.all([sample(score),sample(mask)]);
      if(state.task!==ctrl)return;
      if(!state.valid(p))throw Error('Data changed. Preview again.');
      const keep=[],bad=[];
      ids.forEach((id,i)=>{
        if((scores&&scores[i]<threshold)||(masks&&masks[i]<=outside))bad.push(id);
        else keep.push(i);
      });
      const duplicates=radius?ModelAnalysis.conflicts(keep.map(i=>pts[i]),annSpacing(),radius,scores&&keep.map(i=>scores[i])):new Set();
      for(const i of duplicates)bad.push(ids[keep[i]]);
      p.ids=bad.sort((a,b)=>a-b);
      selectCandidates(bad);
      state.preview=p;
      $('#qcRemove').disabled=$('#qcReject').disabled=!bad.length;
      result.textContent=bad.length+' / '+ids.length+' selected · '+duplicates.size+' duplicates';
    }catch(e){if(state.task===ctrl)state.cancel(e.message)}
  };
  function apply(remove){
    const p=state.preview;
    if(!state.valid(p)||!p.ids.length||modSelection.size!==p.ids.length||!p.ids.every(i=>modSelection.has(obj.items[i])))
      return state.cancel('Selection or model changed. Preview again.');
    if(remove&&!confirm('Delete '+p.ids.length+' selected particles from this object?'))return;
    modRemember();
    if(remove){
      removeEntries(p.ids.map(i=>({o:obj,i})));
      modChoose(obj,-1,false);
    }else{
      const recs=Runtime.identify(obj).records;
      for(const i of p.ids)recs[i].qc='Rejected';
      modUpdate();
    }
    state.cancel((remove?'Removed ':'Rejected ')+p.ids.length+' · Ctrl+Z to undo');
  }
  $('#qcRemove').onclick=()=>apply(true);
  $('#qcReject').onclick=()=>apply(false);
})();

(()=>{
  let previous=-1,owner=null;
  function inspect(next){
    if(!obj||obj.type!==1)return;
    const gap=$('#traceGap').valueAsNumber,turn=$('#traceTurn').valueAsNumber;
    if(!(gap>0&&turn>=0&&turn<=180))throw Error('Check turn and gap thresholds.');
    const spacing=annSpacing(), flags=[];
    let length=0;
    obj.items.forEach((line,i)=>{
      const stats=ModelAnalysis.traceStats(line,spacing);
      length+=stats.length;
      if(line.length<2||stats.gap>gap||stats.angle>turn)flags.push({i,...stats});
    });
    if(owner!==obj||!next)previous=-1;
    owner=obj;
    let note=flags.length+' / '+obj.items.length+' flagged · '+length.toFixed(1)+' nm raw';
    if(next&&flags.length){
      const f=flags.find(f=>f.i>previous)||flags[0];previous=f.i;
      modChoose(obj,f.i,false);
      const pt=obj.items[f.i][Math.max(0,f.index)];
      if(pt&&inCrop(pt)){P=pt.map(Math.round);render()}
      note+=' · #'+(f.i+1)+' · '+f.angle.toFixed(1)+'° max · '+f.gap.toFixed(1)+' nm max gap';
    }
    $('#traceStatus').textContent=note;
  }
  annRun('traceScan',()=>inspect(false));
  annRun('traceNext',()=>inspect(true));
})();
