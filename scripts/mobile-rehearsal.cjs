/* Run with playwright-core on NODE_PATH, CHROME_BIN set, and both production URLs. */
const {chromium,webkit,devices}=require('playwright-core')
const assert=require('node:assert/strict')
const nacl=require('tweetnacl')
const base58=require('bs58')
const bs=base58.default??base58
const owner='4yqLvu8fXPNgwECz2CsafFK68FfnNefMBvzqmBbvKU6a'
const other='11111111111111111111111111111111'
const sites=process.argv.length>2?process.argv.slice(2):['https://eventshield-step1.vercel.app','https://eventshield-eta.vercel.app']
async function price(page){
 await page.getByText(/BTC reference ask · \$/).waitFor({timeout:45000})
 const text=await page.getByText(/BTC reference ask · \$/).innerText()
 const value=Number(text.match(/\$([\d.]+)/)[1])
 assert(value>0)
 const shown=await page.locator('.hero strong').innerText()
 assert(Math.abs(Number(shown.replace(/[^0-9.]/g,''))-value*0.1)<0.011)
}
async function open(page){await page.getByRole('button',{name:'Connect Wallet',exact:true}).click()}
async function disconnect(page,address){
 await page.getByTitle(address,{exact:true}).click()
 await page.getByRole('button',{name:'Disconnect',exact:true}).click()
 await page.getByRole('button',{name:'Connect Wallet',exact:true}).waitFor()
}
async function standard(page){
 await page.evaluate(({owner,other})=>{
  const chain='solana:mainnet',make=address=>({address,chains:[chain],features:[],publicKey:new Uint8Array(32)})
  let accounts=[],listen=()=>{}
  const w={version:'1.0.0',name:'Desktop fixture',icon:'data:image/svg+xml,<svg/>',chains:[chain],get accounts(){return accounts},features:{
   'standard:connect':{version:'1.0.0',connect:async()=>({accounts:accounts=[make(owner)]})},
   'standard:events':{version:'1.0.0',on:(_,fn)=>{listen=fn;return()=>{listen=()=>{}}}},
   'standard:disconnect':{version:'1.0.0',disconnect:async()=>{accounts=[];listen({accounts})}}}}
  window.switchFixture=()=>{accounts=[make(other)];listen({accounts})}
  window.dispatchEvent(new CustomEvent('wallet-standard:register-wallet',{detail:api=>api.register(w)}))
 },{owner,other})
 await page.getByRole('button',{name:'Desktop fixture'}).click()
 await page.getByTitle(owner,{exact:true}).waitFor()
 await page.evaluate(()=>window.switchFixture())
 await disconnect(page,other)
}
async function mobile(page,base){
 for(const name of ['Phantom','Solflare']){
  await open(page)
  let target
  const pattern=name==='Phantom'?'https://phantom.com/ul/v1/connect**':'https://solflare.com/ul/v1/connect**'
  await page.route(pattern,r=>{target=new URL(r.request().url());return r.fulfill({contentType:'text/html',body:'Controlled wallet fixture'})})
  await page.getByRole('button',{name,exact:true}).click()
  await page.waitForURL(pattern)
  const callback=new URL(target.searchParams.get('redirect_link')),wallet=nacl.box.keyPair(),nonce=nacl.randomBytes(24)
  assert.equal(callback.origin,base)
  callback.searchParams.set(name.toLowerCase()+'_encryption_public_key',bs.encode(wallet.publicKey))
  callback.searchParams.set('nonce',bs.encode(nonce))
  callback.searchParams.set('data',bs.encode(nacl.box(new TextEncoder().encode(JSON.stringify({session:'fixture',public_key:owner})),nonce,bs.decode(target.searchParams.get('dapp_encryption_public_key')),wallet.secretKey)))
  await page.goto(callback.href)
  await page.getByTitle(owner,{exact:true}).waitFor()
  assert.equal(await page.getByRole('button',{name:'My wallet',exact:true}).getAttribute('aria-pressed'),'true')
  assert(!page.url().includes('nonce='))
  await page.reload()
  await disconnect(page,owner)
  await page.unroute(pattern)
 }
 await open(page)
 await page.evaluate(owner=>{window.phantom={solana:{connect:async()=>({publicKey:{toString:()=>owner}}),disconnect:async()=>{}}}},owner)
 await page.getByRole('button',{name:'Phantom',exact:true}).click()
 await page.getByTitle(owner,{exact:true}).waitFor()
 await disconnect(page,owner)
 await open(page)
 await page.evaluate(owner=>{
  let calls=0
  window.solflare={isSolflare:true,connect:async function(){if(!calls++)throw Error('Owner declined');this.publicKey={toString:()=>owner};return {publicKey:this.publicKey}},disconnect:async function(){this.publicKey=null}}
 },owner)
 await page.getByRole('button',{name:'Solflare',exact:true}).click()
 await page.getByText('Owner declined',{exact:true}).waitFor()
 await open(page)
 await page.getByRole('button',{name:'Solflare',exact:true}).click()
 await page.getByTitle(owner,{exact:true}).waitFor()
 await page.getByRole('navigation').getByRole('button',{name:/Activity/}).click()
 await page.getByText('Inspect Phoenix collateral or closure',{exact:true}).click()
 await page.getByRole('button',{name:'Inspect unsigned transaction'}).click()
 await page.getByText(/Verified registration simulation/).waitFor({timeout:60000})
 assert((await page.getByRole('status').allTextContents()).some(s=>s.includes('0.027889040 SOL')))
 await disconnect(page,owner)
}
async function main(){
 for(const [engine,launch] of [[chromium,{executablePath:process.env.CHROME_BIN}],[webkit,{}]]){
  const browser=await engine.launch(launch)
  try{for(const site of sites){
   const p=await browser.newPage(engine===webkit?devices['iPhone 14']:{viewport:{width:1240,height:850}})
   const errors=[];p.on('pageerror',e=>errors.push(e.message))
   try{await p.goto(site);await price(p)
    if(engine===webkit)await mobile(p,site)
    else{
     await open(p);await standard(p)
     await p.route('**/api/workspace?view=reference**',r=>r.fulfill({status:503,contentType:'application/json',body:'{"error":"Reference temporarily offline"}'}))
     await p.getByRole('button',{name:/Refresh/}).click()
     await p.getByText(/BTC reference ask.*Last known.*Reference temporarily offline/).waitFor()
     await p.unroute('**/api/workspace?view=reference**')
     const recovered=p.waitForResponse(r=>r.url().includes('view=reference')&&r.status()===200)
     await p.getByRole('button',{name:/Refresh/}).click()
     const live=await (await recovered).json()
     await p.getByText(new RegExp('BTC reference ask.*'+String(live.price))).waitFor()
     await price(p)
    }
    assert.deepEqual(errors,[]);console.log(site,engine.name(),'passed')
   }finally{await p.close()}
  }}finally{await browser.close()}
 }
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
