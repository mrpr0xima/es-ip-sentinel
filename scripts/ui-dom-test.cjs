// Dependency-free DOM-model smoke test; no network. Real browser: ui-smoke.cjs.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
class NodeModel{
 constructor(tag,text=""){
  this.tag=tag;this._text=String(text);this.children=[];this.dataset={};this.attrs={};this.listeners={};
  this.className="";this.value="";this.checked=false;this.open=false;this.id="";this.hidden=false;
  this.classList={contains:k=>this.className.split(" ").includes(k),toggle:(k,v)=>{const list=this.className.split(" ").filter(n=>n&&n!==k);if(v)list.push(k);this.className=list.join(" ")}}
 }
 get textContent(){return this._text+this.children.map(c=>c.textContent).join("")}
 set textContent(v){this.children=[];this._text=String(v)}
 append(...nodes){for(const n of nodes)this.children.push(n instanceof NodeModel?n:new NodeModel("#text",n))}
 replaceChildren(...nodes){this.children=[];this._text="";this.append(...nodes)}
 addEventListener(k,fn){this.listeners[k]=fn}
 setAttribute(k,v){this.attrs[k]=String(v)}
 removeAttribute(k){delete this.attrs[k]}
 contains(n){return n===this||this.children.some(c=>c.contains(n))}
 matches(q){return q.split(",").includes(this.tag)}
 showModal(){this.open=true}
 close(){this.open=false}
 focus(){}
}
const tree=new NodeModel("body"),ids=["content","editor","editor-form","editor-title","fields","form-error","notice","connection","event-count","page-title","page-description","refresh","cancel","cancel-top","save","theme-icon","theme-toggle","toggle-sidebar","brand-home","last-refresh"];
for(const id of ids){const n=new NodeModel("div");n.id=id;tree.append(n)}
const shell=new NodeModel("div"),nav=["dashboard","ips","providers","history","settings"].map(page=>{const n=new NodeModel("button");n.dataset.page=page;tree.append(n);return n});
function lookup(n,predicate){if(predicate(n))return n;for(const c of n.children){const found=lookup(c,predicate);if(found)return found}return null}
const document={
 createElement:t=>new NodeModel(t),createElementNS:(_,t)=>new NodeModel(t),createTextNode:s=>new NodeModel("#text",s),
 getElementById:id=>lookup(tree,n=>n.id===id),querySelectorAll:q=>q==="[data-icon]"?[]:nav,querySelector:()=>shell,activeElement:null,documentElement:new NodeModel("html"),hidden:false,listeners:{},addEventListener(k,f){this.listeners[k]=f}
};
const location={hash:""};
const history={pushState:(_,__,hash)=>{location.hash=hash},replaceState:(_,__,hash)=>{location.hash=hash}};
const providers=[{id:1,name:"Test Provider",slug:"test",enabled:true}];
const blocklists=[{id:1,provider_id:1,provider_name:"Test Provider",name:"List",endpoint:"test.invalid",target_type:"ip",enabled:true,interval_seconds:3600,timeout_ms:5000,max_retries:1,priority:100,settings:{},delisting_url:"https://test.invalid/{ip}"}];
const ips=[{id:1,ip_address:"192.0.2.1",hostname:"test.invalid",description:"Test IP",enabled:true,state_count:1,listed_count:1,active_listed_count:1,error_count:1,clean_count:0,expected_count:1}];
const states=[{ip_id:1,blocklist_id:1,current_status:"listed",last_result_type:"provider_error",monitoring_active:true,error_message:"Mock failure",listing_codes:[{code:"127.0.0.2",name:"Confirmed",description:"Confirmed reason",severity:"critical"}]}];
const notifications={enabled:true,times:["09:00","17:00"],recipients:[{email:"test@example.invalid",enabled:true}],api_configured:true,recent:[]};
let unread=1,interval;
const calls=[],results={};
const fetch=async(path,opts)=>{
 calls.push({path,method:opts.method,headers:opts.headers,body:opts.body});
 assert(!Object.keys(opts.headers).some(k=>/^x-/i.test(k)));
 let data;
 if(opts.method==="POST"){
  data={id:1,queued:1,acknowledged:1};
  if(path.includes("/events/"))unread=0;
  if(path==="/api/ips/2/ptr")ips.find(i=>i.id===2).ptr_requested_at="2026-12-26T00:00:00Z";
 }else{
  switch(path.split("?")[0]){
   case "/api/health":data={status:"ok"};break;
   case "/api/events/unread-count":data={unread_events:unread};break;
   case "/api/catalog":case "/api/providers":data={providers,blocklists};break;
   case "/api/dashboard":data={ips,active_ips:1,listed_ips:1,error_ips:1,stats:{checks_today:1,recent:[]}};break;
   case "/api/blocklist-health":data=[{id:1,health_status:"healthy"}];break;
   case "/api/ips":data=ips;break;
   case "/api/ips/1/details":data=states;break;
   case "/api/ips/1/progress":data={pending:0};break;
   case "/api/provider-settings":data=[{id:1,provider_id:1,key:"secret",secret:true,value:null}];break;
   case "/api/response-codes":data=[{id:1,blocklist_id:1,response_type:"a",code:"127.0.0.2",name:"Listed",result_type:"listed",severity:"info",enabled:true}];break;
   case "/api/history":data=[];break;
   case "/api/events":data=[{id:1,ip_address:"192.0.2.1",kind:"status_change",provider_name:"Test Provider",blocklist_name:"List",message:"Event"}];break;
   case "/api/notifications":data=notifications;break;
   default:throw Error("Unexpected request "+path);
  }
 }
 return {ok:true,json:async()=>JSON.parse(JSON.stringify(data))}
};
const ctx=vm.createContext({document,Node:NodeModel,window:{addEventListener(){}},localStorage:{getItem(){return null},setItem(){}},history,location,fetch,console,URL,URLSearchParams,confirm:()=>true,setInterval:(fn,ms)=>{assert.equal(ms,60000);interval=fn},setTimeout:()=>0,clearTimeout:()=>{}});
const run=s=>vm.runInContext(s,ctx),flush=()=>new Promise(r=>setImmediate(r)),count=p=>calls.filter(c=>c.path===p).length;
const content=document.getElementById("content");
const button=title=>lookup(content,n=>n.title===title);
run(fs.readFileSync(path.join(__dirname,"../static/app.js"),"utf8"));
(async()=>{
 await flush();
 assert.match(content.textContent,/IP, що потребують уваги/);
 assert.equal(count("/api/ips/1/details"),0);
 assert.equal(count("/api/provider-settings"),0);
 button("Розкрити деталі DNSBL").listeners.click();
 await flush();assert.match(content.textContent,/Confirmed reason/);assert.match(content.textContent,/Mock failure/);
 assert.equal(count("/api/ips/1/details"),1);
 assert.equal(lookup(content,n=>n.tag==="a").href,"https://test.invalid/192.0.2.1");
 button("Згорнути деталі").listeners.click();
 const oldHealth=count("/api/health"),oldDashboard=count("/api/dashboard");
 interval();await flush();assert.equal(count("/api/health"),oldHealth+1);assert.equal(count("/api/dashboard"),oldDashboard+1);
 document.hidden=true;const hiddenBefore=calls.length;interval();await flush();assert.equal(calls.length,hiddenBefore);
 document.hidden=false;document.listeners.visibilitychange();await flush();assert.equal(count("/api/dashboard"),oldDashboard+2);
 run('navigate("ips")');await flush();assert.match(content.textContent,/IP-адреси/);
 ips.push({id:2,ip_address:"192.0.2.2",hostname:"",description:"No PTR task",enabled:true,ptr_checked_at:null,ptr_requested_at:null});
 await run('load()');assert.match(content.textContent,/PTR не перевірявся/);assert.doesNotMatch(content.textContent,/PTR очікує/);
 button("Знайти PTR").listeners.click();await flush();assert.equal(count("/api/ips/2/ptr"),1);assert.match(content.textContent,/PTR очікує/);

 button("Перевірити IP за всіма активними списками").listeners.click();await flush();await flush();assert.equal(count("/api/ips/1/check"),1);assert.equal(count("/api/ips/1/progress"),1);
 run('edit("ip",S.snapshot.ips[0])');assert.equal(document.getElementById("field-ip_address").value,"192.0.2.1");
 document.getElementById("editor").close();
 run('navigate("providers")');await flush();assert.match(content.textContent,/Test Provider/);
 run('S.tab="settings";openPage()');await flush();assert.match(content.textContent,/Приховано/);
 run('edit("setting",S.snapshot.settings[0])');assert.equal(document.getElementById("field-value").value,"");
 await document.getElementById("editor-form").listeners.submit({preventDefault(){}});
 assert(!Object.hasOwn(JSON.parse(calls.find(c=>c.method==="POST"&&c.path==="/api/provider-settings").body),"value"));
 run('S.tab="codes";openPage()');await flush();assert.match(content.textContent,/127\.0\.0\.2/);
 run('navigate("history")');await flush();assert.match(content.textContent,/Результатів немає/);
 run('navigate("events")');await flush();assert.match(content.textContent,/Event/);
 run('mutate("/events/1/ack",undefined,"Прочитано")');await flush();assert.equal(document.getElementById("event-count").hidden,true);
 run('navigate("settings")');await flush();assert.match(content.textContent,/test@example\.invalid/);
 const before=calls.length;interval();await flush();assert.equal(calls.length,before+2); // health + unread, not a snapshot
 assert.equal(count("/api/snapshot"),0);
 console.log("PASS: mock DOM: routes, summarized IPs, lazy listing details, hidden-tab polling, 60s health/dashboard, edit form and secret, history, event badge, notification settings.");
})().catch(e=>{console.error(e);process.exitCode=1});
