const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true})
 try{
 for(const width of [1280,390]){
 const page=await browser.newPage({viewport:{width,height:850}})
 const writes=[],errors=[]
 page.on('request',r=>{if(r.method()==='POST')writes.push(r.url())})
 page.on('pageerror',e=>errors.push(e.message)); await page.goto(process.env.UX_URL||'http://localhost:3074')
 await page.getByRole('button',{name:'Try a sample protection strategy'}).click()
 await page.getByRole('heading',{name:'Choose your trade'}).waitFor(); await page.locator('main select').first().selectOption(width===390?'short':'long')
 await page.getByRole('button',{name:'Choose adverse move'}).click()
 await page.getByRole('button',{name:'Find matching hedge'}).click()
 await page.getByRole('button',{name:'Compare outcomes'}).click()
 await page.getByText('the perp alone returns',{exact:false}).waitFor()
 assert.match(await page.locator('main').innerText(),/-\$500\.00/)
 console.log(await page.locator('main section').innerText()); await page.screenshot({path:'sample-'+width+'.png',fullPage:true})
 await page.getByLabel('BTC closing scenario').selectOption('Recovery before close')
 assert.match(await page.locator('main').innerText(),/At \$60,000\.00/)
 await page.getByRole('button',{name:'Back',exact:true}).click()
 await page.getByLabel('Maximum hedge budget').selectOption('4')
 await page.getByRole('button',{name:'Compare outcomes'}).click()
 await page.getByText(/cannot meet the minimum/).waitFor()
 await page.getByRole('button',{name:'Finish walkthrough'}).click()
 assert.equal(writes.length,0); assert.deepEqual(errors,[])
 await page.close()
 console.log(width+'px walkthrough passed')
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})


