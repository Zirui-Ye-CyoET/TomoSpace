const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const url=process.env.TOMO_PAGE||require('node:url').pathToFileURL(process.cwd()+'/outputs/TomoSpace.html').href;
function phantom(name){
  const buffer=Buffer.alloc(1024+64*48*32);
  for(const [i,n] of [[0,64],[1,48],[2,32],[7,64],[8,48],[9,32],[16,1],[17,2],[18,3]])buffer.writeInt32LE(n,i*4);
  for(const [i,n] of [[10,64],[11,48],[12,64]])buffer.writeFloatLE(n,i*4);
  for(let i=1024;i<buffer.length;i++)buffer[i]=i%64;
  return {buffer,name,mimeType:'application/octet-stream'};
}
(async()=>{
  const browser=await chromium.launch(),errors=[];
  try{
    const p=await browser.newPage({viewport:{width:1500,height:900},deviceScaleFactor:2});
    p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    await p.goto(url);await p.click('#resume');
    await p.setInputFiles('#file',[phantom('a.mrc'),phantom('b.mrc')]);
    await p.waitForFunction(()=>tomos.length===2&&tomos.every(t=>t.cover));
    await require('./open-gallery.js')(p);
    await p.waitForFunction(()=>!!volume);
    const checks=await p.evaluate(async()=>{
      const passed=[]
      function ok(condition,name){if(!condition)throw Error(name);passed.push(name)}
      const [a,b]=tomos
      if(!gallery.open)gallery.show()
      openStart()
      ok(!$('#tsBtnAddTomo').getClientRects().length,'only one Start add button')
      const settings=$('#tsBtnSettings'),box=settings.getBoundingClientRect()
      ok(settings.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)),'settings unobstructed')
      libSelectedDates.add("Test::20261010")
      $("#libLogic").value="some"
      clearLibrary()
      ok(!libSelectedDates.size&&$("#libLogic").value==="every","Library reset")
      savedFilters=[{name:"Multi",query:{multiDates:["A::20260301","B::20260301"]}}]
      $("#smartList").onchange({target:{value:"Multi"}})
      ok(smartPredicate.multiDates.size===2,"multi-date restore")
      clearLibrary()
      let target
      for(const id of ["stageVoxel","setVoxel"]){
        const el=$("#"+id)
        el.disabled=false
        el.addEventListener("click",e=>{e.stopImmediatePropagation();target=id},{capture:true,once:true})
      }
      setupAxes[0].dispatchEvent(new KeyboardEvent("keydown",{key:"Enter"}))
      ok(target==="stageVoxel","Enter never writes the original")
      startSelection.add(a);syncStart()
      ok($("#targetRow").hidden,"metadata-only binning")
      $("#resampleGrid").click()
      ok(!$("#targetRow").hidden,"optional resampling")
      binOut.value="8";$("#resampleGrid").click()
      ok(!binOut.value&&$("#targetRow").hidden,"cancel target")
      a.name="zzz";b.name="aaa";a.selected=b.selected=true
      $("#gridSort").selectedIndex=1
      $("#sumOrder").selectedIndex=3
      ok(chosenViews()[0]===1&&summaryRows()[0].t===b,"sorted View and Summary")
      const r=reviewOf(a)
      r.decision="Keep";r.done=false;syncTriagePills()
      ok(+document.querySelector('[data-filter="Unreviewed"] .tCnt').textContent===2,"unfinished Keep count")
      const tile=document.createElement("div")
      tile.innerHTML='<div class="plate"><canvas></canvas></div>';tile.entry=a
      const canvas=tile.querySelector('canvas'),aux={kind:'Score',name:b.name}
      sourceGrid(a).auxiliary=[aux];auxSessions.set(aux,b)
      $("#coverMode").selectedIndex=7;await galleryCover(tile)
      ok(tile.title==="No linked mask","no fallback to Score")
      aux.kind='Mask';await galleryCover(tile)
      ok(canvas.width===64&&tile.title.includes("Alt"),"linked Mask · "+tile.title)
      $("#coverMode").selectedIndex=10;await galleryCover(tile)
      ok(canvas.width===64&&tile.title.includes("Alt"),"mask overlay · "+tile.title)
      const snap={png:new Uint8Array(await snapshotTIFF(canvas).arrayBuffer())}
      const png=await summaryCanvas(a,{shot:snap},{})
      ok(png.width>0,"legacy TIFF")
      $("#sumUnits").value="off";syncSummaryOptions()
      ok(["sumLength","sumPos","sumLabel","sumStyle"].every(x=>$("#"+x).disabled),"scale off")
      filterMode.value="low";filterControls()
      $("#runFilter").click()
      const value=activeFilter.a
      $("#filterParams input").value="30"
      $("#filterParams input").dispatchEvent(new Event("input",{bubbles:true}))
      ok(activeFilter.a===value&&$("#filterState").textContent.includes("Pending"),"pending edit")
      $("#runFilter").click()
      ok(activeFilter.a===30,"filter commit")
      browsing=0;viewMode=0;initReviewImage()
      viewRaw=new Float32Array([1,4,9,10]);viewBins={min:1,max:10,count:4,bins:new Uint32Array(256).fill(1)}
      imageCtl("filterMode").value="wiener";reviewFilterFields()
      imageCtl("autoFilter").click()
      ok(reviewTone().filter?.a%2===1,"valid Wiener Auto")
      const meta=rvState(a)
      const sourceInfo=summaryInfo({t:a,i:0,shot:{...snap,meta,name:"capture"}},{meta:true})
      ok(sourceInfo.caption.includes("64 × 48 × 32")&&sourceInfo.caption.includes("Å/vox"),"capture metadata")
      for(const type of ["image/png","image/jpeg","image/webp"]){
        const file=await new Promise(resolve=>canvas.toBlob(resolve,type))
        const image=await summaryCanvas(a,{shot:{png:new Uint8Array(await file.arrayBuffer())}},{})
        ok(file.type===type&&image.width>0,"old "+type+" capture")
      }
      const cfg=sumConfig()
      cfg.rows=[{t:a,i:0,shot:{...snap,meta,name:"old TIFF"}},{t:b,i:1}]
      const report=await summaryWord(cfg)
      ok(report.size>0,"mixed report")
      imageCtl("filterMode").value="low";imageCtl("filterUnit").value="A";reviewFilterFields()
      imageCtl("filterParams").querySelector("input").value=30
      imageCtl("runFilter").click()
      ok(reviewTone().filter.angstrom&&reviewTone().filter.a===30,"calibrated View")
      chooseView(3);refreshViewScaleUI()
      ok(imageCtl('scalePanel').hidden,"3D scale hidden")
      return passed
    })
    console.log(checks)
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
