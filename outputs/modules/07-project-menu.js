async function projectRequest(action,body,name=''){
 const res=await fetch('/project/'+action,{method:'POST',body,headers:{'X-TomoSpace':local.key,'X-Directory':directoryKey,'X-Project':encodeURIComponent(name)}})
 if(!res.ok)throw Error(await res.text())
 return action==='open'?res.blob():res.text()
}
function recoveryDB(key,value){
 return new Promise((resolve,reject)=>{
  const open=indexedDB.open('TomoSpaceRecovery',1)
  open.onupgradeneeded=()=>open.result.createObjectStore('sessions')
  open.onerror=()=>reject(open.error)
  open.onsuccess=()=>{
   const db=open.result,tx=db.transaction('sessions',value?'readwrite':'readonly'),s=tx.objectStore('sessions')
   const req=value?s.put(value,key):key?s.get(key):s.getAllKeys()
   tx.oncomplete=()=>{db.close();resolve(req.result)}
   tx.onabort=()=>{db.close();reject(tx.error)}
  }
 })
}
async function recentProjects(){
 const list=$('#recentProjects');list.replaceChildren()
 try{
  const rows=serverActive()?JSON.parse(await projectRequest('list','')):(await recoveryDB()).map(name=>({name}))
  if(!rows.length){
   const emp=document.createElement('div');emp.className='recEmpty';emp.textContent='No saved sessions in this directory.'
   list.append(emp);return
  }
  const mains=[], backupsByStem=new Map()
  const stemOf=n=>n.replace(/\.tsp$/i,'').replace(/-\d{8}-\d{6}$/,'').replace(/\.recovery$/i,'')
  for(const row of rows){
   const isRec=!!row.archived||row.name.includes('.recovery.')||/-\d{8}-\d{6}\.tsp$/i.test(row.name)
   if(isRec){
    const st=stemOf(row.name)
    if(!backupsByStem.has(st))backupsByStem.set(st,[])
    backupsByStem.get(st).push(row)
   }else mains.push(row)
  }
  const openRow=row=>openSessionWithDirtyCheck(()=>readProject(()=>row.time?projectRequest('open',row.archived?'archive:'+row.name:row.name):recoveryDB(row.name)))
  const fmtTime=t=>t?new Date(t).toLocaleString('en-GB',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):''
  const activeStem=(appState.project.name||'').trim().toLowerCase()
  const usedStems=new Set()
  for(const row of mains){
   const st=stemOf(row.name);usedStems.add(st)
   const card=document.createElement('div');card.className='recCard'
   const btn=document.createElement('button');btn.type='button';btn.className='recMain'
   const title=document.createElement('span');title.className='recName';title.textContent=row.name
   btn.append(title)
   if(activeStem&&st.toLowerCase()===activeStem){
    const b=document.createElement('span');b.className='recCurrent';b.textContent=appState.project.dirty?'Modified':'Current'
    btn.append(b)
   }
   if(row.time){const tm=document.createElement('time');tm.textContent=fmtTime(row.time);btn.append(tm)}
   btn.onclick=()=>openRow(row)
   card.append(btn)
   const recs=backupsByStem.get(st)||[]
   if(recs.length){
    const det=document.createElement('details');det.className='recBackups'
    const sum=document.createElement('summary');sum.textContent='Recovery points ('+recs.length+')'
    det.append(sum)
    for(const r of recs){
     const rb=document.createElement('button');rb.type='button';rb.className='recovery'
     rb.textContent=r.name
     if(r.time){const tm=document.createElement('time');tm.textContent=fmtTime(r.time);rb.append(tm)}
     rb.onclick=()=>openRow(r)
     det.append(rb)
    }
    card.append(det)
   }
   list.append(card)
  }
  const orphanRecs=[]
  for(const [st,recs] of backupsByStem.entries())if(!usedStems.has(st))orphanRecs.push(...recs)
  if(orphanRecs.length){
   const det=document.createElement('details');det.className='recBackups recOrphan'
   const sum=document.createElement('summary');sum.textContent='Auto-recovery backups ('+orphanRecs.length+')'
   det.append(sum)
   for(const r of orphanRecs){
    const rb=document.createElement('button');rb.type='button';rb.className='recovery'
    rb.textContent=r.name
    if(r.time){const tm=document.createElement('time');tm.textContent=fmtTime(r.time);rb.append(tm)}
    rb.onclick=()=>openRow(r)
    det.append(rb)
   }
   list.append(det)
  }
 }catch(e){list.textContent=e.message}
}
function projectMenu(on){
 if(!on&&appState.project.pending&&!projectPanel.hidden&&!projectBusy)return
 if(!on)$('#doneProject').hidden=true
 if(on)document.body.append(projectPanel)
 if(!on&&projectPanel.contains(document.activeElement))$('#projectsBtn').focus()
 projectPanel.hidden=!on;$('#projectsBtn').classList.toggle('on',on)
 if(on){
  syncSessionPill()
  if(currentTomo&&$('#projectStatus').textContent==='Open a tomogram to start.')projectNote(tomos.length+' volume(s) · Ready to save')
  recentProjects()
 }
}
async function projectTask(fn,quiet=false){
 if(projectBusy)return false
 projectBusy=true;$('#projectsBtn').setAttribute('aria-busy','true')
 try{await fn();return true}
 catch(e){projectNote(e.message,true);if(!quiet)projectMenu(true);return false}
 finally{projectBusy=false;$('#projectsBtn').removeAttribute('aria-busy')}
}
function projectTitle(name){
 name=name.trim().replace(/\.tsp$/i,'')
 if(!/^[\p{L}\p{N}_(). -]{1,64}$/u.test(name)||/^\.+$/.test(name)||/\.$/.test(name))throw Error('Use 1–64 letters, digits, spaces, dots, _ or -')
 return name
}


