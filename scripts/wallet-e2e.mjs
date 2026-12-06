import {chromium} from 'playwright-core'
import {Keypair} from '@solana/web3.js'
import bs58 from 'bs58'
import nacl from 'tweetnacl'

const BASE_URL=process.env.BASE_URL||'http://localhost:3099'
const CHROME_PATH=process.env.CHROME_BIN||'/home/noob/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome'
const MOBILE_UA='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

function assert(cond,msg){
  if(!cond)throw new Error('ASSERTION FAILED: '+msg)
}

async function mockWorkspace(page,solUi='0.1291',usdcUi='10.11'){
  await page.route('**/api/workspace**',async route=>{
    const u=new URL(route.request().url())
    const view=u.searchParams.get('view')
    const asset=u.searchParams.get('asset')||'BTC'
    if(view==='reference'){
      const prices={BTC:'43200',ETH:'2550',SOL:'125'}
      return route.fulfill({contentType:'application/json',body:JSON.stringify({price:prices[asset]||'43200',at:Date.now(),asset})})
    }
    if(view==='events')return route.fulfill({contentType:'application/json',body:JSON.stringify([
      {marketId:'POLY-1339768',title:'↓ 40,000',status:'open',tradable:true,closeTime:String(Math.floor(Date.now()/1000)+86400*30),rulesPrimary:'This market resolves to YES if the Binance BTC/USDT price touches or falls below $40,000 between November 24, 2025, 14:00 and December 31, 2026, 23:59 in the ET timezone; otherwise it resolves to NO.'},
      {marketId:'POLY-MACRO-1',title:'Fed cuts rates by 25 bps',status:'open',tradable:true,closeTime:String(Math.floor(Date.now()/1000)+86400*30),rulesPrimary:'Resolves to YES if the FOMC cuts the federal funds target range by 25 bps.'},
    ])})
    if(view==='balances')return route.fulfill({contentType:'application/json',body:JSON.stringify({
      address:u.searchParams.get('owner'),slot:478000001,refreshedAt:Date.now(),
      totalPricedUsdMicro:'19150000',pricedCount:2,unpricedCount:1,
      solLamports:'129122533',solUi,usdcMicro:'10111997',usdcUi,
      holdings:[
        {mint:'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',symbol:'USDC',name:'USD Coin',program:'spl-token',decimals:6,rawAmount:'10111997',uiAmount:usdcUi,priceStatus:'priced',unitPriceMicro:'1000000',usdValueMicro:'10111997',accountCount:1},
        {mint:'native:SOL',symbol:'SOL',name:'Solana',program:'native',decimals:9,rawAmount:'129122533',uiAmount:solUi,priceStatus:'priced',unitPriceMicro:'70000000',usdValueMicro:'9038003',accountCount:1},
        {mint:'Unpriced11111111111111111111111111111111111',symbol:'Unpr…1111',name:'Unknown SPL Token',program:'token-2022',decimals:6,rawAmount:'50000000',uiAmount:'50',priceStatus:'unpriced',unitPriceMicro:null,usdValueMicro:null,accountCount:1},
      ],
    })})
    if(view==='trader')return route.fulfill({contentType:'application/json',body:JSON.stringify({slot:477260424,accounts:[]})})
    if(view==='positions')return route.fulfill({contentType:'application/json',body:JSON.stringify({data:[]})})
    return route.continue()
  })
}

function buildEncryptedConnectCallback(capturedUrl,walletName){
  const reqUrl=new URL(capturedUrl)
  const dappPub=bs58.decode(reqUrl.searchParams.get('dapp_encryption_public_key'))
  const redirectLink=new URL(reqUrl.searchParams.get('redirect_link'))
  const kp=Keypair.generate()
  const address=kp.publicKey.toBase58()
  const walletBox=nacl.box.keyPair()
  const nonce=nacl.randomBytes(24)
  const encryptedData=nacl.box(
    new TextEncoder().encode(JSON.stringify({public_key:address,session:'e2e-'+walletName.toLowerCase()})),
    nonce,
    dappPub,
    walletBox.secretKey
  )
  redirectLink.searchParams.set(walletName.toLowerCase()+'_encryption_public_key',bs58.encode(walletBox.publicKey))
  redirectLink.searchParams.set('nonce',bs58.encode(nonce))
  redirectLink.searchParams.set('data',bs58.encode(encryptedData))
  return {address,redirectHref:redirectLink.href}
}

