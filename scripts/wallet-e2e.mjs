import {chromium} from 'playwright-core'
import {Keypair} from '@solana/web3.js'
import bs58 from 'bs58'
import nacl from 'tweetnacl'

const BASE_URL=process.env.BASE_URL||'http://127.0.0.1:3099'
const CHROME_PATH=process.env.CHROME_BIN||'/home/noob/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome'

function assert(cond,msg){
  if(!cond)throw new Error('ASSERTION FAILED: '+msg)
}

async function run(){
  const browser=await chromium.launch({executablePath:CHROME_PATH,headless:true})
  try{
    // =========================================================================
    // TEST 1: Desktop Wallet Standard discovery, connect, after-connect UX,
    //         account menu (Esc/outside-click/disconnect), zero hydration errors
    // =========================================================================
    const desktopCtx=await browser.newContext({viewport:{width:1280,height:900}})
    const desktopPage=await desktopCtx.newPage()
    const consoleErrors=[]
    const pageErrors=[]
    desktopPage.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text())})
    desktopPage.on('pageerror',e=>pageErrors.push(e.message))

    const desktopKp=Keypair.generate()
    const desktopAddr=desktopKp.publicKey.toBase58()
    const desktopPubBytes=Array.from(desktopKp.publicKey.toBytes())

    // Mock workspace APIs so test runs deterministically without external RPC flakiness
    await desktopPage.route('**/api/workspace**',async route=>{
      const u=new URL(route.request().url())
      const view=u.searchParams.get('view')
      if(view==='reference')return route.fulfill({contentType:'application/json',body:JSON.stringify({price:'43200',at:Date.now()})})
      if(view==='events')return route.fulfill({contentType:'application/json',body:JSON.stringify([])})
      if(view==='balances')return route.fulfill({contentType:'application/json',body:JSON.stringify({solLamports:'129122533',solUi:'0.1291',usdcMicro:'10111997',usdcUi:'10.11'})})
      if(view==='trader')return route.fulfill({contentType:'application/json',body:JSON.stringify({slot:477260424,accounts:[]})})
      if(view==='positions')return route.fulfill({contentType:'application/json',body:JSON.stringify({data:[]})})
      return route.continue()
    })

    // Register a synthetic Wallet Standard wallet AFTER page load (tests late registration!)
    await desktopPage.goto(BASE_URL,{waitUntil:'networkidle'})
    await desktopPage.evaluate(({address,pubBytes})=>{
      const listeners=[]
      const account={
        address,
        publicKey:new Uint8Array(pubBytes),
        chains:['solana:mainnet'],
        features:['solana:signTransaction'],
      }
      const mockWallet={
        version:'1.0.0',
        name:'MockPhantom',
        icon:'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCI+PC9zdmc+',
        chains:['solana:mainnet'],
        accounts:[],
        features:{
          'standard:connect':{
            version:'1.0.0',
            async connect(){
              mockWallet.accounts=[account]
              listeners.forEach(fn=>fn({accounts:[account]}))
              return {accounts:[account]}
            },
          },
          'standard:disconnect':{
            version:'1.0.0',
            async disconnect(){
              mockWallet.accounts=[]
              listeners.forEach(fn=>fn({accounts:[]}))
            },
          },
          'standard:events':{
            version:'1.0.0',
            on(_type,fn){listeners.push(fn);return ()=>{const i=listeners.indexOf(fn);if(i>=0)listeners.splice(i,1)}},
          },
          'solana:signTransaction':{
            version:'1.0.0',
            supportedTransactionVersions:['legacy',0],
            async signTransaction(){return []},
          },
        },
      }
      const regFn=({register})=>register(mockWallet)
      window.dispatchEvent(new CustomEvent('wallet-standard:register-wallet',{detail:regFn}))
      window.addEventListener('wallet-standard:app-ready',e=>{e.detail.register(mockWallet)})
    },{address:desktopAddr,pubBytes:desktopPubBytes})

    await desktopPage.getByRole('button',{name:'Connect Wallet'}).click()
    await desktopPage.getByRole('dialog').waitFor()
    await desktopPage.getByRole('button',{name:/MockPhantom/}).click()

    // Connected button displays truncated address and My wallet activates automatically
    const shortDesktop=desktopAddr.slice(0,4)+'…'+desktopAddr.slice(-4)
    await desktopPage.getByRole('button',{name:new RegExp(shortDesktop)}).waitFor({timeout:5000})
    await desktopPage.getByText('0.1291 SOL').waitFor({timeout:5000})
    await desktopPage.getByText('$10.11').waitFor({timeout:5000})
    await desktopPage.getByRole('button',{name:/Inspect Phoenix registration/}).waitFor({timeout:5000})
    await desktopPage.getByRole('button',{name:/Simulate BTC exposure/}).waitFor({timeout:5000})

    // Account menu closes on Escape and disconnects cleanly
    await desktopPage.getByRole('button',{name:new RegExp(shortDesktop)}).click()
    await desktopPage.getByRole('menu').waitFor()
    await desktopPage.keyboard.press('Escape')
    await desktopPage.getByRole('menu').waitFor({state:'hidden'})

    await desktopPage.getByRole('button',{name:new RegExp(shortDesktop)}).click()
    await desktopPage.getByRole('menuitem',{name:'Disconnect'}).click()
    await desktopPage.getByRole('button',{name:'Connect Wallet'}).waitFor({timeout:5000})

    const hydrationErrors=consoleErrors.filter(e=>/hydrat|mismatch/i.test(e))
    assert(hydrationErrors.length===0,'Hydration errors detected: '+hydrationErrors.join('; '))
    assert(pageErrors.length===0,'Desktop page errors: '+pageErrors.join('; '))
    await desktopCtx.close()
    console.log('PASS [1/2]: Desktop Wallet Standard connect, after-connect balances/empty state, menu & disconnect, 0 hydration errors')

    // =========================================================================
    // TEST 2: Two Isolated Mobile Browser Contexts (Initiating Browser A vs
    //         Callback Delivery Browser B) via Encrypted Relay + Replay Reject
    // =========================================================================
    const mobileUA='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
    const ctxA=await browser.newContext({viewport:{width:390,height:844},userAgent:mobileUA,isMobile:true,hasTouch:true})
    const ctxB=await browser.newContext({viewport:{width:390,height:844},userAgent:mobileUA,isMobile:true,hasTouch:true})

    const pageA=await ctxA.newPage()
    const pageB=await ctxB.newPage()
    const mobileErrors=[]
    pageA.on('pageerror',e=>mobileErrors.push('A:'+e.message))
    pageB.on('pageerror',e=>mobileErrors.push('B:'+e.message))

    for(const p of [pageA,pageB]){
      await p.route('**/api/workspace**',async route=>{
        const u=new URL(route.request().url())
        const view=u.searchParams.get('view')
        if(view==='reference')return route.fulfill({contentType:'application/json',body:JSON.stringify({price:'43200',at:Date.now()})})
        if(view==='events')return route.fulfill({contentType:'application/json',body:JSON.stringify([])})
        if(view==='balances')return route.fulfill({contentType:'application/json',body:JSON.stringify({solLamports:'50000000',solUi:'0.0500',usdcMicro:'5000000',usdcUi:'5.00'})})
        if(view==='trader')return route.fulfill({contentType:'application/json',body:JSON.stringify({slot:477260424,accounts:[]})})
        if(view==='positions')return route.fulfill({contentType:'application/json',body:JSON.stringify({data:[]})})
        return route.continue()
      })
    }

    // Intercept outgoing Phantom universal link with HTTP 204 (leaves Context A open on EventShield, matching iOS Universal Link app handoff)
    let capturedPhantomUrl=null
    await pageA.route('https://phantom.com/ul/v1/connect**',async route=>{
      capturedPhantomUrl=route.request().url()
      await route.fulfill({status:204,body:''})
    })

    await pageA.goto(BASE_URL,{waitUntil:'networkidle'})
    await pageA.getByRole('button',{name:'Connect Wallet'}).click()
    await pageA.getByRole('dialog').waitFor()
    await pageA.getByRole('button',{name:/Phantom/}).click()

    // Wait for outgoing Phantom connect URL and verify Context A shows waiting state
    const waitStart=Date.now()
    while(!capturedPhantomUrl&&Date.now()-waitStart<5000){
      await pageA.waitForTimeout(100)
    }
    assert(capturedPhantomUrl,'Expected Context A to initiate Phantom universal link')
    await pageA.getByRole('heading',{name:'Waiting for Phantom'}).waitFor({timeout:5000})

    // Build encrypted wallet response for a synthetic throwaway Keypair
    const reqUrl=new URL(capturedPhantomUrl)
    const dappPub=bs58.decode(reqUrl.searchParams.get('dapp_encryption_public_key'))
    const redirectLink=new URL(reqUrl.searchParams.get('redirect_link'))
    const mobileKp=Keypair.generate()
    const mobileAddr=mobileKp.publicKey.toBase58()
    const walletBox=nacl.box.keyPair()
    const nonce=nacl.randomBytes(24)
    const encryptedData=nacl.box(
      new TextEncoder().encode(JSON.stringify({public_key:mobileAddr,session:'e2e-relay-session'})),
      nonce,
      dappPub,
      walletBox.secretKey
    )
    redirectLink.searchParams.set('phantom_encryption_public_key',bs58.encode(walletBox.publicKey))
    redirectLink.searchParams.set('nonce',bs58.encode(nonce))
    redirectLink.searchParams.set('data',bs58.encode(encryptedData))

    // Context B (COMPLETELY ISOLATED BROWSER!) receives the HTTPS wallet callback
    await pageB.goto(redirectLink.href,{waitUntil:'networkidle'})
    await pageB.getByRole('heading',{name:/Approval received\. Return to the browser where you started/}).waitFor({timeout:5000})

    // Verify Context B stripped query params and established NO session in its own storage
    assert(new URL(pageB.url()).search==='','Expected Context B to strip encrypted query params from URL')
    const ctxBSession=await pageB.evaluate(()=>localStorage.getItem('eventshield:mobile-session:v1'))
    assert(ctxBSession===null,'Callback delivery browser B must NEVER establish a wallet session')

    // Context A (the initiating browser!) automatically claims, decrypts locally, and connects!
    await pageA.evaluate(()=>window.dispatchEvent(new Event('focus')))
    const shortMobile=mobileAddr.slice(0,4)+'…'+mobileAddr.slice(-4)
    await pageA.getByRole('button',{name:new RegExp(shortMobile)}).waitFor({timeout:8000})
    await pageA.getByText('0.0500 SOL').waitFor({timeout:5000})

    // Replay protection: re-opening the same callback URL in Context B must NOT re-deposit
    await pageB.goto(redirectLink.href,{waitUntil:'networkidle'})
    await pageB.getByRole('heading',{name:/Wallet opened in a different browser/}).waitFor({timeout:5000})

    assert(mobileErrors.length===0,'Mobile E2E page errors: '+mobileErrors.join('; '))
    await ctxA.close()
    await ctxB.close()
    console.log('PASS [2/2]: Two-browser-context encrypted relay connect, Context B intermediary-only invariant, Context A auto-connect & replay rejection')
  }finally{
    await browser.close()
  }
}

run().catch(e=>{console.error(e);process.exit(1)})
