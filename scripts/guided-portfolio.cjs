const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN})
  try{
    const page=await browser.newPage({viewport:{width:1280,height:900}})
    const owner='11111111111111111111111111111111'
    let count=0
    const position={source:{symbol:'BTC',basePositionLots:'1000',entryPriceUsd:'58000'},normalized:{units:'0.1',lots:'1000',notional:'6000000000',reference:'60000000000',unrealized:'200000000'}}
    const market={marketId:'fixture',title:'↓ $55,000',status:'open',tradable:true,rulesPrimary:'This market resolves to YES if the Binance BTC/USDT closing price at the end of the observation window is at or below $55000; otherwise it resolves to NO.',closeTime:String(Math.floor(Date.now()/1000)+86400)}
    let eventsPayload=[]
    let state='prior_touch_verified'
    let reasons=['Prior qualifying touch established or unknown']

    await page.route('**/api/workspace?**',async route=>{
      const view=new URL(route.request().url()).searchParams.get('view')
      const data={
        reference:{price:'60000',at:Date.now(),asset:'BTC'},
        events:eventsPayload,
        positions:{data:[]},
        balances:{address:owner,slot:123,refreshedAt:Date.now(),holdings:[],pricedCount:0,unpricedCount:0,totalPricedUsdMicro:'0',solLamports:'0',solUi:'0.0000',usdcMicro:'0',usdcUi:'0.00'},
        trader:{slot:123,accounts:Array.from({length:count},(_,index)=>({index,positions:[position]}))},
        analysis:{market,side:'YES',ref:{at:Date.now()},history:{state,reason:reasons.join(' '),cutoff:Date.now()+60000},cases:[],levels:[],plan:null,result:{suitable:false,horizon:{observationStart:0,observationEnd:0,protectStart:0,protectEnd:0,acquired:0,expiry:0,hedgeExit:null,cashAvailable:null,priorTouch:'unknown'},indicative:{asOf:Math.floor(Date.now()/1000)},quality:{eligible:false,reasons,basis:{reference:'Binance and Phoenix can diverge'}}}},
      }
      await route.fulfill({json:data[view]})
    })
    await page.addInitScript(()=>{
      const account={address:'11111111111111111111111111111111',publicKey:new Uint8Array(32),chains:['solana:mainnet'],features:['solana:signTransaction']}
      let accounts=[]
      const w={version:'1.0.0',name:'Controlled wallet',icon:'data:image/svg+xml,<svg/>',chains:account.chains,get accounts(){return accounts},features:{
        'standard:events':{version:'1.0.0',on:()=>()=>{}},
        'standard:connect':{version:'1.0.0',connect:async()=>({accounts:accounts=[account]})},
        'standard:disconnect':{version:'1.0.0',disconnect:async()=>{accounts=[]}},
        'solana:signTransaction':{version:'1.0.0',supportedTransactionVersions:[0,'legacy'],signTransaction:()=>{throw Error('Unexpected signing request')}},
      }}
      window.addEventListener('wallet-standard:app-ready',e=>e.detail.register(w))
    })

    await page.goto(process.env.UX_URL,{waitUntil:'networkidle'})
    // Entry: choose "Use my actual position" -> opens wallet picker -> connects -> lands in Stage 1 empty wallet
    await page.getByRole('button',{name:/Connect wallet & load positions/}).click()
    await page.getByRole('button',{name:/Controlled wallet/}).click()
    await page.getByText(/No active Phoenix perpetual positions/).waitFor()
    await page.getByText(/0.0000 SOL/).waitFor()
    assert.equal(await page.getByRole('button',{name:/Find protection options/}).count(),0)

    // Real single position appears -> enters Stage 1 with Observed wallet position
    count=1
    await page.getByRole('button',{name:/Refresh/}).first().click()
    await page.getByText(/Your observed BTC long/).waitFor()
    if(process.env.SCREENSHOT_DIR)await page.screenshot({path:process.env.SCREENSHOT_DIR+'/1280-real-position.png',fullPage:true})
    await page.getByRole('button',{name:/Find protection options/}).click()
    await page.getByRole('heading',{name:/You're holding a BTC long/}).waitFor()
    await page.getByText(/No live BTC market matches/).waitFor()

    // Multiple real positions selectable on Stage 1
    await page.getByRole('button',{name:/Edit position/}).click()
    count=2
    await page.getByRole('button',{name:/Refresh/}).first().click()
    await page.getByText(/Subaccount 1/).waitFor()
    await page.getByRole('button',{name:/BTC · 0.1/}).last().click()

    // Unsuitable live market produces a clear explanation (never a dead end, never Verified direct hedge, never Prepare unsigned hedge)
    eventsPayload=[market]
    await page.getByRole('button',{name:/Find protection options/}).click()
    await page.getByRole('button',{name:/Evaluate this hedge/}).first().click()
    await page.getByText('Unsuitable: not a verified hedge').waitFor()
    assert.equal(await page.locator('.status-chip',{hasText:'Scenario-compatible hedge'}).count(),0)
    await page.getByText(/qualifying price touch already occurred/i).waitFor()
    if(process.env.SCREENSHOT_DIR)await page.screenshot({path:process.env.SCREENSHOT_DIR+'/1280-unsuitable-hedge.png',fullPage:true})
    // Returning to Stage 2 must retain the Unsuitable badge on that candidate
    await page.getByRole('button',{name:/Choose another market/}).first().click()
    await page.getByText('Unsuitable: not a verified hedge').waitFor()
    await page.getByRole('button',{name:/Review why unsuitable/}).first().click()
    for(const reason of ['Observation history unknown','No positive ask','Stale or unknown book']){
      state='unknown';reasons=[reason]
      await page.getByRole('button',{name:/Re-check live book/}).click()
      await page.locator('.reason-list').getByText(reason,{exact:false}).first().waitFor()
      assert.equal(await page.getByRole('button',{name:'Prepare unsigned hedge'}).count(),0)
    }

    // Secondary Wallet & activity view remains accessible from the wallet menu and preserves recovery rehearsal
    await page.getByRole('button',{name:/1111…1111/}).click()
    await page.getByRole('menuitem',{name:'Wallet & activity'}).click()
    await page.getByText(/No confirmed EventShield fills/).waitFor()
    await page.getByText(/Explore recovery/).click()
    for(const action of ['prepare','authorize','submit','confirm','partial fill'])await page.getByRole('button',{name:'Simulate '+action,exact:true}).click()
    await page.getByText(/Keeper order still open/).waitFor()
    for(const action of ['terminal fill','prepare resized perp','decline'])await page.getByRole('button',{name:'Simulate '+action,exact:true}).click()
    await page.getByText(/Second leg declined/).waitFor()

    console.log('PASS: Controlled empty, real single/multi-position journey, unsuitable hedge handling, and recovery rehearsal passed')
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