async function run(){
  const browser=await chromium.launch({executablePath:CHROME_PATH,headless:true})
  try{
    // =========================================================================
    // TEST 0: Complete Wallet-Free Beginner Journey (390px Mobile, All Tabs)
    // =========================================================================
    for(const width of [390,1280]){
    const journeyCtx=await browser.newContext({viewport:{width,height:844},userAgent:MOBILE_UA,isMobile:width===390,hasTouch:width===390})
    const jPage=await journeyCtx.newPage()
    const jErrors=[]
    jPage.on('pageerror',e=>jErrors.push(e.message))
    await mockWorkspace(jPage)
    const checkFit=async(label)=>{
      const ov=await jPage.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)
      if(process.env.SCREENSHOT_DIR)await jPage.screenshot({path:process.env.SCREENSHOT_DIR+'/'+width+'-'+label.replace(/[^a-z0-9-]/gi,'-')+'.png'})
      assert(ov<=4,'Mobile horizontal overflow on '+label+': '+ov+'px')
    }
    await jPage.goto(BASE_URL,{waitUntil:'networkidle'})
    await jPage.getByText(/A perpetual trade gains or loses/).waitFor({timeout:5000})
    await jPage.getByText('Read-only · Live execution disabled').waitFor({timeout:5000})
    await checkFit('Start')
    // Complete entire BTC sample walkthrough without connecting a wallet
    await jPage.getByRole('button',{name:/Try a sample trade/}).click()
    await jPage.getByText('Simulated position').waitFor({timeout:5000})
    await jPage.getByText('No wallet required · Execution disabled').waitFor({timeout:5000})
    await checkFit('Sample step 1-2')
    await jPage.getByRole('button',{name:'−10%'}).click()
    await jPage.getByRole('button',{name:/Step 3: Explore protection/}).click()
    await jPage.getByText(/A prediction contract costs less than \$1/).waitFor({timeout:5000})
    await checkFit('Sample step 3')
    await jPage.getByRole('button',{name:/Simulated example/}).first().click()
    await jPage.getByText('Simulated contract & depth').waitFor({timeout:5000})
    await jPage.getByText('Indicative estimate · Not a confirmed fill').waitFor({timeout:5000})
    await jPage.getByRole('button',{name:/I have a protection budget/}).click()
    await jPage.getByRole('button',{name:/I want to cover part of my potential loss/}).click()
    await jPage.getByText('Requested protection').waitFor({timeout:5000})
    await jPage.getByText('Actual attainable protection').waitFor({timeout:5000})
    await jPage.getByText('Unprotected scenario loss').waitFor({timeout:5000})
    await jPage.getByText('If prediction wins (remaining loss)').waitFor({timeout:5000})
    await jPage.getByText('If prediction does not pay').waitFor({timeout:5000})
    await checkFit('Sample step 4-5')
    // Follow next-step CTA directly into Discover (no dead ends)
    await jPage.getByRole('button',{name:/Explore live BTC markets/}).click()
    await jPage.getByText('Verified direct BTC hedges').waitFor({timeout:5000})
    await jPage.getByText('Research only — not a verified hedge').first().waitFor({timeout:5000})
    await checkFit('Discover')
    // Navigate to Protection, Portfolio, and Activity tabs on mobile
    await jPage.getByRole('button',{name:/Protection/}).click()
    await jPage.getByText('Preview only · Execution disabled').waitFor({timeout:5000})
    await jPage.getByRole('button',{name:/Preview only · Submission disabled/}).waitFor({timeout:5000})
    await checkFit('Protection')
    await jPage.getByRole('button',{name:/Portfolio/}).click()
    await jPage.getByText('Simulated exposure').first().waitFor({timeout:5000})
    await checkFit('Portfolio')
    await jPage.getByRole('button',{name:/Activity/}).click()
    await jPage.getByText(/No confirmed EventShield fills/).waitFor({timeout:5000})
    await checkFit('Activity')
    assert(jErrors.length===0,'Beginner journey page errors: '+jErrors.join('; '))
    await journeyCtx.close()
    }
    console.log('PASS [0/4]: Complete wallet-free beginner journey across all 6 tabs & 5 steps at 390px mobile (0 overflow, 0 errors)')

    // =========================================================================
    // TEST 1: Desktop Wallet Standard discovery, connect, after-connect UX,
    //         account menu (Esc + disconnect), zero hydration errors
    // =========================================================================
    const desktopCtx=await browser.newContext({viewport:{width:1280,height:900}})
    const desktopPage=await desktopCtx.newPage()
    const consoleErrors=[]
    const pageErrors=[]
    desktopPage.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text())})
    desktopPage.on('pageerror',e=>pageErrors.push(e.message))
    await mockWorkspace(desktopPage)

    const desktopKp=Keypair.generate()
    const desktopAddr=desktopKp.publicKey.toBase58()
    const desktopPubBytes=Array.from(desktopKp.publicKey.toBytes())

    await desktopPage.goto(BASE_URL,{waitUntil:'networkidle'})
    await desktopPage.evaluate(({address,pubBytes})=>{
      const listeners=[]
      const account={address,publicKey:new Uint8Array(pubBytes),chains:['solana:mainnet'],features:['solana:signTransaction']}
      const mockWallet={
        version:'1.0.0',name:'MockPhantom',
        icon:'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCI+PC9zdmc+',
        chains:['solana:mainnet'],accounts:[],
        features:{
          'standard:connect':{version:'1.0.0',async connect(){mockWallet.accounts=[account];listeners.forEach(fn=>fn({accounts:[account]}));return {accounts:[account]}}},
          'standard:disconnect':{version:'1.0.0',async disconnect(){mockWallet.accounts=[];listeners.forEach(fn=>fn({accounts:[]}))}},
          'standard:events':{version:'1.0.0',on(_t,fn){listeners.push(fn);return ()=>{const i=listeners.indexOf(fn);if(i>=0)listeners.splice(i,1)}}},
          'solana:signTransaction':{version:'1.0.0',supportedTransactionVersions:['legacy',0],async signTransaction(){return []}},
        },
      }
      const regFn=({register})=>register(mockWallet)
      window.dispatchEvent(new CustomEvent('wallet-standard:register-wallet',{detail:regFn}))
      window.addEventListener('wallet-standard:app-ready',e=>{e.detail.register(mockWallet)})
    },{address:desktopAddr,pubBytes:desktopPubBytes})

    await desktopPage.getByRole('button',{name:'Connect Wallet'}).click()
    await desktopPage.getByRole('dialog').waitFor()
    await desktopPage.getByRole('button',{name:/MockPhantom/}).click()

    const shortDesktop=desktopAddr.slice(0,4)+'…'+desktopAddr.slice(-4)
    await desktopPage.getByRole('button',{name:new RegExp(shortDesktop)}).waitFor({timeout:5000})
    await desktopPage.getByText('0.1291 SOL').first().waitFor({timeout:5000})
    await desktopPage.getByText('$10.11').first().waitFor({timeout:5000})
    await desktopPage.getByText('Price unavailable').waitFor({timeout:5000})
    await desktopPage.getByRole('button',{name:/Try a sample trade/}).waitFor({timeout:5000})
    if(process.env.SCREENSHOT_DIR)for(const width of [390,1280]){
      await desktopPage.setViewportSize({width,height:900});await desktopPage.screenshot({path:process.env.SCREENSHOT_DIR+'/'+width+'-populated.png',fullPage:true})
    }
    // Verify Discover shows both Verified direct hedges and Research-only markets
    await desktopPage.getByRole('button',{name:/Discover/}).click()
    await desktopPage.getByText('Verified direct BTC hedges').waitFor({timeout:5000})
    await desktopPage.getByText('Research only — not a verified hedge').first().waitFor({timeout:5000})
    // Verify Guided Walkthrough (multi-asset ETH + BTC budget/loss-offset sizing) at 390px mobile width
    await desktopPage.setViewportSize({width:390,height:844})
    await desktopPage.getByRole('button',{name:/Sample/}).click()
    await desktopPage.getByLabel('Asset').selectOption('ETH')
    await desktopPage.getByText(/ETH risk simulation mode/).waitFor({timeout:5000})
    await desktopPage.getByLabel('Asset').selectOption('BTC')
    await desktopPage.getByRole('button',{name:/Step 3: Explore protection/}).click()
    await desktopPage.getByRole('button',{name:/Simulated example/}).first().click()
    await desktopPage.getByRole('button',{name:/I have a protection budget/}).click()
    await desktopPage.getByRole('button',{name:/I want to cover part of my potential loss/}).click()
    await desktopPage.getByText('Actual attainable protection').waitFor({timeout:5000})
    const overflow=await desktopPage.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)
    assert(overflow<=4,'Mobile horizontal overflow detected: '+overflow+'px')
    await desktopPage.setViewportSize({width:1280,height:900})

    await desktopPage.getByRole('button',{name:new RegExp(shortDesktop)}).click()
    await desktopPage.getByRole('menu').waitFor()
    await desktopPage.keyboard.press('Escape')
    await desktopPage.getByRole('menu').waitFor({state:'hidden'})
    await desktopPage.getByRole('button',{name:new RegExp(shortDesktop)}).click()
    await desktopPage.getByRole('menuitem',{name:'Disconnect'}).click()
    await desktopPage.getByRole('button',{name:'Connect Wallet'}).waitFor({timeout:5000})

    const hydrationErrors=consoleErrors.filter(e=>/hydrat|mismatch/i.test(e))
    assert(hydrationErrors.length===0,'Hydration errors: '+hydrationErrors.join('; '))
    assert(pageErrors.length===0,'Desktop page errors: '+pageErrors.join('; '))
    await desktopCtx.close()
    console.log('PASS [1/4]: Desktop Wallet Standard connect, balances/empty state, menu & disconnect, 0 hydration errors')

    // =========================================================================
    // TEST 2: Same-Browser Mobile Connect (Default Browser Return) — Phantom
    // =========================================================================
    const sameCtx=await browser.newContext({viewport:{width:390,height:844},userAgent:MOBILE_UA,isMobile:true,hasTouch:true})
    const samePage=await sameCtx.newPage()
    await mockWorkspace(samePage,'0.2500','25.00')
    let samePhantomUrl=null
    await samePage.route('https://phantom.com/ul/v1/connect**',async route=>{
      samePhantomUrl=route.request().url()
      await route.fulfill({status:204,body:''})
    })
    await samePage.goto(BASE_URL,{waitUntil:'networkidle'})
    await samePage.getByRole('button',{name:'Connect Wallet'}).click()
    const sameLink=samePage.getByRole('link',{name:/Phantom/}).first()
    const sameHref=await sameLink.getAttribute('href')
    assert(sameHref&&sameHref.startsWith('https://phantom.com/ul/v1/connect?'),'Expected native Phantom universal-link anchor')
    await sameLink.click()
    while(!samePhantomUrl)await samePage.waitForTimeout(50)
    const sameCb=buildEncryptedConnectCallback(samePhantomUrl,'Phantom')
    // Same browser receives callback directly on /wallet-callback -> redirects back to / connected!
    await samePage.goto(sameCb.redirectHref,{waitUntil:'networkidle'})
    const shortSame=sameCb.address.slice(0,4)+'…'+sameCb.address.slice(-4)
    await samePage.getByRole('button',{name:new RegExp(shortSame)}).waitFor({timeout:5000})
    await samePage.getByText('0.2500 SOL').first().waitFor({timeout:5000})
    // Disconnect cleanly
    await samePage.getByRole('button',{name:new RegExp(shortSame)}).click()
    await samePage.getByRole('menuitem',{name:'Disconnect'}).click()
    await samePage.getByRole('button',{name:'Connect Wallet'}).waitFor({timeout:5000})
    await sameCtx.close()
    console.log('PASS [2/4]: Mobile same-browser (default browser) Phantom connect, identity & disconnect')

    // =========================================================================
    // TESTS 3 & 4: Two Isolated Mobile Browser Contexts (Non-Default Initiating
    //              Browser A vs Callback Delivery Browser B) — Phantom & Solflare
    // =========================================================================
    let idx=3
    for(const walletName of ['Phantom','Solflare']){
      const urlPrefix=walletName==='Phantom'?'https://phantom.com/ul/v1/connect**':'https://solflare.com/ul/v1/connect**'
      const ctxA=await browser.newContext({viewport:{width:390,height:844},userAgent:MOBILE_UA,isMobile:true,hasTouch:true})
      const ctxB=await browser.newContext({viewport:{width:390,height:844},userAgent:MOBILE_UA,isMobile:true,hasTouch:true})
      const pageA=await ctxA.newPage()
      const pageB=await ctxB.newPage()
      const errors=[]
      pageA.on('pageerror',e=>errors.push('A:'+e.message))
      pageB.on('pageerror',e=>errors.push('B:'+e.message))
      await mockWorkspace(pageA,'0.0500','5.00')
      await mockWorkspace(pageB,'0.0500','5.00')

      let capturedUrl=null
      await pageA.route(urlPrefix,async route=>{
        capturedUrl=route.request().url()
        await route.fulfill({status:204,body:''})
      })

      await pageA.goto(BASE_URL,{waitUntil:'networkidle'})
      await pageA.getByRole('button',{name:'Connect Wallet'}).click()
      await pageA.getByRole('dialog').waitFor()
      const walletLink=pageA.getByRole('link',{name:new RegExp(walletName)}).first()
      const expectedPrefix=walletName==='Phantom'?'https://phantom.com/ul/v1/connect?':'https://solflare.com/ul/v1/connect?'
      const href=await walletLink.getAttribute('href')
      assert(href&&href.startsWith(expectedPrefix),'Expected native '+walletName+' universal-link anchor, got '+href)
      await walletLink.click()
      const start=Date.now()
      while(!capturedUrl&&Date.now()-start<5000)await pageA.waitForTimeout(50)
      assert(capturedUrl,'Expected Context A to initiate '+walletName+' universal link')
      await pageA.getByRole('heading',{name:'Waiting for '+walletName}).waitFor({timeout:5000})

      const cb=buildEncryptedConnectCallback(capturedUrl,walletName)

      // Isolated Context B receives callback, acts ONLY as delivery intermediary
      await pageB.goto(cb.redirectHref,{waitUntil:'networkidle'})
      await pageB.getByRole('heading',{name:/Approval received\. Return to the browser where you started/}).waitFor({timeout:5000})
      assert(new URL(pageB.url()).search==='','Expected Context B to strip query params')
      const ctxBSession=await pageB.evaluate(()=>localStorage.getItem('eventshield:mobile-session:v1'))
      assert(ctxBSession===null,'Context B must NEVER establish a wallet session')

      // Initiating Context A claims, decrypts locally, connects, verifies identity & disconnects
      await pageA.evaluate(()=>window.dispatchEvent(new Event('focus')))
      const shortAddr=cb.address.slice(0,4)+'…'+cb.address.slice(-4)
      await pageA.getByRole('button',{name:new RegExp(shortAddr)}).waitFor({timeout:8000})
      await pageA.getByText('0.0500 SOL').first().waitFor({timeout:5000})
      await pageA.getByRole('button',{name:new RegExp(shortAddr)}).click()
      await pageA.getByRole('menuitem',{name:'Disconnect'}).click()
      await pageA.getByRole('button',{name:'Connect Wallet'}).waitFor({timeout:5000})

      // Replay rejected in Context B
      await pageB.goto(cb.redirectHref,{waitUntil:'networkidle'})
      await pageB.getByRole('heading',{name:/Wallet opened in a different browser/}).waitFor({timeout:5000})

      assert(errors.length===0,walletName+' mobile E2E errors: '+errors.join('; '))
      await ctxA.close()
      await ctxB.close()
      console.log('PASS ['+idx+'/4]: Two-browser-context '+walletName+' encrypted relay, Context B intermediary-only, Context A recovery, disconnect & replay rejection')
      idx++
    }
  }finally{
    await browser.close()
  }
}

run().catch(e=>{console.error(e);process.exit(1)})
