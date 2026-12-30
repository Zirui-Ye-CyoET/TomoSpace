(()=>{
  const {sets,save,options,schedule,message}=CleaningPro;
  const download=(name,data)=>save(name,JSON.stringify(data,null,2),'application/json').catch(e=>message(e.message));
  $('#savePreset').onclick=()=>{
    try{download('cleaning_recipe.json',{type:'TomoSpace.Recipe',version:1,parameters:options()})}
    catch(e){message(e.message)}
  };
  $('#loadPreset').onclick=()=>$('#recipeFile').click();
  $('#recipeFile').onchange=async e=>{
    const file=e.target.files[0],owner=currentTomo;
    e.target.value='';
    if(!file)return;
    try{
      if(file.size>100000)throw Error('Preset too large');
      const data=JSON.parse(await file.text());
      if(owner!==currentTomo||data.type!=='TomoSpace.Recipe'||data.version!==1)throw Error('Invalid or outdated recipe');
      const p=data.parameters,edits=[];
      for(const k of Object.keys(options())){
        if(k==='classes'||(!(k in p)&&['Margin','Boundary'].includes(k)))continue;
        const field=$('#cp'+k),copy=field.cloneNode(true),v=p[k];
        if(field.type==='checkbox'){
          if(typeof v!=='boolean')throw Error('Expected toggle: '+k);
          edits.push(()=>field.checked=k==='Mask'?false:v);
        }else{
          copy.value=v??'';
          if((field.type==='number'?v!==null&&(!Number.isFinite(v)||!copy.validity.valid):copy.selectedIndex<0||copy.value!==v))
            throw Error('Invalid '+k);
          edits.push(()=>field.value=copy.value);
        }
      }
      if(!Array.isArray(p.classes)||!p.classes.every(Number.isFinite))throw Error('Invalid classes');
      edits.forEach(edit=>edit());
      for(const x of $('#cpClasses').querySelectorAll('input'))x.checked=p.classes.includes(+x.value);
      schedule();
      $('#cleanLog').textContent=p.Mask?'Preset loaded. Select and enable a local mask.':'Preset loaded. Review before applying.';
    }catch(err){message(err.message)}
  };
  const history=()=>[...new Map(sets().flatMap(o=>o.cleanHistory||[]).map(event=>[event.id,event])).values()]
    .sort((a,b)=>a.time.localeCompare(b.time));
  globalThis.refreshCleanLog=()=>{
    $('#cleanLog').textContent=history().slice(-5).map(h=>h.action+' · '+h.changed+' · '+h.time.slice(0,19)).join('\n');
  };
  globalThis.recordCleaning=(s,indices,action)=>{
    const rows=s?indices.map(i=>s.refs[i]):sets().flatMap(o=>o.records.filter(r=>r.excluded).map(r=>({o,r})));
    const event={id:Runtime.annotationId(),time:new Date().toISOString(),action,changed:rows.length,
      parameters:s?.params,mask:s?.mask,counts:s?.counts,before:s?.rows.length,
      after:s?s.rows.length-(action==='exclude'?rows.length:0):undefined};
    for(const {r} of rows){
      if(action==='flip')r.cleanFlipped=!r.cleanFlipped;
      (r.cleanEvents??=[]).push({id:event.id,action,reasons:r.excluded||[]});
    }
    for(const o of new Set(rows.map(x=>x.o)))(o.cleanHistory??=[]).push(event);
  };
  $('#cpReport').onclick=()=>{
    const rows=sets().flatMap(o=>o.records.map(r=>{
      const meta=ParticleStyle.metadata(o,r);
      return {uid:r.uid,id:meta.id,source:meta.source,document:r.starId,index:r.starIndex,
        excluded:!!r.excluded,reasons:r.excluded||[],flipped:!!r.cleanFlipped,events:r.cleanEvents||[]};
    }));
    const active=rows.filter(r=>!r.excluded).length,s=CleaningPro.current();
    download('cleaning_report.json',{version:1,tomogram:currentTomo.name,total:rows.length,active,
      keepPercent:rows.length?100*active/rows.length:0,flipped:rows.filter(r=>r.flipped).length,
      preview:s?{parameters:s.params,mask:s.mask,counts:s.counts}:null,history:history(),rows});
  };
})();
