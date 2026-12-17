module.exports=async page=>{
 await page.waitForSelector('#galleryGrid:visible')
 await page.locator('#galleryGrid .cardNav[aria-disabled=false]').last().waitFor()
 await page.locator('#galleryGrid .cardNav').last().click()
 await page.waitForSelector('#gallery',{state:'hidden'})
}
