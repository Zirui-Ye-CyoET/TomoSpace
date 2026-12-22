function wordEscape(value){
 return String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
}
async function summaryWord(cfg){
 const zip=roiArchive(''),xml=(path,s)=>zip.add(path,new Blob(['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',s]))
 const office='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
 const drawing='http://schemas.openxmlformats.org/drawingml/2006/'
 const rels=body=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+body+'</Relationships>'
 await xml('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
 await xml('_rels/.rels',rels('<Relationship Id="rId1" Type="'+office+'/officeDocument" Target="word/document.xml"/>'))
 const cols=cfg.per===4?2:1,cell=5100*(2/cols)
 const paragraph=(text,size,color,bold=false,space=70,br=false)=>
  '<w:p><w:pPr>'+(br?'<w:pageBreakBefore/>':'')+'<w:spacing w:before="0" w:after="'+space+'"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>'+(bold?'<w:b/>':'')+'<w:color w:val="'+color+'"/><w:sz w:val="'+size+'"/></w:rPr><w:t xml:space="preserve">'+wordEscape(text)+'</w:t></w:r></w:p>'
 const body=[],links=[]
 for(let start=0;start<cfg.rows.length;start+=cfg.per){
  body.push(paragraph(cfg.title,32,'15394A',true,60,start>0),paragraph(summarySub(cfg,start/cfg.per),19,'137A72',false,220))
  body.push('<w:tbl><w:tblPr><w:tblW w:w="10200" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="50" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="100" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>'+('<w:gridCol w:w="'+cell+'"/>').repeat(cols)+'</w:tblGrid>')
  const end=Math.min(cfg.rows.length,start+cfg.per)
  for(let i=start;i<end;i++){
   const id=i+1,row=cfg.rows[i],info=summaryInfo(row,cfg)
   $('#sumStatus').textContent='Writing '+id+' / '+cfg.rows.length
   const canvas=await summaryCanvas(row.t,info,cfg)
   const ratio=Math.min((cell-200)/canvas.width,(cfg.per===1?11600:4900)/canvas.height)
   const size='cx="'+Math.round(canvas.width*ratio*635)+'" cy="'+Math.round(canvas.height*ratio*635)+'"'
   const file='media/xy'+id+'.png'
   await zip.add('word/'+file,info.shot?new Blob([info.shot.png]):await pngBlob(canvas))
   canvas.width=1
   links.push('<Relationship Id="rId'+id+'" Type="'+office+'/image" Target="'+file+'"/>')
   if(i%cols===0)body.push('<w:tr><w:trPr><w:cantSplit/></w:trPr>')
   body.push('<w:tc><w:tcPr><w:tcW w:w="'+cell+'" w:type="dxa"/></w:tcPr>',
    '<w:p><w:pPr><w:spacing w:after="90"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline><wp:extent '+size+'/><wp:docPr id="'+id+'" name="XY '+id+'"/><a:graphic><a:graphicData uri="'+drawing+'picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+id+'" name="Slice '+id+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId'+id+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext '+size+'/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>',
    paragraph(info.title,21,'15394A',true),paragraph(info.caption,17,'476174',false,120),'</w:tc>')
   if(id%cols===0)body.push('</w:tr>')
   else if(id===end)body.push('<w:tc><w:p/></w:tc></w:tr>')
  }
  body.push('</w:tbl>')
 }
 await xml('word/_rels/document.xml.rels',rels(links.join('')))
 await xml('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="'+office+'" xmlns:wp="'+drawing+'wordprocessingDrawing" xmlns:a="'+drawing+'main" xmlns:pic="'+drawing+'picture"><w:body>'+body.join('')+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="360" w:footer="360" w:gutter="0"/></w:sectPr></w:body></w:document>')
 return new Blob([zip.finish()],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'})
}
$('#sumExport').onclick=async()=>{
 if(savingSummary)return
 const cfg=sumConfig(),status=$('#sumStatus')
 if(!cfg.rows.length)return
 try{cfg.date=VolumeAPI.isoDate(cfg.date)}catch(e){status.textContent=e.message;return}
 const name=(cfg.title.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,80)+'_'+cfg.date+'.docx').replace(/ +/g,'_')
 savingSummary=true;$('#galleryTop').inert=summaryTools.inert=$('#summaryFooter').inert=true
 try{
  const doc=await summaryWord(cfg)
  if(chosen||serverActive())status.textContent='Saved · Summary/'+await saveLocal(name,doc,'Summary')
  else{downloadBlob(name,doc);status.textContent=name}
 }catch(err){status.textContent='Export failed · '+err.message}
 finally{savingSummary=false;$('#galleryTop').inert=summaryTools.inert=$('#summaryFooter').inert=false}
}
gallery.oncancel=e=>{e.preventDefault();closeGallery()}
$('#galleryBtn').onclick=$('#tomoGallery').onclick=()=>tomos.length?showGallery():$('#open').click()
appState.tools.shortcut('summary',e=>{
 if(document.querySelector('dialog[open]')||e.target.closest('textarea,select,[contenteditable],input:not([type=range]):not([type=checkbox])'))return
 if(e.key==='Enter'&&(movePreview||selectionPending)){
  e.preventDefault();e.stopImmediatePropagation()
  if(movePreview)finishMove(true);else settleSelectionMove(true)
 }else if(!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key.toLowerCase()==='g'){
  e.preventDefault();e.stopImmediatePropagation();$('#galleryBtn').click()
 }
},true)
function cancelPartialMeasure(e){
 if(!measuring||!e.target.matches('article canvas,#sliceCanvas')||!(ruler?.waiting||drag?.ruler||drag?.sliceMeasure))return
 if(e.type==='mousedown'&&e.button!==2)return
 e.preventDefault();e.stopImmediatePropagation()
 if(drag?.before)Object.assign(ruler,drag.before)
 else ruler=null
 if(drag?.ruler||drag?.sliceMeasure)drag=null
 render()
}
window.addEventListener('pointerdown',e=>{if(e.button===2)cancelPartialMeasure(e)},true)
window.addEventListener('mousedown',cancelPartialMeasure,true)
window.addEventListener('contextmenu',e=>{
 if(measuring&&e.target.matches('article canvas,#sliceCanvas'))e.preventDefault()
 cancelPartialMeasure(e)
},true)
$('#galleryTab').onclick=()=>$('#startPage').hidden?showGallery():confirmStart()
$('#viewTab').onclick=async()=>{
 if(!$('#startPage').hidden){
  if(!await confirmStart())return
  if(!chosenViews().length)return
  if(!gallery.open||!$('#startPage').hidden||browsing>=0)return
 }
 const list=chosenViews()
 if(list.length)showXY(list[0])
}
$('#galleryNext').onclick=()=>stepGallery(1)
$('#galleryPrev').onclick=()=>stepGallery(-1)
$('#galleryClose').onclick=closeGallery
$('#viewFocus').onclick=()=>{
 $('#galleryView').classList.remove('hideTools','hideReviewLabels')
 setReviewDock(true)
 const on=$('#galleryView').classList.toggle('viewFocus')
 $('#viewFocus').textContent=on?'Panels':'Focus';queueView()
}
$('#goNavigate').onclick=()=>navigateXY()
$('#galleryAdd').onclick=()=>{if(!opening)$('#open').click()}
$('#addFirst').onclick=()=>$("#galleryAdd").click()
let importTail=Promise.resolve(),importPending=0
function enqueueImport(load){
 const dir=directoryKey,project=appState.project.id,target=importTarget&&{...importTarget}
 const note=$('#batchNote')
 const report=()=>{note.textContent=importPending?importPending+' batches queued':''}
 if(!importPending)note.title=''
 importPending++;report()
 const run=async()=>{
  const valid=()=>dir===directoryKey&&project===appState.project.id
  try{
   if(!valid())throw Error('Workspace changed. Re-add this batch.')
   const entries=await load()
   if(!valid())throw Error('Workspace changed. Check the original Library.')
   if(entries.length)await appendTomos(entries,target)
  }catch(e){note.title+=(note.title?' · ':'')+e.message}
  finally{importPending--;report();if(!importPending&&note.title)note.textContent=note.title}
 }
 importTail=importTail.then(run,run)
 return importTail
}
function addTomos(entries){return enqueueImport(()=>entries)}
async function appendTomos(entries,target){
 const keys=new Set(tomos.map(t=>sourceGrid(t).label).filter(Boolean))
 const before=entries.length
 entries=entries.filter(t=>{if(!t.label)return true;if(keys.has(t.label))return false;keys.add(t.label);return true})
 if(before!==entries.length){const msg=(before-entries.length)+' duplicate paths skipped · '+entries.length+' new';startMessage.textContent=msg;deskTask('Import').finish(msg)}
 if(!entries.length)return
 if(switching||applyingStart)throw Error('Finish the active operation and retry this batch.')
 const inStart=gallery.open&&!$('#startPage').hidden
 if(warming&&warmAbort.signal.aborted)await warmTask
 for(const t of entries)t.originalName??=t.name
 const dir=directoryKey,project=appState.project.id
 await registerSources(entries,inStart&&target?target:{})
 if(dir!==directoryKey||project!==appState.project.id)throw Error('Workspace changed. Check the original Library.')
 if(warming&&warmAbort.signal.aborted)await warmTask
 const offset=tomos.length
 for(const t of entries)tomos.push(t)
 scheduleOriginal()
 if(warming)entries.forEach((entry,i)=>appendGalleryTile(entry,offset+i))
 if(entries.length>1)showTool('')
 listTomos()
 if(inStart&&offset&&gridXY.children.length===tomos.length&&warming){
  for(let i=offset;i<tomos.length;i++){
   const row=document.createElement('button'),t=tomos[i];row.className='startCols'
   row.onclick=e=>{if(e.detail===2&&flushBin())editStartName(t,i);else pickStart(i,e)}
   $('#startRows').append(row);drawStartRow(t,i)
  }
  syncGallerySelection();return
 }
 showGallery()
 if(inStart||entries.length>1)openStart()
}
$('#open').onclick=async e=>{
 if(local?.desktop===false&&window!==window.top&&window.parent.pickForStart){
  window.parent.pickForStart(directoryKey,importTarget);return
 }
 if(local&&!e.shiftKey){
  try{
   const entries=JSON.parse(await postLocal('/pick/volumes',''))
   await addTomos(entries);return
  }catch(err){
   tomoNote.textContent=err.message
   if(window!==window.top&&window.parent.pickForStart){
    window.parent.pickForStart(directoryKey,importTarget);return
   }
  }
 }
 if(!window.showOpenFilePicker)return $('#file').click()
 try{
  const handles=await window.showOpenFilePicker({multiple:true,types:[{description:'MRC volume',accept:{'application/octet-stream':['.mrc','.rec','.map','.st']}}]})
  await addTomos(handles.map(handle=>({name:handle.name,handle})))
 }catch(e){if(e.name!=='AbortError')$('#file').click()}
}
$('#file').onchange=e=>{
 const files=Array.from(e.target.files);e.target.value=''
 addTomos(files.map(file=>({name:file.name,file})))
}
$('#tomoAdd').onclick=()=>$('#open').click()
tomoList.onchange=()=>switchTomo(tomos[tomoList.selectedIndex])
$('#tomoPrev').onclick=()=>switchTomo(tomos[tomos.indexOf(currentTomo)-1])
$('#tomoNext').onclick=()=>switchTomo(tomos[tomos.indexOf(currentTomo)+1])
$('#tomoRemove').onclick=()=>{
 const old=currentTomo,i=tomos.indexOf(old)
 if(i<0||tomos.length<2)return
 ask('Remove '+old.name+' and its session annotations from the list? Files stay on disk.','Remove',async()=>{
  if(currentTomo!==old)return
  if(await switchTomo(tomos[i+1]||tomos[i-1])){tomos.splice(i,1);listTomos()}
 })
}
async function switchTomo(entry,navigate=false,progress=null){
 if(!entry||switching||entry===currentTomo)return false
 if(drag||draw||pending||ruler?.waiting||exporting||writing||capturing){
  tomoNote.textContent='Finish the current operation first';listTomos();return false
 }
 const keepModel=modOn&&!navigate
 switching=true;$('#voxel').disabled=$('#open').disabled=true
 $('main').inert=$('header').inert=true
 tomoNote.textContent='Loading · '+entry.name
 try{
  if(!entry.resumeVolume&&!localDensity(entry)&&(entry.streamHeader?.large||originalJob(entry))){
   await startOriginal(entry,false,true)
   if(!localDensity(entry))throw Error(originalJob(entry)?.error||"Loading cancelled")
  }
  const cached=entry.resumeVolume||localDensity(entry)
  const f=cached?.file||await entryFile(entry,undefined,progress ? fraction=>progress(fraction*.8) : undefined),handle=entry.handle||null
  const loaded=cached||await readMRC(f,progress ? fraction=>progress(.8+fraction*.2) : undefined)
  if(dirtyModel){await flushModel();if(dirtyModel)throw Error('Model not saved')}
  slicerMode(false);oblique.demo=null
  movePreview=null;transfer=null
  rememberTomo()
  resetAutosave()
  if(modOn)modelMode(false)
  modSource=undefined;objects=[];modHistory=[];obj=null;instance=-1;singleInstance();endClassify()
  releaseRenderers()
  currentTomo=entry;lastStream=null;if(marksBox.open)showNavMarks()
  if(local?.streaming&&entry.index!=null&&!originalJob(entry)&&loaded.file.size>=streamThreshold){
   originals.set(entry,{t:entry,stamp:entry.stamp,volume:loaded,file:loaded.file,done:true,
    bytes:loaded.blocks.reduce((n,b)=>n+b.byteLength,0),used:performance.now(),controller:new AbortController(),ready:Promise.resolve()})
  }
  trimOriginals()
  if(entry.state)loaded.spacing=entry.state.spacing.slice()
  if(entry.calibration&&!entry.state)loaded.spacing=entry.calibration.slice()
  loaded.sessionCalibration=!!entry.calibration;loaded.name=entry.name
  if(!volume)$('#renderStyle').value='volume'
  for(const id of ['paintFade','dimOutside','rayOpacity'])$('#'+id).value=$('#'+id).defaultValue
  $('#paintTint').checked=$('#paintGate').checked=true
  $('#invert3D').checked=false;$('#rayPolarity').selectedIndex=0
  logbook=null;currentImage=null;imageStack=[];profile=null;zRange=null;slabIndex=-1;returnScope=draftBounds=null
  volume=loaded;volume.handle=handle;resetDensity();showVoxel()
  folded.clear();listSelectionActive=false;lastPanel='roi';objectSelected=false;modVertex=null
  $('#mode').value='Mean'
  $('#binStatus').textContent='';$('#binFactor').max=Math.min(...volume.shape)
  closeStar();exportMenu(false);$('#starTomo').value=''
  D.splice(0,3,...volume.shape)
  for(const v of views){v.realKey=null;v.real=null;v.raw=null;v.histogram=null;v.processed=null}
  $('small').textContent=entry.name+(entry.variant?' · '+gridTitle(entry):'')
  $('#dims').textContent=D.join(' × ')+' vox'
  $('#controls').hidden=false
  $('#status').textContent='Mode '+volume.mode+(entry.calibration?' · Session only':' · File header')
  $('#depth').value=$('#slImg').value=1;$('#slMode').value='Mean';resetLevels();imageView=views[0]
  roiFolders=['Common'];roiFolder='Common';roiAnchor=null;$('#roiScope').value='folder'
  rowSelection.measure.clear();rowSelection.roi.clear()
  resetFolders();measures=[];measureUndo=[];managerUndo=[];listSignature='';$('#measureStatus').replaceChildren()
  crop=false;items=[];current=-1;enabled=false;removed=[];pending=false;picked=false;$('#report').replaceChildren();listItems();$('#reset').click();toggle(null)
  const state=entry.state
  if(!state){arrangePlanes(0);selectView(0)}
  restoreTomo(state);if(state?.renderStyle)$('#renderStyle').value=state.renderStyle;entry.state=null;entry.failed=false
  if(state?.imageStack){
   logbook=state.logbook;imageStack=state.imageStack;nextImage=state.nextImage;refreshHistory()
   ;({zRange,slabIndex,profile,returnScope}=state)
   drawStack();useImage(state.currentImage,false);drawSlabs()
  }else{
   if(entry.annotationLabels?.length){layers=entry.annotationLabels;activeLayer=layers[0];paintRevision++;paintList()}
   initStack()
  }
  delete entry.annotationLabels
  if(!state?.model&&entry.annotationObjects){
   modSource=volume;objects=entry.annotationObjects;obj=objects[0]||null;instance=-1;singleInstance()
  }
  delete entry.annotationObjects
  applyGridCopies(entry)
  if(keepModel)modelMode(true)
  if(state)views.forEach((v,i)=>Object.assign(v,state.planes[i]))
  render()
  document.documentElement.classList.add('hasTomo')
  tomoNote.textContent=''
  return true
 }catch(err){
  entry.failed=true
  showTool('tomoPanel')
  tomoNote.textContent=$('#status').textContent='Open failed · '+entry.name+' · '+err.message
  if(entry!==currentTomo){
   const drop=document.createElement('button')
   drop.textContent='Remove '+entry.name
   drop.onclick=()=>ask('Remove '+entry.name+' from the list? Files stay on disk.','Remove',()=>{
    if(tomos.includes(entry)&&entry!==currentTomo)tomos.splice(tomos.indexOf(entry),1)
    tomoNote.textContent='';listTomos()
   })
   tomoNote.append(drop)
  }
  return false
 }finally{
  switching=false;$('main').inert=$('header').inert=false
  $('#open').disabled=false;$('#voxel').disabled=false;listTomos();updatePanel()
 }
}
$('#depth').onchange=e=>{e.target.value=clamp(2*Math.floor(+e.target.value/2)+1,1,101);render()}
$('#mode').onchange=render



// Reduce complete cubes in storage order; scalar binning commutes with axis permutations.


$('#binVolume').onclick=async()=>{
 const status=$('#binStatus'),factor=$('#binFactor').valueAsNumber
 if(!volume||exporting||writing||capturing||$('#open').disabled)return
 if(!Number.isInteger(factor)||factor<2||factor>Math.min(...D)){
  status.textContent='Integer · 2–'+Math.min(...D);return
 }
 exporting=true;$('#open').disabled=$('#voxel').disabled=true;updatePanel()
 try{
  status.textContent='Binning…'
  await new Promise(done=>setTimeout(done,0))
  const blob=await monitorRun('Bin · '+volume.name,()=>binMRC(volume,factor,n=>status.textContent='Binning '+n+'%'))
  const name=modelStem()+'_bin'+factor+'.mrc'
  status.textContent='Saving…'
  if(chosen||serverActive()){
   const saved=await saveLocal(name,blob,'Volume')
   status.textContent='Saved · Volume/'+saved
   if(currentTomo&&!currentTomo.variant&&await registerBin(currentTomo,saved,factor,binInfo(currentTomo)||1))status.textContent+=' · Available in Gallery'
  }
  else{downloadBlob(name,blob);status.textContent=name}
 }catch(err){status.textContent='Bin failed · '+err.message}
 finally{exporting=false;$('#open').disabled=$('#voxel').disabled=false;updatePanel()}
}

$('#exportMRC').onclick=async()=>{
 if(exporting||!volume||!picked||!visible()||draw||pending)return
 const report=$('#report')
 exporting=true;$('#exportMRC').disabled=true;$('#open').disabled=true;$('#voxel').disabled=true
 try{
  const info={...cropInfo(volume,copy(R),items[current].name),folder:items[current].folder,label:items[current].label}
  report.textContent='Preparing '+info.file
  const blob=await monitorRun('Crop · '+volume.name,()=>cropMRC(volume,info,n=>report.textContent='Cropping '+n+'%'))
  if(chosen||local){
   try{
   const actual=await saveLocal(info.file,blob)
   info.file=actual
   const meta=await saveLocal(actual.slice(0,-4)+'.roi.json',new Blob([JSON.stringify(info,null,2)]))
   report.textContent='Saved · ROI/'+actual+' + '+meta
   return
   }catch(err){
    report.textContent='Export incomplete · '+err.message
    for(const [label,name,data] of [['Download MRC',info.file,blob],['Download JSON',info.file.slice(0,-4)+'.roi.json',new Blob([JSON.stringify(info,null,2)])]]){
     const btn=document.createElement('button');btn.textContent=label;btn.onclick=()=>downloadBlob(name,data);report.append(btn)
    }
    return
   }
  }
  const link=document.createElement('a')
  link.href=URL.createObjectURL(blob);link.download=info.file;link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),60000)
  const json=document.createElement('a')
  json.href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(info,null,2))
  json.download=info.file.replace(/\.mrc$/,'.roi.json');json.textContent='Download coordinates · JSON'
  report.replaceChildren(info.file+' · Start XYZ ['+info.start.join(', ')+']',document.createElement('br'),json)
 }catch(err){report.textContent='Export failed · '+err.message}
 finally{exporting=false;$('#open').disabled=false;$('#voxel').disabled=false;updatePanel()}
}

// A single stored ZIP keeps the ROI directory intact on browsers without directory access.
const crcTable=Uint32Array.from({length:256},(_,x)=>{
 for(let k=0;k<8;k++)x=(x>>>1)^((x&1)?0xedb88320:0)
 return x
})
