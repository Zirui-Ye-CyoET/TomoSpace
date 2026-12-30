// Commands work on source projections; display buffers and rendering stay untouched.
const ParticleSets=(()=>{
 const byId=id=>document.getElementById(id);
 const sets=()=>objects.filter(o=>!o.type&&Workspace99.live(o)).map(o=>Runtime.identify(o));
 const grid=()=>Runtime.relGrid({...relInfo(currentTomo),allowOutside:true});
 function status(o,i,g){
   const r=o.records[i],base=r.sourcePose;
   const [src,center]=onSource(currentTomo,r,o.items[i][0]);
   const frame=ScientificIO.relFrame(src,[1,1,1]);
   const pose=ScientificIO.nativePose(g,center,frame,r.uid),flags=[];
   if(!base)flags.push(r.starId||r.peet?'Legacy':'Added');
   else{
     if(Math.hypot(...pose.centerA.map((v,k)=>v-base.centerA[k]))>1e-6)flags.push('Moved');
     if(!!frame!==base.orientationValid||frame&&Exchange.delta(pose.rotation,base.rotation)>.00001)flags.push('Rotated');
     if(r.cleanFlipped||frame&&base.rotation&&pose.rotation[2].reduce((n,x,j)=>n+x*base.rotation[2][j],0)<-.99999)flags.push('Flipped');
   }
   if(r.excluded)flags.push('Excluded');
   if(!flags.length)flags.push('Original');
   if(!frame)flags.push('Missing orientation');
   if(center.some((x,k)=>x<-.5||x>g.dims[k]-.5)||pose.centerA.some((x,k)=>x/g.pixel+g.size[k]/2<-.5||x/g.pixel+g.size[k]/2>g.size[k]-.5))flags.push('Outside grid');
   return {flags,pose,center,base};
 }
 function guard(){
   if(!modOn||annDraft||drawingModel||!currentTomo)throw Error('Open a tomogram and finish pending edits.');
 }
 function update(o,i=-1){
   modChoose(o,i,false);touchProject();AnnotationUI.schedule();
 }
 function restore(o,i){
   guard();
   if(o.locked||!objects.includes(o))throw Error('Select an unlocked set.');
   const r=o.records[i],base=r.sourcePose;
   if(!base)throw Error('No original geometry in this record.');
   const m=currentTomo.variant?.forward,p=ScientificIO.fromNative(grid(),base);
   modRemember();
   o.items[i][0]=gridPoint(m,p.center);
   for(const k of ['tail','head','side','cleanFlipped','beforeFlip','rel'])delete r[k];
   Object.assign(r,gridRecord(p.r,m));
   if(base.rotation)r.rel={a:null,b:ScientificIO.relAngles(base.rotation)};
   update(o,i);
 }
 function group(name,rows,copy){
   const docs=new Map(),o=demoObject(name,0,rows[0][0].color,rows[0][0].size);
   o.records=[];
   for(const [src,i] of rows){
     const r=src.records[i],d=particleDocument(src,r);
     if(d){
       if(docs.has(d.id)&&docs.get(d.id).text!==d.text)throw Error('Conflicting source documents.');
       docs.set(d.id,d);
     }
     const item=structuredClone(r);
     item.cls??=src.starClass??1;
     if(copy){item.previous_uid=r.uid;item.uid=Runtime.annotationId()}
     o.items.push(structuredClone(src.items[i]));o.names.push(src.names[i]);o.records.push(item);
   }
   o.next=o.items.length+1;
   if(docs.size===1)o.starDoc=[...docs.values()][0];
   if(docs.size>1)o.starDocs=[...docs.values()];
   return Runtime.identify(o);
 }
 function operate(action,selected,name=''){
   guard();
   if(!selected.length||selected.some(o=>!sets().includes(o)))throw Error('Select active particle sets.');
   if(action!=='lock'&&selected.some(o=>o.locked))throw Error('Unlock the selected sets first.');
   const rows=selected.flatMap(o=>o.records.map((_,i)=>[o,i]));
   const first=selected[0],changes=[],keep=['copy','selection'].includes(action);
   if(action==='lock'||action==='rename'){
     if(action==='rename'&&(selected.length!==1||!name))throw Error('Select one set and enter a name.');
     modRemember();
     if(action==='lock'){const lock=!selected.every(o=>o.locked);selected.forEach(o=>o.locked=lock)}
     else first.name=name;
     update(first);return;
   }
   if(action==='delete'){
     if(!confirm('Delete '+selected.length+' sets with '+rows.length+' particles? Undo is available.'))return;
   }else{
     if(!rows.length)throw Error('No particles.');
     if(action==='merge'&&selected.length<2)throw Error('Select multiple sets in this tomogram.');
     if(action==='selection'){
       const chosen=rows.filter(([o,i])=>modSelection.has(o.items[i]));
       if(!chosen.length)throw Error('Select particles in the scene first.');
       changes.push(group(name||'Selection',chosen,true));
     }else if(action==='copy'){
       for(const o of selected)if(o.items.length)changes.push(group(o.name+' copy',rows.filter(x=>x[0]===o),true));
     }else if(action==='merge')changes.push(group(name||'Merged',rows,false));
     else{
       const buckets=new Map();
       for(const [o,i] of rows){
         const r=o.records[i],k=action==='class'?'Class '+(r.cls??o.starClass??1):action==='pose'?Exchange.kind(r):r.sourcePose?.tomogram||relInfo(currentTomo).name;
         if(!buckets.has(k))buckets.set(k,[]);
         buckets.get(k).push([o,i]);
       }
       for(const [k,list] of buckets)changes.push(group((name||first.name)+' · '+k,list,false));
     }
   }
   modRemember();
   if(!keep)objects=objects.filter(o=>!selected.includes(o));
   objects.push(...changes);
   if(!objects.length)objects.push(Runtime.identify(demoObject('Particles',0,typeColors[0],10)));
   update(changes[0]||objects[0]);
 }
 const manager=deskDialog('particleSets','Particle sets',`<section>
 <small>Sets are scoped to the current tomogram. Ctrl / Shift selects multiple sets. Merge and split replace selected sets. Copies retain source IDs.</small>
 <select multiple size="8" id="setList"></select>
 <input maxlength="72" placeholder="Optional name" id="setName">
 <div class="selRow"><button data-op="rename">Rename</button><button data-op="lock">Lock / unlock</button><button data-op="copy">Duplicate</button></div>
 <div class="selRow"><button data-op="selection">From selection</button><button data-op="merge">Merge</button><button data-op="delete">Delete</button></div>
 <label>Split by<select id="splitBy"><option value="class">Class</option><option value="pose">Orientation</option><option value="tomo">Source tomogram</option></select></label>
 <button data-op="split">Split</button><button data-op="inspect">Inspect set</button>
 <output></output></section>`);
 const inspector=deskDialog('particleInspection','Particle Inspector',`<section>
 <label>Set<select id="inspectSet"></select></label>
 <label>Show<select id="inspectFilter"></select></label>
 <input id="findParticle" placeholder="Find ID or name">
 <select size="6" id="inspectList"></select><div class="selRow"><button id="inspectPrev">Previous</button><button id="inspectNext">Next</button><button id="inspectLocate">Locate</button></div>
 <label>Coordinates<select id="inspectUnit"><option>px</option><option>Å</option></select></label>
 <label>Geometry<select id="inspectSource"><option>Current</option><option>Original</option></select></label>
 <pre id="inspectDetails"></pre><div class="selRow"><button id="copyCenter">Copy XYZ</button><button id="copyAngles">Copy Euler</button><button id="restorePick">Restore geometry</button></div>
 <details id="originalRow"><summary>Original STAR row</summary><pre></pre></details>
 <output></output></section>`);
 const list=byId('setList'),select=byId('inspectSet'),filter=byId('inspectFilter'),choices=byId('inspectList');
 for(const v of ['All','Modified','Original','Moved','Rotated','Flipped','Added','Excluded','Missing orientation','Outside grid'])filter.add(new Option(v,v));
 const note=(dlg,s)=>dlg.querySelector('output').textContent=s;
 const safe=(dlg,fn)=>async()=>{try{note(dlg,'');await fn()}catch(e){note(dlg,e.message)}};
 function fill(el){
   el.replaceChildren();
   for(const o of sets())el.add(new Option((o.locked?'Locked · ':'')+o.name+' · '+o.items.length,o.uid,false,o===obj));
 }
 const getSet=id=>sets().find(o=>o.uid===id);
 let indices=[],cursor=0,xyz='',angles='';
 const current=()=>[getSet(select.value),indices[cursor]];
 function render(){
   const [o,i]=current(),r=o?.records?.[i];
   const pre=byId('inspectDetails');
   byId('originalRow').open=false;byId('originalRow').querySelector('pre').textContent='';
   xyz=angles='';
   for(const k of ['restorePick','copyCenter','copyAngles','inspectLocate'])byId(k).disabled=true;
   if(!r){pre.textContent='No matching particles';return}
   const g=grid(),{flags,pose,base}=status(o,i,g);
   const pick=byId('inspectSource').value==='Current'?pose:base;
   byId('restorePick').disabled=!base||o.locked;
   byId('inspectLocate').disabled=flags.includes('Outside grid');
   byId('originalRow').hidden=!particleDocument(o,r);
   if(!pick){pre.textContent='Original geometry unavailable';return}
   const px=byId('inspectUnit').value==='px';
   xyz=(px?ScientificIO.fromNative(g,pick).center:pick.centerA).join(' ');
   angles=pick.rotation?ScientificIO.relAngles(pick.rotation).join(' '):'';
   byId('copyCenter').disabled=false;byId('copyAngles').disabled=!angles;
   pre.textContent=[(cursor+1)+' / '+indices.length+' · '+(base?.id||r.uid),g.name+' · '+(r.source_type||'manual')+' · Class '+(r.cls??o.starClass??1)+' · '+Workspace99.review(r),flags.join(' · '),'XYZ '+(px?'source voxels':'centered Å')+'\n'+xyz,Exchange.kind(r)+(angles?' · ZYZ °\n'+angles:''),r.cleanEvents?.length?'Cleaning events: '+r.cleanEvents.length:''].join('\n');
 }
 function page(){
   const start=Math.floor(cursor/100)*100,o=getSet(select.value);
   choices.replaceChildren();
   for(let j=start;j<Math.min(start+100,indices.length);j++){
     const i=indices[j];choices.add(new Option(o.records[i].sourcePose?.id||o.names[i],String(j),false,cursor===j));
   }
   render();
 }
 function refresh(index){
   const g=grid(),o=getSet(select.value),q=byId('findParticle').value.trim().toLowerCase();
   indices=[];
   o?.records.forEach((r,i)=>{
     if(q&&![o.names[i],r.uid,r.sourcePose?.id].some(s=>String(s??'').toLowerCase().includes(q)))return;
     if(filter.value!=='All'){
       const {flags}=status(o,i,g);
       if(filter.value==='Modified'?!flags.some(k=>['Moved','Rotated','Flipped','Excluded'].includes(k)):!flags.includes(filter.value))return;
     }
     indices.push(i);
   });
   cursor=Math.max(0,indices.indexOf(index));page();
 }
 function inspect(o=obj){
   guard();fill(select);if(o&&!o.type)select.value=o.uid;
   byId('findParticle').value='';filter.value='All';byId('inspectSource').value='Current';
   refresh(o===obj?instance:0);inspector.showModal();
 }
 for(const el of [select,filter,byId('findParticle')])el.oninput=()=>refresh();
 for(const id of ['inspectUnit','inspectSource'])byId(id).onchange=render;
 choices.onchange=()=>{cursor=+choices.value;render()};
 byId('inspectNext').onclick=()=>{if(cursor+1<indices.length){cursor++;page()}};
 byId('inspectPrev').onclick=()=>{if(cursor){cursor--;page()}};
 choices.ondblclick=byId('inspectLocate').onclick=safe(inspector,()=>{
   const [o,i]=current();if(i==null||byId('inspectLocate').disabled)return;
   inspector.close();modChoose(o,i);modReveal();
 });
 for(const key of ['copyCenter','copyAngles'])byId(key).onclick=safe(inspector,async()=>{
   await navigator.clipboard.writeText(key==='copyCenter'?xyz:angles);note(inspector,'Copied');
 });
 byId('restorePick').onclick=safe(inspector,()=>{const [o,i]=current();restore(o,i);refresh(i)});
 byId('originalRow').ontoggle=safe(inspector,async()=>{
   if(!byId('originalRow').open)return;
   const [o,i]=current(),r=o.records[i],doc=particleDocument(o,r);
   if(!doc)return;
   const text=await particleWorker('row',{text:doc.text,index:r.starIndex},'Read source row');
   if(current()[0]===o&&current()[1]===i)byId('originalRow').querySelector('pre').textContent=text;
 });
 for(const b of manager.querySelectorAll('[data-op]'))b.onclick=safe(manager,()=>{
   const selected=[...list.selectedOptions].map(x=>getSet(x.value)),op=b.dataset.op;
   if(op==='inspect'){manager.close();return inspect(selected[0])}
   operate(op==='split'?byId('splitBy').value:op,selected,byId('setName').value.trim());
   fill(list);byId('setName').value='';
 });
 byId('setManager').onclick=()=>{fill(list);manager.showModal()};
 byId('inspectPick').onclick=()=>{try{inspect()}catch(e){relMsg(e.message)}};
 return {status,restore,operate,inspect};
})();
