// Dev-only smoked UI in a real Chromium browser, using a local mock API.
// npm install --no-save playwright; npx playwright install chromium
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const http=require("node:http");
const fs=require("node:fs");
const path=require("node:path");
const root=path.join(__dirname,"../static");
const now=new Date().toISOString();
const providers=[{id:1,name:"Example DNSBL",slug:"example",description:"Test provider",enabled:true,website_url:"",documentation_url:"",terms_url:""}];
const blocklists=[{id:1,provider_id:1,provider_name:"Example DNSBL",name:"Test list",endpoint:"example.invalid",target_type:"ip",description:"Test list",enabled:true,interval_seconds:3600,timeout_ms:5000,max_retries:1,priority:100,settings:{},delisting_url:"https://example.invalid/delist/{ip}"}];
const settings=[{id:1,provider_id:1,key:"secret_key",value:null,secret:true}];
const codes=[{id:1,blocklist_id:1,response_type:"a",code:"127.0.0.2",name:"Test listing",description:"Mock record",result_type:"listed",severity:"critical",notify:true,enabled:true}];
const ips=[{id:1,ip_address:"192.0.2.1",hostname:"example.invalid",description:"Documentation IP",enabled:true,archived_at:null,state_count:1,listed_count:1,active_listed_count:1,error_count:1,clean_count:0,expected_count:1,last_checked_at:now}];
const details=[{ip_id:1,blocklist_id:1,current_status:"listed",last_result_type:"provider_error",error_message:"Resolver refused",monitoring_active:true,last_checked_at:now,last_success_at:now,listing_codes:[{name:"Test listing",code:"127.0.0.2",severity:"critical",description:"Confirmed reason"}],codes:[]}];
const stats={checks_today:12,recent:[{hour:now,total:12,listed:1,errors:0}]};
const health=[{id:1,health_status:"healthy",health_checked_at:now}];
const history=[{id:1,ip_id:1,blocklist_id:1,checked_at:now,ip_address:"192.0.2.1",provider_name:"Example DNSBL",blocklist_name:"Test list",result_type:"listed",codes:[{code:"127.0.0.2",name:"Test listing",severity:"critical"}],duration_ms:12,attempts:1}];
const events=[{id:1,ip_id:1,blocklist_id:1,occurred_at:now,ip_address:"192.0.2.1",provider_name:"Example DNSBL",blocklist_name:"Test list",kind:"status_change",severity:"critical",message:"Mock status change",acknowledged_at:null}];
let notification={enabled:true,times:["09:00","17:00"],recipients:[{email:"test@example.invalid",enabled:true}],timezone:"Europe/Kyiv",api_configured:false,recent:[]};
let rev=1;
const received=[],requests=[];
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,"http://localhost");
 const send=(v,headers={})=>{res.writeHead(200,{"Content-Type":"application/json",...headers});res.end(JSON.stringify(v))};
 if(u.pathname.startsWith("/api/")){
  requests.push({method:req.method,path:u.pathname,etag:req.headers["if-none-match"]});
  if(req.headers["x-es-ip-sentinel"]||req.headers["x-nakhliebnik"]){res.writeHead(400);return res.end("Unexpected custom header")}
 }
 const conditional=(v)=>{
  const tag=`W/"${u.pathname}-${rev}"`,headers={"Cache-Control":"private, no-cache",ETag:tag};
  if(req.headers["if-none-match"]===tag){res.writeHead(304,headers);return res.end()}
  return send(v,headers)
 };
 if(req.method==="GET"){
  switch(u.pathname){
   case "/api/snapshot":res.writeHead(500);return res.end("Legacy snapshot must not be requested");
   case "/api/health":return send({status:"ok"});
   case "/api/events/unread-count":return send({unread_events:events.filter(e=>!e.acknowledged_at).length});
   case "/api/catalog":return conditional({providers:providers.map(({id,name,enabled})=>({id,name,enabled})),blocklists:blocklists.map(({id,provider_id,provider_name,name,endpoint,target_type,enabled,delisting_url})=>({id,provider_id,provider_name,name,endpoint,target_type,enabled,delisting_url}))});
   case "/api/dashboard":return send({ips:ips.filter(i=>i.active_listed_count||i.error_count),active_ips:ips.filter(i=>i.enabled&&!i.archived_at).length,listed_ips:1,error_ips:1,stats});
   case "/api/blocklist-health":return send(health);
   case "/api/providers":return conditional({providers,blocklists});
   case "/api/provider-settings":return conditional(settings);
   case "/api/response-codes":return conditional(codes);
   case "/api/ips":return send(ips);
   case "/api/ips/1/details":return send(details);
   case "/api/ips/1/progress":return send({pending:0});
   case "/api/history":return send(history);
   case "/api/events":return send(events);
   case "/api/notifications":return send(notification);
  }
 }
 if(req.method==="POST"&&u.pathname.startsWith("/api/")){
  let data="";for await(const chunk of req)data+=chunk;
  const body=data?JSON.parse(data):null;received.push([u.pathname,body]);
  if(u.pathname==="/api/ips"){ips.push({...body,id:2,archived_at:null,state_count:0,expected_count:1});return send({id:2})}
  if(u.pathname==="/api/ips/bulk")return send({inserted:1,skipped:0,ptr_queued:1});
  if(u.pathname==="/api/events/1/ack"||u.pathname==="/api/events/ack-all"){events[0].acknowledged_at=now;return send({ok:true,acknowledged:1})}
  if(u.pathname==="/api/blocklists/1/test")return send({status:"healthy",message:"Mock test"});
  if(u.pathname==="/api/notifications"){notification={...notification,...body};return send(notification)}
  rev++;return send({id:1,queued:1})
 }
 const file=u.pathname==="/"?"/index.html":u.pathname;
 if(!["/index.html","/app.js","/style.css"].includes(file)){res.writeHead(404);return res.end()}
 const ct={"/index.html":"text/html; charset=utf-8","/app.js":"text/javascript","/style.css":"text/css"}[file];
 res.writeHead(200,{"Content-Type":ct});res.end(fs.readFileSync(path.join(root,file)));
});
const count=p=>requests.filter(x=>x.path===p).length;
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:["--no-sandbox"]});
  const page=await browser.newPage({viewport:{width:1366,height:900}}),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.clock.install();
  await page.goto("http://127.0.0.1:"+server.address().port);
  await page.getByText("IP, що потребують уваги").waitFor();
  assert.equal(count("/api/snapshot"),0);assert.equal(count("/api/ips/1/details"),0);
  assert.equal(count("/api/provider-settings"),0);assert.equal(count("/api/response-codes"),0);
  await page.getByRole("button",{name:"Розкрити деталі DNSBL"}).click();
  await page.getByText("Confirmed reason").waitFor();
  await page.getByText("Resolver refused").waitFor();
  assert.equal(count("/api/ips/1/details"),1);
  assert.equal(await page.getByRole("link",{name:"Відкрити сторінку делістингу"}).getAttribute("href"),"https://example.invalid/delist/192.0.2.1");
  await page.getByRole("button",{name:"Згорнути деталі"}).click();

  // Real browser HTTP revalidation and timing.
  let healthBefore=count("/api/health"),dashboardBefore=count("/api/dashboard");
  await page.clock.fastForward(60000);
  await page.waitForFunction(()=>!S.loadingPage&&!heartbeatRunning);
  assert.equal(count("/api/health"),healthBefore+1);
  assert.equal(count("/api/dashboard"),dashboardBefore+1);
  assert(requests.some(x=>x.path==="/api/catalog"&&x.etag),"catalog should be revalidated with ETag");
  await page.evaluate(()=>Object.defineProperty(document,"hidden",{configurable:true,value:true}));
  const hiddenBefore=requests.length;
  await page.clock.fastForward(120000);
  assert.equal(requests.length,hiddenBefore,"hidden tab must not poll");
  await page.evaluate(()=>{Object.defineProperty(document,"hidden",{configurable:true,value:false});document.dispatchEvent(new Event("visibilitychange"))});
  await page.waitForFunction(()=>!S.loadingPage&&!heartbeatRunning);
  assert(count("/api/health")>healthBefore+1);

  await page.locator('[data-page="ips"]').click();
  await page.getByRole("button",{name:"Додати IP",exact:true}).click();
  await page.locator("#field-ip_address").fill("198.51.100.18");
  await page.locator("#field-hostname").fill("test.invalid");
  await page.getByRole("button",{name:"Зберегти",exact:true}).click();
  await page.getByText("198.51.100.18",{exact:true}).waitFor();
  assert(received.some(([p,b])=>p==="/api/ips"&&b.ip_address==="198.51.100.18"));
  await page.getByRole("button",{name:"Імпорт IP"}).click();
  await page.locator("#field-addresses").fill("203.0.113.1");
  await page.getByRole("button",{name:"Зберегти",exact:true}).click();
  await page.getByText(/Додано 1; пропущено 0/).waitFor();
  await page.locator('[data-page="providers"]').click();
  await page.getByRole("button",{name:"Провайдери та DNSBL-списки",exact:true}).waitFor();
  assert.equal(count("/api/provider-settings"),0);
  await page.locator("button.tab").filter({hasText:"Налаштування"}).click();
  await page.getByRole("button",{name:"Редагувати налаштування",exact:true}).click();
  assert.equal(await page.locator("#field-value").inputValue(),"");
  assert.equal(await page.locator("#field-value").getAttribute("type"),"password");
  await page.getByRole("button",{name:"Зберегти",exact:true}).click();
  await page.getByText("Збережено",{exact:true}).waitFor();
  assert(received.some(([p,b])=>p==="/api/provider-settings"&&b.secret&&!Object.hasOwn(b,"value")));
  await page.getByRole("button",{name:"Коди відповідей",exact:true}).click();
  await page.getByText("Mock record",{exact:true}).waitFor();
  assert(count("/api/response-codes")>0);
  await page.goBack();
  await page.getByText("secret_key",{exact:true}).waitFor();
  await page.locator('[data-page="history"]').click();
  await page.getByText("127.0.0.2 · Test listing").waitFor();
  await page.getByRole("button",{name:/^Події/}).click();
  await page.getByRole("button",{name:"Позначити прочитаною"}).click();
  await page.getByText("Прочитано",{exact:true}).waitFor();
  await page.locator('[data-page="settings"]').click();
  await page.getByText("Отримувачі",{exact:true}).waitFor();
  assert.equal(await page.locator("#content").getByText("test@example.invalid",{exact:true}).count(),1);
  await page.setViewportSize({width:390,height:844});
  await page.locator('#brand-home').click();
  await page.getByText("IP, що потребують уваги").waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(count("/api/snapshot"),0);
  assert.equal(errors.length,0,errors.join("\n"));
  console.log("PASS: dashboard summaries, lazy details, retained listing on DNS error, delisting link, ETag, 60s polling, hidden tab, IP editor/import, provider tabs, redacted secret, history/back, event ack, notification settings, responsive layout.");
 }finally{if(browser)await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
