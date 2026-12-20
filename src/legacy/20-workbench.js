function guidesHidden(){return document.documentElement.classList.contains('noGuides')}
function setReviewDock(show){
 $('#galleryView').classList.toggle('hideDock',!show)
 $('#toggleDock').setAttribute('aria-pressed',show)
 $('#toggleDock').textContent=show?'QC · Ctrl+T':'Show QC · Ctrl+T'
 queueView()
}
$('#toggleDock').onclick=()=>{
 const show=$('#galleryView').classList.contains('hideDock')
 $('#galleryView').classList.toggle('hideReviewLabels',!show)
 setReviewDock(show)
}
$('#toggleGuides').onclick=()=>{
 const off=document.documentElement.classList.toggle('noGuides')
 $('#toggleGuides').setAttribute('aria-pressed',!off)
 $('#toggleGuides').title=(off?'Show':'Hide')+' navigation guides (Ctrl+T)'
 render()
}
function workbenchKey(e){
 if(e.altKey||e.shiftKey||e.metaKey||e.isComposing||e.target.closest('textarea,input:not([type=range]),[contenteditable],select')||!projectPanel.hidden||libraryDialog.open)return false
 const view=gallery.open&&browsing>=0
 if(gallery.open?!view:!currentTomo)return false
 const labels=e.ctrlKey&&e.code==='KeyT'
 const left=!e.ctrlKey&&e.code==='Semicolon',right=!e.ctrlKey&&e.code==='Quote'
 if(!labels&&!left&&!right)return false
 e.preventDefault();e.stopImmediatePropagation()
 if(e.repeat)return true
 if(labels){
  if(view)$('#toggleDock').click()
  else $('#toggleGuides').click()
 }else if(view){
  if(left)setReviewDock($('#galleryView').classList.contains('hideDock'))
  else {
   const panel=$('#galleryView')
   if(panel.classList.contains('viewFocus')){
    panel.classList.remove('viewFocus','hideTools');$('#viewFocus').textContent='Focus'
   }else panel.classList.toggle('hideTools')
   queueView()
  }
 }else $(left?'#leftBtn':'#rightBtn').click()
 return true
}
$('#galleryProject').onclick=()=>projectMenu(projectPanel.hidden)
gallery.addEventListener('close',()=>{
 if(gallery.open)return
 if(gallery.contains(projectPanel)){projectPanel.hidden=true;document.body.append(projectPanel)}
})
$('#navStart').onclick=()=>{
 if(tomos.length)showGallery()
 startWorkspace()
}
async function fromNavigate(tab){
 if(!tomos.length)return startWorkspace()
 showGallery()
 await warmTask
 if(!gallery.open||!tomos.some(t=>t.stack))return
 if(tab==='summary')return $('#summaryTab').click()
 const i=tomos.indexOf(currentTomo)
 if(!chosenViews().length){
  const target=tomos[i]?.stack?i:tomos.findIndex(t=>t.stack)
  tomos[target].selected=true;syncGallerySelection()
 }
 showXY(chosenViews().includes(i)?i:chosenViews()[0])
}
$('#navView').onclick=()=>fromNavigate('view')
$('#navSummary').onclick=()=>fromNavigate('summary')
for(const button of $('#libraryTop nav').children)button.onclick=()=>{
 const tab=button.textContent
 if(tab==='Library')return
 if(tab==='Start'&&libProject&&!$('#folderStart').disabled&&!libSnapshot){
  $('#folderStart').click();return
 }
 libraryDialog.close()
 if(tab==='Project'){projectMenu(true);return}
 if(tab==='Start')return $('#navStart').click()
 if(tab==='Gallery')return tomos.length?showGallery():startWorkspace()
 if(gallery.open){
  const next=$(tab==='View'?'#viewTab':'#summaryTab')
  if(!next.disabled)return next.click()
 }
 fromNavigate(tab.toLowerCase())
}
