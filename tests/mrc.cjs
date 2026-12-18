const {chromium}=require('playwright'),assert=require('assert')
;(async()=>{const browser=await chromium.launch({channel:'msedge'})
try{
const p=await browser.newPage(),errors=[]
p.on('pageerror',e=>{console.error(e);errors.push(e)})
await p.goto((process.env.TOMO_PAGE||require('url').pathToFileURL(process.cwd()+'/outputs/TomoSpace.html').href));await p.click("#resume");await p.waitForSelector("#resume",{state:"detached"})
await p.click('#volumePanel > summary')
p.setDefaultTimeout(4000)
console.log(await p.locator('article').evaluateAll(a=>a.map(e=>[e.offsetLeft,e.offsetTop,e.clientWidth,e.clientHeight])))
for(let i=0;i<4;i++){await p.locator('article button[title^="Maximize"]').nth(i).click();assert.equal(await p.locator('article:visible').count(),1);await p.keyboard.press('Escape')}
if(!await p.isVisible('#binFactor'))await p.click('#volumePanel > summary')
for(let mode of [0,1,2,6,12]){
let b=Buffer.alloc(1152+9*7*5*({0:1,1:2,2:4,6:2,12:2})[mode]),end=mode===1?'BE':'LE'
for(let [i,n] of [[0,7],[1,9],[2,5],[3,mode],[16,2],[17,1],[18,3],[23,128]])b['writeInt32'+end](n,i*4)
for(const [i,n] of [[7,9],[8,7],[9,5]])b['writeInt32'+end](n,4*i)
for(const [i,n] of [[10,18],[11,28],[12,30],[49,-5],[50,4],[51,9]])b['writeFloat'+end](n,4*i)
b.write('MAP ',208);b[212]=end==='LE'?68:17
let offset=1152
for(let z=0;z<5;z++)for(let x=0;x<9;x++)for(let y=0;y<7;y++){
let n=x+2*y+10*z
offset=mode===0?b.writeInt8(n,offset):mode===2?b.writeFloatLE(n,offset):b['writeUInt16'+end](mode===12?0x5400+16*n:n,offset)}
await p.setInputFiles('#file',{name:mode+'.mrc',mimeType:'application/octet-stream',buffer:b});await require('./open-gallery.js')(p)
await p.waitForFunction(m=>document.querySelector('small').textContent===m+'.mrc',mode)
assert.deepEqual(await p.evaluate(()=>D),[9,7,5])
let pixels=await p.evaluate(()=>views.filter(v=>v.a).map(v=>v.real.getContext('2d').getImageData(0,0,1,1).data[0]))
console.log(mode,pixels)
if(mode===0){
 await p.fill('#binFactor','1.5');await p.click('#binVolume')
 assert.match(await p.textContent('#binStatus'),/Integer/)
 await p.fill('#binFactor','2')
}
const download=p.waitForEvent('download')
await p.click('#binVolume')
const f=await download
assert.equal(f.suggestedFilename(),mode+'_bin2.mrc')
const buf=require('node:fs').readFileSync(await f.path())
assert.equal(buf.length,1024+3*4*2*4)
assert.deepEqual([0,1,2,3,7,8,9,16,17,18].map(k=>buf.readInt32LE(4*k)),[3,4,2,2,4,3,2,2,1,3])
assert.deepEqual([10,11,12,49,50,51].map(k=>buf.readFloatLE(4*k)),[16,24,24,-4,6,12])
let pos=1024
for(let k=0;k<2;k++)for(let i=0;i<4;i++)for(let j=0;j<3;j++){
 const value=6.5+2*i+4*j+20*k
 assert.equal(buf.readFloatLE(pos),mode===12?64+value:value)
 pos+=4
}
assert.deepEqual(await p.evaluate(()=>D),[9,7,5])
assert.deepEqual(pixels,[137,198,190])
await p.selectOption('#mode','Max');await p.fill('#depth','3');await p.locator('#depth').blur()
assert.equal(await p.evaluate(()=>views[0].real.getContext('2d').getImageData(0,0,1,1).data[0 ]),181)
await p.selectOption('#mode','Mean')
}
assert.equal(errors.length,0)
}finally{await browser.close()}})()


