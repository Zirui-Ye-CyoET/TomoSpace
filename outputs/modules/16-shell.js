// Move the original controls, keeping event handlers and saved field IDs.
(()=>{
 const host=$('#tsSettingsHost'),settings=$('#tsSettingsMenu'),toggle=$('#tsBtnSettings')
 function group(title,...nodes){
  const box=document.createElement('details'),head=document.createElement('summary')
  head.textContent=title
  box.append(head,...nodes)
  host.append(box)
  return box
 }
 const layout=$('#layoutReset').parentElement
 $('.prLayoutHead').remove()
 group('Session & layout',$('#autoProject').parentElement,layout).open=true
 group('Appearance',$('#tsThemeWrap')).open=true
 const cache=$('#qualityLimit').closest('details')
 cache.hidden=true
 const budget=document.createElement('label')
 budget.append('Original volume cache',$('#originalBudget'))
 group('Performance',...cache.querySelectorAll('label'),budget,$('#originalCount'))
 const keys=document.createElement('p')
 keys.textContent="Navigate · Hold H for raw slices. Ctrl+T toggles guides. Use ; and ' for the side panels. Rapid QC · 1 / 2 previous or next, Tab cycles criteria, Z / X / C rates, Space captures, B bookmarks, Ctrl+Z undoes."
 group('Keyboard shortcuts',keys,$('#helpPanel table').cloneNode(true))
 try{if(typeof window.parent.signOutTomoSpace==='function'){
  const b=document.createElement('button')
  b.id='signOutWeb';b.textContent='Sign out'
  b.onclick=()=>window.parent.signOutTomoSpace()
  host.append(b)
 }}catch{}
 function show(value){
  settings.hidden=!value
  toggle.setAttribute('aria-expanded',String(value))
  if(value && desk.classList.contains('pinned'))$('#taskToggle').click()
 }
 toggle.onclick=()=>show(settings.hidden)
 $('#tsSettingsClose').onclick=()=>show(false)
 document.addEventListener('pointerdown',e=>{
  if(!settings.hidden&&!settings.contains(e.target)&&!toggle.contains(e.target))show(false)
 },true)
 document.addEventListener('keydown',e=>{
  if(settings.hidden)return
  if(e.key==='Escape'){show(false);toggle.focus();e.preventDefault()}
  e.stopImmediatePropagation()
 },true)
 $('#cleanPro').append($('#particleReview'),$('#filCleanPanel'))
 $('#qcBox').append($('#rvExport'))
 if(local&&window.parent===window){
  group('Tilt series metadata',$('#mdocRow'))
 }
 $('#labelCenters').onclick=()=>activeLayer?Lab99.quick(activeLayer,'centers'):Lab99.open('s')
 $('#overlayControls').prepend($('#maskOverlay2D').parentElement)
 $('#libMaintenance').append($('#libRepair'),$('#libPin'),$('#libFolder'))
 function tools(first,title,...ids){
  const b=document.createElement('button'),panel=document.createElement('div')
  b.textContent=title+' ▾'
  panel.className='libMenu99';panel.popover='auto'
  first.before(b,panel)
  panel.append(first,...ids.map(id=>$('#'+id)))
  b.popoverTargetElement=panel
  panel.addEventListener('beforetoggle',e=>{
   if(e.newState==='open'){
    const r=b.getBoundingClientRect()
    panel.style.left=Math.max(6,Math.min(r.left,innerWidth-290))+'px'
    panel.style.top=Math.max(8,Math.min(r.bottom+4,innerHeight-230))+'px'
   }
  })
  panel.onclick=e=>{if(e.target.closest('button'))panel.hidePopover()}
 }
 if('popover' in HTMLElement.prototype){
  tools($('#libTags'),'Edit tags','libTagAdd','libTagRemove')
  tools($('#libTsp'),'Import / export','libCsv')
 }
})()
