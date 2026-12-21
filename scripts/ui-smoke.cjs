// Optional dev-only browser smoke test. Requires playwright and Chromium.
// No live backend, database, provider, or DNSBL queries are used.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const http=require("node:http");
const fs=require("node:fs");
const path=require("node:path");
const root=path.join(__dirname,"../static");
const now=new Date().toISOString();
const fixture={
 providers:[{id:1,name:"Example DNSBL",slug:"example",description:"Test provider",enabled:true,website_url:"",documentation_url:"",terms_url:""}],
 blocklists:[{id:1,provider_id:1,provider_name:"Example DNSBL",name:"Test list",endpoint:"example.invalid",target_type:"ip",description:"Test list",enabled:true,interval_seconds:3600,timeout_ms:5000,max_retries:1,priority:100,settings:{},health_status:"healthy",health_checked_at:now}],
 settings:[{id:1,provider_id:1,key:"secret_key",value:null,secret:true}],
 codes:[{id:1,blocklist_id:1,response_type:"a",code:"127.0.0.2",name:"Test listing",description:"Mock record",result_type:"listed",severity:"critical",notify:true,enabled:true}],
 ips:[{id:1,ip_address:"192.0.2.1",hostname:"example.invalid",description:"Documentation IP",enabled:true,archived_at:null}],
 states:[{ip_id:1,blocklist_id:1,current_status:"listed",last_result_type:"listed",last_checked_at:now,codes:[{name:"Test listing",code:"127.0.0.2",severity:"critical"}]}],
 stats:{checks_today:12,unread_events:1,recent:[{hour:now,total:12,listed:1,errors:0}]}
};
let history=[{id:1,ip_id:1,blocklist_id:1,checked_at:now,ip_address:"192.0.2.1",provider_name:"Example DNSBL",blocklist_name:"Test list",result_type:"listed",codes:[{code:"127.0.0.2",name:"Test listing",severity:"critical"}],duration_ms:12,attempts:1}];
let events=[{id:1,ip_id:1,blocklist_id:1,occurred_at:now,ip_address:"192.0.2.1",provider_name:"Example DNSBL",blocklist_name:"Test list",kind:"status_change",severity:"critical",message:"Mock status change",acknowledged_at:null}];
const received=[];
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,"http://localhost");
 const send=v=>{res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify(v))};
 if(u.pathname==="/api/snapshot")return send(fixture);
 if(u.pathname==="/api/history")return send(history);
 if(u.pathname==="/api/events")return send(events);
 if(req.method==="POST"&&u.pathname.startsWith("/api/")){
  assert.equal(req.headers["x-es-ip-sentinel"],"1");
  let data="";for await(const chunk of req)data+=chunk;
  const body=data?JSON.parse(data):null;received.push([u.pathname,body]);
  if(u.pathname==="/api/ips"){fixture.ips.push({...body,id:2,archived_at:null});return send({id:2})}
  if(u.pathname==="/api/ips/bulk"){return send({inserted:1,skipped:0})}
  if(u.pathname==="/api/events/1/ack"){events[0].acknowledged_at=now;fixture.stats.unread_events=0;return send({ok:true})}
  if(u.pathname==="/api/blocklists/1/test")return send({status:"healthy",message:"Mock test"});
  return send({id:1});
 }
 const file=u.pathname==="/"?"/index.html":u.pathname;
 if(!["/index.html","/app.js","/style.css"].includes(file)){res.writeHead(404);return res.end()}
 const ct={"/index.html":"text/html; charset=utf-8","/app.js":"text/javascript","/style.css":"text/css"}[file];
 res.writeHead(200,{"Content-Type":ct});res.end(fs.readFileSync(path.join(root,file)));
});
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:["--no-sandbox"]});
  const page=await browser.newPage({viewport:{width:1366,height:900}}),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto("http://127.0.0.1:"+server.address().port);
  await page.getByText("IP, що потребують уваги").waitFor();
  if(process.env.UI_SCREENSHOT)await page.screenshot({path:process.env.UI_SCREENSHOT,fullPage:true});
  await page.getByRole("button",{name:"IP-адреси",exact:true}).click();
  await page.getByRole("button",{name:"Додати IP"}).click();
  await page.locator("#field-ip_address").fill("198.51.100.18");
  await page.locator("#field-hostname").fill("test.invalid");
  await page.getByRole("button",{name:"Зберегти",exact:true}).click();
  await page.getByText("198.51.100.18",{exact:true}).waitFor();
  assert(received.some(([p,b])=>p==="/api/ips"&&b.ip_address==="198.51.100.18"));
  await page.getByRole("button",{name:"Імпорт IP"}).click();
  await page.locator("#field-addresses").fill("203.0.113.1");
  await page.getByRole("button",{name:"Зберегти",exact:true}).click();
  await page.getByText("Додано 1; пропущено 0.").waitFor();
  await page.getByRole("button",{name:"Провайдери",exact:true}).first().click();
  await page.getByRole("button",{name:"Налаштування",exact:true}).click();
  await page.getByRole("button",{name:"Редагувати",exact:true}).click();
  assert.equal(await page.locator("#field-value").inputValue(),"");
  assert.equal(await page.locator("#field-value").getAttribute("type"),"password");
  await page.getByRole("button",{name:"Зберегти",exact:true}).click();
  await page.getByText("Збережено",{exact:true}).waitFor();
  assert(received.some(([p,b])=>p==="/api/provider-settings"&&b.secret&&!Object.hasOwn(b,"value")));
  await page.getByRole("button",{name:"DNSBL-списки",exact:true}).click();
  page.once("dialog",d=>d.accept());
  await page.getByRole("button",{name:"Тест",exact:true}).click();
  await page.getByText("Працює: Mock test").waitFor();
  await page.getByRole("button",{name:"Коди відповідей",exact:true}).click();
  await page.getByText("Test listing",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Історія перевірок",exact:true}).click();
  await page.getByText("127.0.0.2 · Test listing").waitFor();
  await page.getByRole("button",{name:/^Події/}).click();
  await page.getByRole("button",{name:"Позначити прочитаною"}).click();
  await page.getByText("Переглянуто",{exact:true}).waitFor();
  assert.equal(errors.length,0,errors.join("\n"));
  await page.setViewportSize({width:390,height:844});
  await page.getByRole("button",{name:"Огляд",exact:true}).click();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  console.log("UI smoke passed: navigation, rendering, single/bulk IP forms, secret redaction, test action, code list, history, acknowledgment, mobile layout.");
 }finally{if(browser)await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
