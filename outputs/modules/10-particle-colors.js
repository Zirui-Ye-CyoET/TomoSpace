const ParticleStyle=(()=>{
  const cache=new WeakMap(),legend=$('#staLegend'),mode=$('#staColor');
  let hidden=new Set(),owner,revision,colors=new WeakMap();
  const sets=()=>objects.filter(o=>!o.type&&Workspace99.live(o));
  function metadata(o,r){
    const doc=particleDocument(o,r);
    const imported=!!doc&&doc.id===r.starId&&Number.isInteger(r.starIndex);
    if(imported&&!r.importMeta&&!cache.has(doc)){
      const values=ScientificIO.relParse(doc.text).rows.map(row=>{
        const fields=row.rawRow;
        const field=k=>{const v=Number(fields['_rln'+k]);return Number.isFinite(v)?v:null};
        return {id:fields._rlnParticleID??row.id,score:field('MaxValueProbDistribution'),
          logLike:field('LogLikeliContribution'),cls:row.cls,tomo:row.name};
      });
      cache.set(doc,values);
    }
    const meta=imported?(r.importMeta??cache.get(doc)[r.starIndex]):null;
    return {id:meta?.id??r.uid,imported,cls:r.cls??o.starClass??meta?.cls??1,
      score:r.score??meta?.score??null,logLike:meta?.logLike??null,
      source:r.source_type??(imported?'relion':r.peet?'peet':r.parent?'model':'manual'),tomo:meta?.tomo};
  }
  const hue=c=>'hsl('+((Number(c)*137.508)%360)+' 76% 66%)';
  // Re-shown sources are visual references, never additional cleaning targets.
  let visibleSources=[];
  function refresh(force=false){
    const sources=objects.filter(o=>!o.type&&o.handoffSource&&o.shown);
    if(sources.length!==visibleSources.length||sources.some((o,i)=>o!==visibleSources[i]))force=true;
    visibleSources=sources;
    if(!force&&owner===currentTomo&&revision===modelRevision)return;
    if(owner!==currentTomo||mode.value!=='Class')hidden.clear();
    owner=currentTomo;revision=modelRevision;
    legend.replaceChildren();colors=new WeakMap();
    const data=[],classes=new Set();
    let lo=Infinity,hi=-Infinity;
    if(mode.value==='Single')return;
    for(const o of [...sets(),...sources])for(const r of Runtime.identify(o).records){
      const {cls,score}=metadata(o,r);
      data.push({r,cls,score});classes.add(cls);
      if(Number.isFinite(score)){lo=Math.min(lo,score);hi=Math.max(hi,score)}
    }
    if(mode.value==='Class'){
      for(const c of [...classes].sort((a,b)=>a-b)){
        const b=document.createElement('button');
        b.textContent='Class '+c;
        b.style.borderLeft='7px solid '+hue(c);
        b.style.opacity=hidden.has(c)?.45:1;
        b.title='Click to hide or show. Shift-click to isolate or restore.';
        b.onclick=e=>{
          if(e.shiftKey)hidden=new Set(hidden.size===classes.size-1&&!hidden.has(c)?[]:[...classes].filter(x=>x!==c));
          else if(hidden.has(c))hidden.delete(c);else hidden.add(c);
          refresh(true);modPaint();
        };
        legend.append(b);
      }
    }else legend.textContent=lo===Infinity?'No probability values':('Blue '+lo+' → Red '+hi+' · gray = missing');
    for(const {r,cls,score} of data)colors.set(r,{hide:hidden.has(cls),color:mode.value==='Class'?hue(cls):
      !Number.isFinite(score)?'#96a1b3':'hsl('+(220*(1-(score-lo)/(hi-lo||1)))+' 88% 62%)'});
  }
  mode.onchange=()=>{refresh(true);modPaint()};
  globalThis.refreshSTA=()=>{refresh();globalThis.cleanRefresh?.()};
  return {sets,metadata,hide:r=>r?.excluded||colors.get(r)?.hide,
    base:(o,r)=>colors.get(r)?.color||o.color,
    color:(o,r)=>globalThis.cleanTint?.(r)||colors.get(r)?.color||o.color};
})();
globalThis.staStyle=ParticleStyle;
