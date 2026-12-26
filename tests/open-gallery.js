module.exports=async page=>{
 await page.evaluate(()=>importTail)
 await page.evaluate(()=>warmTask)
 await page.waitForFunction(()=>!!tomos.at(-1)?.stack)
 await page.evaluate(()=>navigateXY(tomos.length-1))
 await page.waitForSelector('#gallery',{state:'hidden'})
}
