// Shared record contract. Visibility and editing locks do not define inclusion.
const Workspace99=(()=>{
 const live=o=>!o.handoffSource&&!o.archived
 const review=r=>r?.qc||'Unreviewed'
 const included=(o,r,filter='')=>live(o)&&!r?.excluded&&(!filter||review(r)===filter)
 function exportModels(models,filter=''){
  return models.filter(live).flatMap(o=>{
   if(o.type)return [o]
   const ids=o.items.map((_,i)=>i).filter(i=>included(o,o.records?.[i],filter))
   return ids.length?[{...o,...Object.fromEntries(['items','names','records'].filter(k=>o[k]).map(k=>[k,ids.map(i=>o[k][i])]))}]:[]
  })
 }
 function audit(models,filter=''){
  const a={total:0,excluded:0,rejected:0,unreviewed:0,missing:0,exported:0}
  for(const o of models)if(!o.type&&live(o))o.items.forEach((_,i)=>{
   const r=o.records?.[i]||{}
   a.total++
   if(r.excluded)a.excluded++
   if(included(o,r,filter)){
    a.exported++
    if(!r.tail)a.missing++
    if(review(r)==='Rejected')a.rejected++
    if(review(r)==='Unreviewed')a.unreviewed++
   }
  })
  return a
 }
 // Only new tables are re-numbered. Preserve each distinct source tube.
 function batches(rows){
  const ordinary=[],helical=[],ids=new Map()
  for(const row of rows){
   if(row.tubeId==null){ordinary.push(row);continue}
   if(!Number.isSafeInteger(row.tubeId)||row.tubeId<1||!Number.isFinite(row.trackLength)||row.trackLength<0)
    throw Error('Check helical tube ID and track length before exporting.')
   if(!ids.has(row.name))ids.set(row.name,new Map())
   const map=ids.get(row.name),k=JSON.stringify([row.doc?.id||row.setId,row.tubeId])
   if(!map.has(k)){
    let id=row.tubeId
    const used=new Set(map.values())
    while(used.has(id))id++
    map.set(k,id)
   }
   helical.push({...row,tubeId:map.get(k)})
  }
  return [['',ordinary],[ordinary.length?'helical_':'',helical]].filter(([,a])=>a.length)
 }
 function combine(a,b,op){
  const x=new Set(a),y=new Set(b)
  if(op==='union')return [...new Set([...x,...y])]
  if(op==='subtract')return [...x].filter(k=>!y.has(k))
  if(op==='intersect')return [...x].filter(k=>y.has(k))
  return [...y]
 }
 const fingerprint=o=>JSON.stringify([o.smooth,o.open,o.items,o.records?.map(r=>[r.tail,r.head,r.side])])
 function reconcile(old,next){
  const group=o=>o.records.map((r,i)=>JSON.stringify([r.source_instance_uid??r.parent,r.trackLength,o.items[i],r.tail,r.head,r.side]))
  const keys=group(old),map=new Map()
  keys.forEach((k,i)=>map.set(k,map.has(k)?null:i))
  let preserved=0
  group(next).forEach((k,i)=>{
   const j=map.get(k),r=next.records[i]
   if(j==null){r.qc='Uncertain';return}
   const from=old.records[j]
   for(const key of ['qc','excluded','score','cls','cleanEvents','tmSource','tmScore','userScore'])if(from[key]!=null)r[key]=structuredClone(from[key])
   r.previous_uid=from.uid;preserved++
  })
  return preserved
 }
 return {live,review,included,exportModels,audit,batches,combine,fingerprint,reconcile}
})()
if(typeof module!=='undefined')module.exports=Workspace99
