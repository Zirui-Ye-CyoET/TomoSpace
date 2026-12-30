// Run with tests/web-smoke.sh against a disposable installation and synthetic input.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('fs');
(async()=>{
  const url='https://127.0.0.1:'+process.env.TEST_PORT;
  const b=await chromium.launch();
  try{
    const p=await b.newPage({ignoreHTTPSErrors:true});
    p.setDefaultTimeout(9000);
    p.on('pageerror',e=>console.error(e.message));
    p.on('response',r=>{if(r.status()>=400)console.log(r.status(),new URL(r.url()).pathname)});
    await p.goto(url);
    assert.equal((await p.request.get(url+'/prefs')).status(),401);
    assert.equal((await p.request.post(url+'/login',{headers:{Origin:url},form:{user:'demo',password:'incorrect'}})).status(),401);
    await p.fill('[name=user]','demo');
    await p.fill('[name=password]',fs.readFileSync(process.env.TEST_DIR+'/pw','utf8').split('\n')[0]);
    await p.click('form button');
    await p.waitForSelector('#newProject');
    assert.equal(p.url(),url+'/?web=1');
    const cookie=(await p.context().cookies()).find(c=>c.name==='__Host-TomoSpace-'+process.env.TEST_PORT);
    assert.ok(cookie.secure&&cookie.httpOnly&&cookie.sameSite==='Strict');
    assert.equal((await p.request.post(url+'/stream/roots',{headers:{Origin:'https://example.org'}})).status(),403);
    await p.click('#newProject');
    await p.fill('#name','Trial'+Date.now());
    await p.click('#go');
    await p.locator('iframe[src*="full=1"]').first().waitFor({state:'attached'});
    const a=p.frameLocator('iframe[src*="full=1"]').first();
    await a.locator('#startEmpty').waitFor({timeout:45000});
    console.log('PASS HTTPS login, cookies, origin validation and new session');
    const inner = p.frames().find(f=>f.url().includes('&full=1'));
    assert.equal(await inner.evaluate(()=>local.path.includes('/Sessions/Main')),true);
    for(const [button,field,file] of [['relFiles','relInput','particles.star'],['modelOpen','modelFile','tomo.mod'],['peetOpen','peetFiles','motl.csv']]){
      await inner.evaluate(([button,field])=>{
        document.getElementById(field).onchange=e=>window.testPicked=e.target.files[0].name;
        document.getElementById(button).click()
      },[button,field]);
      await a.locator('#annotationBrowser #places button:text-is("data")').click();
      await a.locator('#annotationBrowser option').filter({hasText:file}).first().waitFor({state:'attached'});
      await inner.evaluate(file=>{
        const list=document.querySelector('#annotationBrowser select')
        list.selectedIndex=[...list.options].findIndex(x=>x.entry.name===file)
      },file);
      await a.locator('#annotationBrowser #open').click();
      await inner.waitForFunction(file=>window.testPicked===file,file);
    }
    console.log('PASS named session, server STAR / MOD / MOTL selection');
    const result=await p.evaluate(async()=>{
      const roots=await (await api.request('/stream/roots',{})).json();
      async function status(path,body){
        return (await fetch(path,{method:'POST',headers:{'X-TomoSpace':api.key,'X-Directory':api.dir},body:JSON.stringify(body)})).status;
      }
      const link=await status('/stream/browse',{directPath:roots[1]+'/outside'});
      const outside=await status('/stream/browse',{directPath:'/'});
      const escape=await status('/workspace/prepare',{path:roots[1]});
      const write=await status('/library/spacing',{});
      const imported=await (await api.request('/stream/import',{root:1,files:['demo.mrc']})).json();
      const spec={index:imported[0].index,axis:'XY',pos:8,radius:0,quality:'float'};
      const first=await api.slice(spec);
      const pixels=new Float32Array(await first.arrayBuffer());
      const second=await api.slice(spec);
      return [link,outside,escape,write,pixels.length,pixels[15],JSON.parse(second.headers.get('X-Plane')).hit];
    });
    assert.deepEqual(result,[400,400,400,403,3072,15,true]);
    console.log('PASS root confinement, header protection, import, lossless float XY and warm cache');
    await p.click('#webSession summary');
    await p.getByText("Add 1 to Start",{exact:true}).click({timeout:16000});
    await p.waitForFunction(()=>!document.querySelector("#webSession").open);
    assert.equal((await (await p.request.get(url+"/web-status")).json()).batch.id,undefined);
    const big=await p.evaluate(async()=>{
      const records=await (await api.request('/stream/import',{root:1,files:['large.mrc']})).json();
      const data=await api.slice({index:records[0].index,axis:'XY',pos:256,radius:0,quality:'float'});
      return (await data.arrayBuffer()).byteLength;
    });
    assert.equal(big,4*1024*1024);
    console.log('PASS terminal inbox and 2 GiB sparse MRC to full 1024 x 1024 float plane');
    await p.context().setOffline(true);
    await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await p.waitForSelector('text=Offline · Retrying');
    await p.context().setOffline(false);
    await p.waitForSelector('#webSession',{state:'hidden',timeout:15000});
    console.log('PASS reconnect to running job');
    await a.locator('#tsBtnSettings').click();
    p.once('dialog',d=>d.accept());
    await a.locator('#signOutWeb').click();
    await p.waitForSelector('[name=password]');
    assert.equal((await p.request.get(url+'/web-status')).status(),401);
    assert.equal((await p.request.get(url+'/web-status',{headers:{Cookie:cookie.name+'='+cookie.value}})).status(),401);
    console.log('PASS logout and session revocation');
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
