const {chromium}=require('playwright'), assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try{
   const page=await browser.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto((process.env.TOMO_PAGE||'http://localhost:8000/TomoSpace.html')+'#converter');
   await page.waitForSelector('#particleConverter[open]');
   await page.setInputFiles('#convertFiles',{name:'demo.xyz',mimeType:'text/plain',buffer:Buffer.from('5 6 7')});
   await page.fill('#convertDims','24 24 24');
   await page.fill('#convertPixel','2');
   await page.click('#convertPreview');
   await page.waitForFunction(()=>document.querySelector('#convertResult').textContent.includes('verified'));
   assert.match(await page.textContent('#convertResult'),/1 verified.*centers.star/s);
   assert.deepEqual(errors,[]);
   console.log('PASS standalone converter without a volume');
 }finally{await browser.close()}
})();
