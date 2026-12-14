const {chromium}=require('playwright'),assert=require('assert')
;(async()=>{const browser=await chromium.launch({channel:'msedge'})
try{
const p=await browser.newPage(),errors=[]
p.on('pageerror',e=>{console.error(e);errors.push(e)})
await p.goto(require('url').pathToFileURL(process.cwd()+'/outputs/TomoSpace.html').href)
await p.click('#volumePanel > summary')
p.setDefaultTimeout(4000)
console.log(await p.locator('article').evaluateAll(a=>a.map(e=>[e.offsetLeft,e.offsetTop,e.clientWidth,e.clientHeight])))
for(let i=0;i<4;i++){await p.locator('article button[title^="Maximize"]').nth(i).click();assert.equal(await p.locator('article:visible').count(),1);await p.keyboard.press('Escape')}
for(let mode of [0,1,2,6,12]){
let b=Buffer.alloc(1152+9*7*5*({0:1,1:2,2:4,6:2,12:2})[mode]),end=mode===1?'BE':'LE'
for(let [i,n] of [[0,7],[1,9],[2,5],[3,mode],[16,2],[17,1],[18,3],[23,128]])b['writeInt32'+end](n,i*4)
b.write('MAP ',208);b[212]=end==='LE'?68:17
let offset=1152
for(let z=0;z<5;z++)for(let x=0;x<9;x++)for(let y=0;y<7;y++){
let n=x+2*y+10*z
offset=mode===0?b.writeInt8(n,offset):mode===2?b.writeFloatLE(n,offset):b['writeUInt16'+end](mode===12?0x5400+16*n:n,offset)}
await p.setInputFiles('#file',{name:mode+'.mrc',mimeType:'application/octet-stream',buffer:b})
await p.waitForFunction(m=>document.querySelector('small').textContent===m+'.mrc',mode)
assert.deepEqual(await p.evaluate(()=>D),[9,7,5])
let pixels=await p.evaluate(()=>views.filter(v=>v.a).map(v=>v.real.getContext('2d').getImageData(0,0,1,1).data[0]))
console.log(mode,pixels)
assert.deepEqual(pixels,[137,198,190])
await p.selectOption('#mode','Max');await p.fill('#depth','3');await p.locator('#depth').blur()
assert.equal(await p.evaluate(()=>views[0].real.getContext('2d').getImageData(0,0,1,1).data[0 ]),181)
await p.selectOption('#mode','Mean')
}
assert.equal(errors.length,0)
}finally{await browser.close()}})()


