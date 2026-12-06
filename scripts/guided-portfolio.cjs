const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN})
 try{
 const page=await browser.newPage()
 const owner='11111111111111111111111111111111'
 let count=0
 const position={source:{symbol:'BTC',basePositionLots:'1000'},normalized:{units:'0.1',lots:'1000',notional:'6000000000',unrealized:'0'}}
 await page.route('**/api/workspace?**',async route=>{
 const view=new URL(route.request().url()).searchParams.get('view')
 const data={reference:{price:'60000',at:Date.now()},events:[],positions:{data:[]},balances:{address:owner,slot:123,refreshedAt:Date.now(),holdings:[],pricedCount:0,unpricedCount:0,totalPricedUsdMicro:'0',solLamports:'0',solUi:'0.0000',usdcMicro:'0',usdcUi:'0.00'},trader:{slot:123,accounts:Array.from({length:count},(_,index)=>({index,positions:[position]}))}}
 await route.fulfill({json:data[view]})
 })
 await page.addInitScript(()=>{
 const account={address:'11111111111111111111111111111111',publicKey:new Uint8Array(32),chains:['solana:mainnet'],features:['solana:signTransaction']}
 let accounts=[]
 const w={version:'1.0.0',name:'Controlled wallet',icon:'data:image/svg+xml,<svg/>',chains:account.chains,get accounts(){return accounts},features:{
 'standard:events':{version:'1.0.0',on:()=>()=>{}},
 'standard:connect':{version:'1.0.0',connect:async()=>({accounts:accounts=[account]})},
 'standard:disconnect':{version:'1.0.0',disconnect:async()=>{accounts=[]}},
 'solana:signTransaction':{version:'1.0.0',supportedTransactionVersions:[0,'legacy'],signTransaction:()=>{throw Error('Unexpected signing request')}}
 }}
 window.addEventListener('wallet-standard:app-ready',e=>e.detail.register(w))
 })
 await page.goto(process.env.UX_URL)
 await page.getByRole('button',{name:'Protect an existing trade'}).click()
 await page.getByRole('button',{name:'Connect Wallet',exact:true}).click()
 await page.getByRole('button',{name:/Controlled wallet/}).click()
 await page.getByText(/No active Phoenix perpetual positions/).waitFor()
 await page.getByText(/0.0000 SOL/).waitFor()
 assert.equal(await page.getByRole('heading',{name:'Protection sizing'}).count(),0)
 await page.screenshot({path:'empty-portfolio.png',fullPage:true})
 count=1
 await page.getByRole('button',{name:/Refresh/}).click()
 await page.getByRole('button',{name:'Find protection for this position'}).click()
 await page.getByRole('heading',{name:/0.1 BTC long/}).waitFor()
 await page.getByRole('button',{name:'Portfolio',exact:false}).first().click()
 count=2
 await page.getByRole('button',{name:/Refresh/}).click()
 await page.getByText(/Subaccount 1/).click()
 await page.getByRole('button',{name:/BTC · 0.1/}).last().click()
 await page.getByRole('button',{name:/Discover/}).first().click()
 await page.getByText(/No verified direct BTC hedge/).waitFor()
 const market={marketId:'fixture',title:'↓ $55,000',status:'open',rulesPrimary:'This market resolves to YES if the Binance BTC/USDT closing price at the end of the observation window is at or below $55000; otherwise it resolves to NO.',closeTime:String(Math.floor(Date.now()/1000)+86400)}
 let state='prior_touch_verified',reasons=['Prior qualifying touch established or unknown']
 await page.route('**/api/workspace?view=events**',r=>r.fulfill({json:[market]}))
 await page.route('**/api/workspace?view=analysis**',r=>r.fulfill({json:{market,side:'YES',ref:{at:Date.now()},history:{state,reason:reasons.join(' '),cutoff:Date.now()},cases:[],levels:[],plan:null,result:{suitable:false,quality:{eligible:false,reasons,basis:{reference:'Binance and Phoenix can diverge'}}}}}))
 await page.getByRole('button',{name:/Refresh/}).click()
 await page.getByText('↓ $55,000',{exact:false}).first().click()
 await page.getByRole('button',{name:/Assess contract/}).click()
 await page.getByText(/Unsuitable · qualifying touch/).waitFor()
 for(const reason of ['Observation history unknown','No positive ask','Stale or unknown book']){
 state='unknown';reasons=[reason]
 await page.getByRole('button',{name:/Refresh/}).click()
 await page.getByText(reason,{exact:true}).first().waitFor()
 assert.equal(await page.getByRole('button',{name:'Prepare unsigned hedge'}).count(),0)
 }
 await page.getByRole('button',{name:/Activity/}).first().click()
 await page.getByText(/No confirmed EventShield fills/).waitFor()
 await page.getByText(/Explore recovery/).click()
 for(const action of ['prepare','authorize','submit','confirm','partial fill'])await page.getByRole('button',{name:'Simulate '+action,exact:true}).click()
 await page.getByText(/Keeper order still open/).waitFor()
 for(const action of ['terminal fill','prepare resized perp','decline'])await page.getByRole('button',{name:'Simulate '+action,exact:true}).click()
 await page.getByText(/Second leg declined/).waitFor()
 console.log('Controlled empty, single and multiple position portfolios and no-match discovery passed')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
