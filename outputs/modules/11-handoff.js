(()=>{
  const focus=()=>{
    modelMode(true);
    if(!modOn)return;
    if(!obj||obj.type||obj.locked||!Workspace99.live(obj)){
      let target=objects.find(o=>!o.type&&!o.locked&&Workspace99.live(o));
      if(!target){
        modRemember();
        target=Runtime.identify(demoObject('Picks',0,typeColors[0],6,[]));
        objects.push(target);
      }
      modChoose(target,-1,false);
    }
    $('#annPanel').open=true;
    $('#annPanel').scrollIntoView({block:'start'});
  };
  $('#staJump').onclick=focus;
  $('#annPanel').addEventListener('keydown',e=>{if(e.target.matches('input,select,textarea'))e.stopPropagation()});
  $('#sendParticles').onclick=async()=>{
    const source=obj,rev=modelRevision,owner=currentTomo;
    try{
      if(!source||source.sentFrom||source.starDoc||source.type===2||source.locked||!source.items.length)throw Error('Select a sampled trace or points.');
      Runtime.identify(source);
      if(source.type===1&&globalThis.AnnotationUI)AnnotationUI.validateTrace(source);
      const previous=objects.filter(o=>!o.archived&&o.sentFrom===source.uid).at(-1);
      let replace=false;
      if(previous){
        const dialog=deskDialog('handoffChoice','Send to Particles','<p>Update archives the current set. Only exact matches retain review decisions. Changed points need review. Append keeps both sets active.</p><div></div>');
        const choice=await new Promise(resolve=>{
          for(const [label,value] of [['Cancel',''],['Append as New Set','append'],['Update Existing','update']])
            dialog.lastElementChild.append(deskButton(label,()=>dialog.close(value)));
          dialog.onclose=()=>resolve(dialog.returnValue);
          dialog.showModal();
        });
        dialog.remove();
        if(!choice)return;
        replace=choice==='update';
        if(replace&&previous.locked)throw Error('Unlock the target before updating.');
      }
      if(obj!==source||owner!==currentTomo||rev!==modelRevision)throw Error('Selection changed. Retry.');
      const copy=source.type?_sampleFilamentsToParticles(source.items.map((_,i)=>i),true):structuredClone(source);
      delete copy.handoffSource;
      const version=1+objects.reduce((n,o)=>o.sentFrom===source.uid?Math.max(n,o.sentRevision||0):n,0);
      Object.assign(copy,{uid:Runtime.annotationId(),sourceGeometry:Workspace99.fingerprint(source),sampleStepNm:source.type?$("#annStep").valueAsNumber:null,sentFrom:source.uid,sentRevision:version,shown:true,name:source.name+' · Picks '+version});
      copy.records.forEach(r=>Object.assign(r,{source_type:'model',source_object_uid:source.uid,
        source_instance_uid:r.parent||r.uid,source_revision:version,uid:Runtime.annotationId()}));
      if(replace){
        const n=Workspace99.reconcile(previous,copy)
        if(!confirm(n+' exact matches · '+(copy.items.length-n)+' to review · '+(previous.items.length-n)+' unmatched previous picks. Archive previous set and continue?'))return
      }
      modRemember();
      if(!source.type){source.handoffSource=true;source.shown=false}
      if(replace){previous.archived=true;previous.shown=false}
      objects.push(copy);
      modChoose(copy,0,false);
      focus();
      modelStatus.textContent='Sent '+copy.items.length+' particles.';
    }catch(e){modelStatus.textContent=e.message}
  };
  $('#linkMask').onclick=()=>pickAux();
  let job;
  const menu=$('#maskLayer');
  async function preview(){
    job?.abort();
    const signal=(job=new AbortController()).signal;
    const c=$('#maskCanvas'),note=$('#maskHint'),t=currentTomo;
    c.hidden=true;
    const list=(sourceGrid(t)?.auxiliary||[]).filter(a=>a.kind==='Mask');
    const selected=menu.value;
    menu.replaceChildren(...list.map((a,i)=>new Option(a.name,String(i))));
    if(list[selected])menu.value=selected;
    const a=list[menu.value];
    note.textContent=!a?'Link a mask to this tomogram.':a.relative?'Grid mismatch. Relink and calibrate.':a.override?'Project calibration':'Original calibration';
    $('#previewAlpha').hidden=!$('#maskVisible').checked||!a||!!a.relative;
    $('#showLinkedMask').disabled=!a||!!a.relative;
    if(a?.relative||!a||!$('#maskVisible').checked||!$('#maskManager').open)return;
    try{
      const file=await openAuxiliary(a),tmp=document.createElement('canvas');
      const z=Math.round(gridPoint(t.variant?.inverse,P)[2]);
      await deskPlane(tmp,file,0,z,signal,512);
      if(signal.aborted||t!==currentTomo)return;
      c.width=tmp.width;c.height=tmp.height;
      const g=c.getContext('2d');
      g.drawImage(tmp,0,0);
      g.globalCompositeOperation='multiply';
      g.fillStyle=$('#maskTint').value;g.fillRect(0,0,c.width,c.height);
      c.style.opacity=$('#previewAlpha').value/100;c.hidden=false;
      note.textContent+=' · XY Z '+z;
    }catch(e){if(!signal.aborted)note.textContent=e.message}
  }
  $('#maskManager').ontoggle=preview;
  $('#maskManager').onchange=e=>{
    if(!e||e.target===menu||e.target===$('#maskVisible')||e.target===$('#maskTint'))preview();
  };
  $('#previewAlpha').oninput=e=>$('#maskCanvas').style.opacity=e.target.value/100;
  auxDialog.addEventListener('close',preview);
})();
