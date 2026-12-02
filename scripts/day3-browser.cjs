const { chromium }=require("playwright-core");
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME_BIN||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});try{
const p=await b.newPage({viewport:{width:1440,height:980}}),errors=[];p.on("pageerror",e=>errors.push(e.message));
await p.goto(process.env.BASE_URL||"http://127.0.0.1:3034");const snap=name=>p.screenshot({path:process.env.SHOTS+"/"+name+".png",fullPage:true});
await p.getByText(/BTC reference ask · \$/).waitFor();await snap("portfolio-desktop");
await p.setViewportSize({width:390,height:844});await snap("portfolio-mobile");await p.getByRole("button",{name:"Connect Wallet"}).click();await p.getByRole("dialog").waitFor();await snap("wallet-picker");await p.getByRole("button",{name:"Close",exact:true}).click()
await p.setViewportSize({width:1440,height:980});await p.getByRole("button",{name:/Explore events/}).click();await p.getByText(/POLY-701501/).first().waitFor();await snap("discover");
await p.getByRole("navigation").getByRole("button",{name:/Protection/}).click();await p.getByLabel("Event contract").selectOption("POLY-701501");await p.getByRole("heading",{name:"Conditional payoff"}).waitFor({timeout:90000});await snap("long-protection");
await p.getByRole("navigation").getByRole("button",{name:/Portfolio/}).click();await p.locator("select").filter({has:p.locator('option[value=short]')}).selectOption("short");await p.getByRole("button",{name:/Build protection/}).click();await p.getByLabel("Event contract").selectOption("POLY-701496");await p.getByRole("heading",{name:"Conditional payoff"}).waitFor({timeout:90000});await snap("short-protection");
await p.getByRole("navigation").getByRole("button",{name:/Portfolio/}).click();await p.locator("select").filter({has:p.locator('option[value=short]')}).selectOption("long");await p.locator("select").filter({has:p.locator('option[value=\"0.001\"]')}).selectOption("0.001");await p.getByRole("button",{name:/Build protection/}).click();await p.getByLabel("Event contract").selectOption("POLY-1339767");await p.getByText("Minimum acquisition exceeds requested protection",{exact:true}).waitFor({timeout:90000});await snap("overhedged");
await p.getByRole("navigation").getByRole("button",{name:/Activity/}).click();await p.getByText("Explore recovery · synthetic rehearsal").click();for(let i=0;i<8;i++)await p.getByRole("button",{name:/^Simulate /}).click();await snap("recovery");console.log(JSON.stringify({pageErrors:errors}));
}finally{await b.close()}})().catch(e=>{console.error(e.message);process.exitCode=1})

