// Optional local data only. No STAR text or tomogram identifiers in benchmark logs.
const fs=require('node:fs'),{chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
  const source=process.env.TS_GOLDEN_STAR;
  const text=source?fs.readFileSync(source,'utf8'):(await import('./fixtures/particles.mjs')).default.star;
  const browser=await chromium.launch();
  try{
    const p=await browser.newPage();
    for(const name of ['02-scientific-io','02b-geometry'])await p.addScriptTag({path:'outputs/modules/'+name+'.js'});
    const code=fs.readFileSync('outputs/modules/07-relion.js','utf8');
    await p.addScriptTag({content:code.slice(code.indexOf('function patchManifest'),code.indexOf('async function mixedDecision'))});
    const result=await p.evaluate(text=>{
      const io=ScientificIO,doc=io.relParse(text),dims=[1024,1024,500],sourceDoc={id:'test',text};
      const items=doc.rows.map(row=>{
        const pixel=row.pixel;
        const grid=io.relGrid({name:row.name,dims,size:dims,bin:1,pixel,spacing:[pixel,pixel,pixel]});
        const {center,r}=grid.decode(row);
        return {index:row.index,grid,center,frame:io.relFrame(r,[1,1,1]),rec:{...r,starId:'test'},doc:sourceDoc,name:row.name,cls:row.cls};
      });
      const rows=items.map((p,i)=>({uid:String(i),tomo:p.name,point:p.center.map(v=>v*p.grid.pixel),rel:p.rec.rel,
        imported:true,score:+doc.rows[i].rawRow._rlnMaxValueProbDistribution,logLike:+doc.rows[i].rawRow._rlnLogLikeliContribution}));
      const ms=[];
      let metrics;
      for(let n=0;n<5;n++){
        const t=performance.now();
        metrics=Geometry.preview(rows,{k:8,radiusAngst:300,minDist:180});
        ms.push(performance.now()-t);
      }
      const keep=items.filter((_,i)=>!metrics[i].duplicate);
      for(const x of keep)if(metrics[x.index].suggestFlip){
        x.rec={...io.flipRecord(x.rec),cleanFlipped:true};
        x.frame=io.relFrame(x.rec,[1,1,1]);
      }
      const fresh={...keep[0],doc:null,rec:{},index:null};
      const files=Object.fromEntries(splitPicks([...keep,fresh],false));
      if(files['source_1_patched.star']!==io.relWrite(doc,keep).text)throw Error('Patch differs from split');
      return {count:items.length,ms,files};
    },text);
    console.log(result.count,'particles, Chromium ms',result.ms);
    assert.ok(result.files['new_particles.star'].includes('_rlnTomoTiltSeriesPixelSize'));
    if(process.env.TS_CHECK_DIR){
      const dir=process.env.TS_CHECK_DIR;
      fs.mkdirSync(dir,{mode:0o700});
      for(const [name,body] of Object.entries({...result.files,'input.star':text}))
        fs.writeFileSync(dir+'/'+name,body,{flag:'wx',mode:0o600});
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
