function guidesHidden(){return document.documentElement.classList.contains('noGuides')}
function setReviewDock(show){
 $('#galleryView').classList.toggle('hideDock',!show)
 $('#toggleDock').setAttribute('aria-pressed',show)
 $('#toggleDock').textContent=show?'QC · T':'Show QC · T'
 queueView()
}
$('#toggleDock').onclick=()=>setReviewDock($('#galleryView').classList.contains('hideDock'))
$('#toggleGuides').onclick=()=>{
 const off=document.documentElement.classList.toggle('noGuides')
 $('#toggleGuides').setAttribute('aria-pressed',!off)
 $('#toggleGuides').title=(off?'Show':'Hide')+' navigation guides (T or Ctrl+T)'
 render()
}
function workbenchKey(e){
 if(e.code!=='KeyT'||e.altKey||e.shiftKey||e.target.closest('textarea,input:not([type=range]),[contenteditable],select')||!projectPanel.hidden)return false
 const button=gallery.open?(browsing>=0?'#toggleDock':null):currentTomo?'#toggleGuides':null
 if(!button)return false
 e.preventDefault();e.stopImmediatePropagation()
 if(!e.repeat)$(button).click()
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
