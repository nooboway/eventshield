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
    if(view==='events'){
      const closeTime=String(Math.floor(Date.now()/1000)+86400*30)
      return route.fulfill({contentType:'application/json',body:JSON.stringify([
        {marketId:'POLY-1339768',title:'↓ 40,000',status:'open',tradable:true,closeTime,pricing:{buyYesPriceUsd:'180000',buyNoPriceUsd:'820000'},rulesPrimary:'This market resolves to YES if the Binance BTC/USDT closing price at the end of the observation window is at or below $40000; otherwise it resolves to NO.'},
        {marketId:'POLY-701504',title:'↓ 25,000',status:'open',tradable:true,closeTime,pricing:{buyYesPriceUsd:'71000',buyNoPriceUsd:'929000'},rulesPrimary:'This market will immediately resolve to "Yes" if any Binance 1 minute candle for Bitcoin (BTC/USDT) between November 24, 2025, 14:00 and December 31, 2026, 23:59 in the ET timezone has a final "Low" price equal to or lower than the price specified in the title. Otherwise, this market will resolve to "No."\n\nThe resolution source for this market is Binance, specifically the BTC/USDT "Low" prices available at https://www.binance.com/en/trade/BTC_USDT, with the chart settings on "1m" for one-minute candles selected on the top bar.\n\nPlease note that the outcome of this market depends solely on the price data from the Binance BTC/USDT trading pair. Prices from other exchanges, different trading pairs, or spot markets will not be considered for the resolution of this market.'},
        {marketId:'POLY-MACRO-1',title:'Fed cuts rates by 25 bps',status:'open',tradable:true,closeTime,rulesPrimary:'Resolves to YES if the FOMC cuts the federal funds target range by 25 bps.'},
      ])})
    }
    if(view==='analysis'){
      const id=u.searchParams.get('id')||'POLY-1339768'
      const nowSec=Math.floor(Date.now()/1000)
      const closeTime=String(nowSec+86400*30)
      const is25k=id==='POLY-701504'
      const market=is25k
        ? {marketId:'POLY-701504',title:'↓ 25,000',status:'open',result:null,tradable:true,openTime:String(nowSec-3600),closeTime,rulesPrimary:'This market will immediately resolve to "Yes" if any Binance 1 minute candle for Bitcoin (BTC/USDT) between November 24, 2025, 14:00 and December 31, 2026, 23:59 in the ET timezone has a final "Low" price equal to or lower than the price specified in the title. Otherwise, this market will resolve to "No."\n\nThe resolution source for this market is Binance, specifically the BTC/USDT "Low" prices available at https://www.binance.com/en/trade/BTC_USDT, with the chart settings on "1m" for one-minute candles selected on the top bar.\n\nPlease note that the outcome of this market depends solely on the price data from the Binance BTC/USDT trading pair. Prices from other exchanges, different trading pairs, or spot markets will not be considered for the resolution of this market.'}
        : {marketId:'POLY-1339768',title:'↓ 40,000',status:'open',result:null,tradable:true,openTime:String(nowSec-3600),closeTime,rulesPrimary:'This market resolves to YES if the Binance BTC/USDT closing price at the end of the observation window is at or below $40000; otherwise it resolves to NO.'}
      return route.fulfill({contentType:'application/json',body:JSON.stringify({
        market,side:'YES',ref:{price:'43200',at:Date.now()},
        levels:is25k?[{ask:'71000',size:'5000000000'}]:[{ask:'180000',size:'1500000000'}],
        history:{state:'no_prior_touch_verified',reason:'Verified contiguous Binance candles',cutoff:Date.now()+60000},
        cases:[],plan:null,
        result:{
          suitable:true,
          horizon:{observationStart:nowSec-3600,observationEnd:nowSec+86400*30,protectStart:nowSec,protectEnd:nowSec+86400*30,acquired:nowSec,expiry:nowSec+86400*30,hedgeExit:null,cashAvailable:null,priorTouch:'no'},
          indicative:{asOf:nowSec},
          quality:{eligible:true,reasons:[],basis:{reference:'Binance and Phoenix can diverge'}},
        },
      })})
    }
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
    // TEST 0: Complete 3-Stage Wallet-Free Journey (390px Mobile & 1280px Desktop)
    // =========================================================================
    for(const width of [390,1280]){
    const journeyCtx=await browser.newContext({viewport:{width,height:844},userAgent:MOBILE_UA,isMobile:width===390,hasTouch:width===390})
    const jPage=await journeyCtx.newPage()
    const jErrors=[]
    jPage.on('pageerror',e=>jErrors.push(e.message))
    await mockWorkspace(jPage)
    const checkFit=async(label)=>{
      const ov=await jPage.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)
      const hasEmDash=await jPage.evaluate(()=>document.body.innerText.includes('\u2014'))
      assert(!hasEmDash,'Visible em dash found on '+width+'px '+label)
      if(process.env.SCREENSHOT_DIR)await jPage.screenshot({path:process.env.SCREENSHOT_DIR+'/'+width+'-'+label.replace(/[^a-z0-9-]/gi,'-')+'.png',fullPage:true})
      assert(ov<=4,'Horizontal overflow on '+width+'px '+label+': '+ov+'px')
    }
    await jPage.goto(BASE_URL,{waitUntil:'networkidle'})
    await jPage.getByRole('heading',{name:/Protect a perpetual trade/}).waitFor({timeout:5000})
    assert(await jPage.locator('header').getByRole('button',{name:/Wallet & activity|Activity/i}).count()===0,'Header must not show redundant Activity button')
    await jPage.getByText('Read-only · Live execution disabled',{exact:true}).waitFor({timeout:5000})
    await jPage.getByRole('button',{name:/Start with a sample position/}).waitFor({timeout:5000})
    await jPage.getByRole('button',{name:/Connect wallet & load positions/}).waitFor({timeout:5000})
    await checkFit('entry')

    // Stage 1: Position & adverse scenario (wallet-free) — edit size & adverse move
    await jPage.getByRole('button',{name:/Start with a sample position/}).click()
    await jPage.getByRole('heading',{name:/Your position/}).waitFor({timeout:5000})
    await jPage.getByText('Simulated position').waitFor({timeout:5000})
    await jPage.getByLabel('Position size (BTC)').fill('0.25')
    // Verify Entry price and Reference price are independent and explained clearly
    await jPage.getByText(/Entry price, custom reference/).click()
    await jPage.getByText(/Entry price is the price where you opened the trade/).waitFor({timeout:5000})
    const entryField=jPage.getByLabel('Entry price (USD)')
    const refField=jPage.getByLabel('Reference price (USD)')
    const initEntry=await entryField.inputValue()
    await refField.fill('45000')
    assert(await entryField.inputValue()===initEntry,'Editing reference price must NOT change entry price')
    await entryField.fill('41000')
    assert(await refField.inputValue()==='45000','Editing entry price must NOT change reference price')
    await refField.fill('43200')
    // Verify permanent non-editable "x" suffix on leverage input across 1, 5, 10, 20 & cleared state
    const levField=jPage.getByLabel('Assumed leverage',{exact:true})
    const levSuffix=jPage.locator('.input-suffix-box .input-suffix')
    assert(await levSuffix.textContent()==='x','Expected fixed x suffix on leverage input')
    for(const val of ['1','5','10','20','','10']){
      await levField.focus()
      await levField.fill(val)
      assert(await levField.inputValue()===val,'Leverage input must hold only numeric value '+val)
      assert(await levSuffix.isVisible(),'Fixed x suffix must stay visible for value "'+val+'"')
    }
    await checkFit('stage1-leverage-light')
    await jPage.getByRole('button',{name:/Color theme:/}).click()
    await jPage.getByRole('menuitemradio',{name:/Dark/}).click()
    await checkFit('stage1-leverage-dark')
    await jPage.getByRole('button',{name:/Color theme:/}).click()
    await jPage.getByRole('menuitemradio',{name:/Light/}).click()
    await levField.fill('2')
    await jPage.getByRole('button',{name:'−10%'}).click()
    await checkFit('stage1-position')

    // Stage 2: Direct BTC hedge candidates must NOT claim "Verified direct hedge" before Stage 3 checks
    await jPage.getByRole('button',{name:/Find protection options/}).click()
    await jPage.getByRole('heading',{name:/You're modeling a BTC long/}).waitFor({timeout:5000})
    await jPage.getByText('Direct BTC hedge candidates').waitFor({timeout:5000})
    await jPage.getByText('Suitability check runs next').first().waitFor({timeout:5000})
    assert(await jPage.locator('.status-chip',{hasText:'Scenario-compatible hedge'}).count()===0,'Unchecked candidate must not display Scenario-compatible hedge badge')
    await jPage.getByText('BTC closes at or below $40,000.00').waitFor({timeout:5000})
    await jPage.getByText('Research only: not a verified hedge').first().waitFor({timeout:5000})
    await checkFit('stage2-options')

    // Stage 3: Evaluate live BTC hedge -> passes suitability -> verify rapid slider interaction causes ZERO extra analysis refetches & ZERO flicker
    let analysisReqCount=0
    jPage.on('request',req=>{
      if(req.url().includes('view=analysis')||req.url().includes('view=events'))analysisReqCount++
    })
    await jPage.getByRole('button',{name:/Evaluate this hedge/}).first().click()
    await jPage.getByRole('heading',{name:/Your protection plan/}).waitFor({timeout:5000})
    await jPage.getByText('Scenario-compatible hedge · Live indicative book').waitFor({timeout:5000})
    await jPage.getByText('Hypothetical outcome · Execution disabled').waitFor({timeout:5000})

    // Stage 3: Verify 4 financial summary cards in exact order + rapid budget & percentage calculator tests
    const cardLabels=await jPage.locator('.calc-card .calc-card-label').allTextContents()
    assert(
      cardLabels.length===4 &&
      cardLabels[0]==='Target net protection' &&
      cardLabels[1]==='Estimated cost' &&
      cardLabels[2]==='Approximate YES contracts' &&
      cardLabels[3]==='Modeled loss',
      'Unexpected 4-card calculator labels/order: '+JSON.stringify(cardLabels)
    )

    // Mode A (Budget): rapid 10-step slider drag below full-protection cost ($239.98) -> 0 network refetches, 0 flicker
    await jPage.getByRole('button',{name:/I have a protection budget/}).click()
    const countBeforeSlider=analysisReqCount
    const budgetSlider=jPage.getByLabel('Maximum protection budget ($)')
    for(const val of ['15','25','40','60','80','100','140','180','200','220']){
      await budgetSlider.fill(val)
      assert(await jPage.getByText(/Checking live order-book depth/).count()===0,'Slider must never flash loading state at budget '+val)
    }
    assert(analysisReqCount===countBeforeSlider,'Rapid slider movement triggered unexpected network requests: '+(analysisReqCount-countBeforeSlider))
    assert(await jPage.locator('[data-calc="cost"] .calc-card-val').textContent()==='$220.00','Expected $220.00 cost at $220 budget slider')
    await jPage.getByText('Budget limits protection').waitFor({timeout:5000})
    await checkFit('stage3-budget-below')

    // Mode A (Budget): increase budget ABOVE full-protection cost ($300 & $350 > $239.97) -> stops spending at $239.97 and explains why
    await budgetSlider.fill('300')
    assert(await jPage.locator('[data-calc="cost"] .calc-card-val').textContent()==='$239.97','Budget above full cost must not overspend beyond $239.97')
    await jPage.getByText('Protection target reached').waitFor({timeout:5000})
    await jPage.getByText(/remaining \$60\.03 of your budget is not needed/).waitFor({timeout:5000})
    await checkFit('stage3-budget-above')
    await budgetSlider.fill('350')
    assert(await jPage.locator('[data-calc="cost"] .calc-card-val').textContent()==='$239.97','Further budget increase ($350) must still keep exact $239.97 cost')
    await jPage.getByText(/remaining \$110\.03 of your budget is not needed/).waitFor({timeout:5000})

    // Mode B (Coverage): verify 25%, 50%, 75%, 100% scale Target, Cost, and Contracts monotonically with 0 refetches
    await jPage.getByRole('button',{name:/I want to cover part of my potential loss/}).click()
    const pctSlider=jPage.getByLabel('Desired loss offset (%)')
    await jPage.getByLabel('Maximum budget cap (USD)').fill('300')
    const expectedTargets={25:'$270.00',50:'$540.00',75:'$810.00',100:'$1,080.00'}
    let prevCost=0
    for(const pct of [25,50,75,100]){
      await pctSlider.fill(String(pct))
      assert(await jPage.locator('[data-calc="target"] .calc-card-val').textContent()===expectedTargets[pct],'Unexpected target at '+pct+'%')
      const costText=await jPage.locator('[data-calc="cost"] .calc-card-val').textContent()
      const costNum=Number(costText.replace(/[^0-9.]/g,''))
      assert(costNum>prevCost,'Cost must increase monotonically at '+pct+'%: '+costNum+' vs '+prevCost)
      prevCost=costNum
      if(pct===50)await checkFit('stage3-pct-50')
      if(pct===100){
        await jPage.getByText('Protection target reached').waitFor({timeout:5000})
        await checkFit('stage3-pct-100')
        await jPage.getByRole('button',{name:/Color theme:/}).click()
        await jPage.getByRole('menuitemradio',{name:/Dark/}).click()
        await checkFit('stage3-pct-100-dark')
        await jPage.getByRole('button',{name:/Color theme:/}).click()
        await jPage.getByRole('menuitemradio',{name:/Light/}).click()
      }
    }
    assert(analysisReqCount===countBeforeSlider,'Coverage slider movement triggered unexpected network requests')

    // Set 50% with $100 budget cap -> verify shortfall distinction & exact $100 / 41.67% match with Summary
    await pctSlider.fill('50')
    await jPage.getByLabel('Maximum budget cap (USD)').fill('100')
    assert(await jPage.locator('[data-calc="target"] .calc-card-val').textContent()==='$540.00','Expected $540.00 requested target')
    await jPage.getByText('Attainable: $450.05 ($89.95 shortfall)').waitFor({timeout:5000})
    assert(await jPage.locator('[data-calc="cost"] .calc-card-val').textContent()==='$100.00','Expected $100.00 capped cost')
    assert(await jPage.locator('[data-calc="contracts"] .calc-card-val').textContent()==='550.05','Expected 550.05 YES contracts')
    assert(await jPage.locator('[data-calc="loss"] .calc-card-val').textContent()==='$1,080.00','Expected $1,080.00 modeled loss')
    await jPage.getByText('Budget limits protection').waitFor({timeout:5000})
    await jPage.getByText('Loss without protection').waitFor({timeout:5000})
    await jPage.getByText('Loss if prediction pays').waitFor({timeout:5000})
    await jPage.getByText('Loss if prediction does not pay').waitFor({timeout:5000})
    const reviewBtn=jPage.getByRole('button',{name:/Review my protection plan/})
    await reviewBtn.waitFor({timeout:5000})
    await checkFit('stage3-plan')

    // Verify Dark Mode toggle + persistence across reload + dark screenshots
    await jPage.getByRole('button',{name:/Color theme:/}).click()
    await jPage.getByRole('menuitemradio',{name:/Dark/}).click()
    assert(await jPage.evaluate(()=>document.documentElement.dataset.theme)==='dark','Expected dark theme applied')
    assert(await jPage.evaluate(()=>localStorage.getItem('eventshield:theme'))==='dark','Expected dark theme persisted')
    await checkFit('stage3-plan-dark')
    await jPage.getByRole('button',{name:/Color theme:/}).click()
    await jPage.getByRole('menuitemradio',{name:/Light/}).click()
    assert(await jPage.evaluate(()=>document.documentElement.dataset.theme)==='light','Expected light theme restored')

    // Click Review my protection plan -> verify Completed Simulation Summary & mathematical consistency
    await reviewBtn.click()
    await jPage.getByRole('heading',{name:/Your protection plan summary/}).waitFor({timeout:5000})
    await jPage.getByText('Simulation summary · No transaction signed').waitFor({timeout:5000})
    await jPage.getByText('$100.00').first().waitFor({timeout:5000})
    await jPage.getByText('41.67% ($450.05 net offset)').waitFor({timeout:5000})
    await jPage.getByText('-$1,080.00').first().waitFor({timeout:5000})
    await jPage.getByText('-$629.95').first().waitFor({timeout:5000})
    await jPage.getByText('-$1,180.00').first().waitFor({timeout:5000})
    await jPage.getByText('Important limitations').waitFor({timeout:5000})
    // Verify future live execution preview is unmistakable and never claims a real trade
    await jPage.getByText('Future workflow preview · Not enabled').waitFor({timeout:5000})
    await jPage.getByRole('heading',{name:/What happens when live execution is enabled/}).waitFor({timeout:5000})
    await jPage.getByText(/Live execution is not enabled in this demonstration\. No funds have been spent/).waitFor({timeout:5000})
    await checkFit('stage4-summary')

    // Edit protection plan -> return to Stage 2 -> verify deeper-trigger POLY-701504 ($25,000) is NOT a Scenario-compatible hedge and shows Dual-Price Comparison
    await jPage.getByRole('button',{name:/Edit protection plan/}).click()
    await jPage.getByRole('heading',{name:/Your protection plan/}).waitFor({timeout:5000})
    await jPage.getByRole('button',{name:/Choose another market/}).click()
    await jPage.locator('.status-chip',{hasText:'Scenario-compatible hedge'}).waitFor({timeout:5000})
    await jPage.getByRole('button',{name:/Evaluate this hedge/}).nth(1).click()
    await jPage.getByText('Extreme downside only: trigger deeper than scenario').waitFor({timeout:5000})
    assert(await jPage.locator('.status-chip',{hasText:'Scenario-compatible hedge'}).count()===0,'Deeper-trigger $25,000 market must NOT receive Scenario-compatible hedge badge at $38,880 scenario')
    // Verify "What loss do you want to offset?" selector preserves both losses independently and refuses unqualified success messaging
    await jPage.getByRole('heading',{name:'What loss do you want to offset?'}).waitFor({timeout:5000})
    await jPage.getByText('Conditional calculation only: does not trigger at your scenario').waitFor({timeout:5000})
    assert(await jPage.locator('.calc-status.tone-success').count()===0,'Untriggered deeper contract must never display green success status')
    await jPage.getByText('AT YOUR SELECTED SCENARIO ($38,880.00)').waitFor({timeout:5000})
    await jPage.getByText('AT CONTRACT TRIGGER ($25,000.00)').waitFor({timeout:5000})
    await jPage.getByText('−$4,550.00').waitFor({timeout:5000})
    await checkFit('stage3-deeper-trigger-25k')
    // Switch loss basis to contract trigger WITHOUT altering Stage 1 scenario ($38,880.00)
    await jPage.getByRole('button',{name:/The prediction contract's trigger/}).click()
    assert(await jPage.locator('[data-calc="loss"] .calc-card-val').textContent()==='$4,550.00','Trigger basis must drive Modeled loss card to $4,550.00')
    assert(await jPage.locator('[data-calc="target"] .calc-card-val').textContent()==='$2,275.00','50% of $4,550.00 trigger loss must be $2,275.00')
    // Original Stage 1 scenario must remain preserved independently in the sticky bar & dual comparison!
    await jPage.getByText('AT YOUR SELECTED SCENARIO ($38,880.00)').waitFor({timeout:5000})
    await checkFit('stage3-basis-trigger')
    // Verify dark mode on trigger basis too
    await jPage.getByRole('button',{name:/Color theme:/}).click()
    await jPage.getByRole('menuitemradio',{name:/Dark/}).click()
    await checkFit('stage3-basis-trigger-dark')
    await jPage.getByRole('button',{name:/Color theme:/}).click()
    await jPage.getByRole('menuitemradio',{name:/Light/}).click()
    // Verify Stage 3 <-> Summary consistency when sized on contract trigger basis
    await jPage.getByRole('button',{name:/Review my protection plan/}).click()
    await jPage.getByText(/Basis: Contract trigger \(\$25,000\.00\)/).waitFor({timeout:5000})
    await jPage.getByRole('button',{name:/Edit protection plan/}).click()
    await jPage.getByRole('button',{name:/Choose another market/}).click()
    await jPage.getByRole('button',{name:/Practice with this contract/}).first().click()
    await jPage.getByText('Simulated practice contract: not a live hedge').waitFor({timeout:5000})

    // Browser Back & Forward + in-app stage edits preserve position (0.25 BTC, −10%) and market state
    await jPage.goBack()
    await jPage.getByRole('heading',{name:/You're modeling a BTC long/}).waitFor({timeout:5000})
    await jPage.getByRole('button',{name:/Edit position/}).click()
    await jPage.getByRole('heading',{name:/Your position/}).waitFor({timeout:5000})
    const savedQty=await jPage.getByLabel('Position size (BTC)').inputValue()
    assert(savedQty==='0.25','Expected position size 0.25 preserved after editing position, got '+savedQty)
    const pressed=await jPage.getByRole('button',{name:'−10%'}).getAttribute('aria-pressed')
    assert(pressed==='true','Expected −10% scenario state preserved')
    await jPage.goBack()
    await jPage.getByRole('heading',{name:/You're modeling a BTC long/}).waitFor({timeout:5000})
    await jPage.goForward()
    await jPage.getByRole('heading',{name:/Your position/}).waitFor({timeout:5000})
    assert(await jPage.getByLabel('Position size (BTC)').inputValue()==='0.25','Expected 0.25 preserved after browser Forward')
    await jPage.getByRole('button',{name:/Your protection plan/}).click()
    await jPage.getByRole('heading',{name:/Your protection plan/}).waitFor({timeout:5000})

    // Verify legacy hashes (#sample, #discover, #protection, #portfolio) redirect gracefully
    await jPage.goto(BASE_URL+'/#sample',{waitUntil:'networkidle'})
    await jPage.getByRole('heading',{name:/Your position/}).waitFor({timeout:5000})
    assert(new URL(jPage.url()).hash==='#position','Expected #sample -> #position, got '+jPage.url())
    await jPage.goto(BASE_URL+'/#discover',{waitUntil:'networkidle'})
    await jPage.getByRole('heading',{name:/You're modeling a BTC long/}).waitFor({timeout:5000})
    assert(new URL(jPage.url()).hash==='#options','Expected #discover -> #options, got '+jPage.url())
    // With a market already selected in session, #protection preserves #plan
    await jPage.goto(BASE_URL+'/#protection',{waitUntil:'networkidle'})
    await jPage.getByRole('heading',{name:/Your protection plan/}).waitFor({timeout:5000})
    assert(new URL(jPage.url()).hash==='#plan','Expected #protection with active market -> #plan, got '+jPage.url())
    // Fresh visit to #protection with no market selected redirects cleanly to #options
    await jPage.goto('about:blank')
    await jPage.goto(BASE_URL+'/#protection',{waitUntil:'networkidle'})
    await jPage.getByRole('heading',{name:/You're modeling a BTC long/}).waitFor({timeout:5000})
    assert(new URL(jPage.url()).hash==='#options','Expected fresh #protection without market -> #options, got '+jPage.url())
    await jPage.goto(BASE_URL+'/#portfolio',{waitUntil:'networkidle'})
    await jPage.getByRole('heading',{name:/Wallet, positions & activity/}).waitFor({timeout:5000})
    assert(new URL(jPage.url()).hash==='#wallet','Expected #portfolio -> #wallet, got '+jPage.url())
    await checkFit('wallet-secondary')

    // Verify subtle footer link -> /about page -> responsive fit, dark persistence across reload, & link back
    await jPage.getByRole('link',{name:/About EventShield & the Build/}).click()
    await jPage.getByRole('heading',{name:/What building EventShield taught me/}).waitFor({timeout:5000})
    assert(new URL(jPage.url()).pathname==='/about','Expected /about pathname, got '+jPage.url())
    await checkFit('about')
    await jPage.getByRole('button',{name:/Color theme:/}).click()
    await jPage.getByRole('menuitemradio',{name:/Dark/}).click()
    await jPage.reload({waitUntil:'networkidle'})
    assert(await jPage.evaluate(()=>document.documentElement.dataset.theme)==='dark','Expected dark theme persisted across reload on /about')
    await checkFit('about-dark')
    await jPage.getByRole('link',{name:/Open EventShield/}).click()
    await jPage.getByRole('heading',{name:/Protect a perpetual trade/}).waitFor({timeout:5000})
    assert(await jPage.evaluate(()=>document.documentElement.dataset.theme)==='dark','Expected dark theme preserved navigating back to /')
    await checkFit('entry-dark')

    assert(jErrors.length===0,'Beginner journey page errors: '+jErrors.join('; '))
    await journeyCtx.close()
    }
    console.log('PASS [0/4]: Complete 3-stage journey, strict verification labels, Back/Forward persistence & legacy hash redirects at 390px & 1280px (0 overflow, 0 errors)')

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

    await desktopPage.getByRole('button',{name:'Connect Wallet',exact:true}).click()
    await desktopPage.getByRole('dialog').waitFor()
    await desktopPage.getByRole('button',{name:/MockPhantom/}).click()

    const shortDesktop=desktopAddr.slice(0,4)+'…'+desktopAddr.slice(-4)
    await desktopPage.getByRole('button',{name:new RegExp(shortDesktop)}).waitFor({timeout:5000})
    await desktopPage.getByText('0.1291 SOL').first().waitFor({timeout:5000})
    await desktopPage.getByText('$10.11').first().waitFor({timeout:5000})
    await desktopPage.getByText('Price unavailable').waitFor({timeout:5000})
    await desktopPage.getByRole('button',{name:/Start a manual what-if position/}).waitFor({timeout:5000})
    // Empty wallet must NEVER show hypothetical trade banner or Find protection CTA
    assert(await desktopPage.getByRole('button',{name:/Find protection options/}).count()===0,'Empty wallet must not show hypothetical trade scenario')
    if(process.env.SCREENSHOT_DIR)for(const width of [390,1280]){
      await desktopPage.setViewportSize({width,height:900})
      const ovWallet=await desktopPage.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)
      assert(ovWallet<=0,'Connected wallet header overflow at '+width+'px: '+ovWallet+'px')
      await desktopPage.screenshot({path:process.env.SCREENSHOT_DIR+'/'+width+'-empty-wallet.png',fullPage:true})
    }
    // Start manual what-if from empty wallet smoothly
    await desktopPage.setViewportSize({width:1280,height:900})
    await desktopPage.getByRole('button',{name:/Start a manual what-if position/}).click()
    await desktopPage.getByText('Simulated position').waitFor({timeout:5000})

    await desktopPage.getByRole('button',{name:new RegExp(shortDesktop)}).click()
    await desktopPage.getByRole('menu').waitFor()
    await desktopPage.getByRole('menuitem',{name:'Wallet & activity'}).click()
    await desktopPage.getByRole('heading',{name:/Wallet, positions & activity/}).waitFor({timeout:5000})
    await desktopPage.getByRole('button',{name:new RegExp(shortDesktop)}).click()
    await desktopPage.getByRole('menu').waitFor()
    await desktopPage.keyboard.press('Escape')
    await desktopPage.getByRole('menu').waitFor({state:'hidden'})
    await desktopPage.getByRole('button',{name:new RegExp(shortDesktop)}).click()
    await desktopPage.getByRole('menuitem',{name:'Disconnect'}).click()
    await desktopPage.getByRole('button',{name:'Connect Wallet',exact:true}).waitFor({timeout:5000})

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
    await samePage.getByRole('button',{name:'Connect Wallet',exact:true}).click()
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
    await samePage.getByRole('button',{name:'Connect Wallet',exact:true}).waitFor({timeout:5000})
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
      await pageA.getByRole('button',{name:'Connect Wallet',exact:true}).click()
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
      await pageA.getByRole('button',{name:'Connect Wallet',exact:true}).waitFor({timeout:5000})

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
