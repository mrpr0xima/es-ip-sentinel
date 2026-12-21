// Zero-dependency DOM-model test for app.js (not a real browser/layout test).
// Exercises rendering and form payloads without a database or DNSBL.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
class NodeModel{
 constructor(tag,text=""){this.tag=tag;this._text=String(text);this.children=[];this.listeners={};this.dataset={};this.className="";this.value="";this.checked=false;this.open=false;this.id="";this.style={};this.classList={toggle:(v,on)=>{this.className=this.className.split(" ").filter(x=>x&&x!==v).concat(on?[v]:[]).join(" ")}}}
 get textContent(){return this._text+this.children.map(c=>c.textContent).join("")}set textContent(v){this.children=[];this._text=String(v)}
 append(...nodes){for(const n of nodes)this.children.push(n instanceof NodeModel?n:new NodeModel("#text",n))}
 replaceChildren(...nodes){this.children=[];this._text="";this.append(...nodes)}
 addEventListener(k,fn){this.listeners[k]=fn}
 contains(n){return n===this||this.children.some(c=>c.contains(n))}
 querySelector(){return null}
 showModal(){this.open=true}close(){this.open=false}
 focus(){}
}
const tree=new NodeModel("body");
const ids=["content","editor","editor-form","editor-title","fields","form-error","notice","connection","event-count","page-title","page-description","refresh","cancel","cancel-top","save"];
for(const id of ids){const n=new NodeModel("div");n.id=id;tree.append(n)}
const nav=["dashboard","ips","providers","history","events"].map(page=>{const n=new NodeModel("button");n.dataset.page=page;tree.append(n);return n});
function lookup(n,id){if(n.id===id)return n;for(const c of n.children){const r=lookup(c,id);if(r)return r}return null}
const d={createElement:t=>new NodeModel(t),createTextNode:s=>new NodeModel("#text",s),getElementById:id=>lookup(tree,id),querySelectorAll:()=>nav,activeElement:null};
const fixture={providers:[{id:1,name:"Example",slug:"example",enabled:true}],blocklists:[{id:1,provider_id:1,provider_name:"Example",name:"Test",endpoint:"example.invalid",enabled:true,target_type:"ip",interval_seconds:3600,settings:{}}],settings:[{id:1,provider_id:1,key:"dqs_key",secret:true,value:null}],codes:[{id:1,blocklist_id:1,response_type:"a",code:"127.0.0.2",name:"Listed",result_type:"listed",severity:"critical",notify:true,enabled:true}],ips:[{id:1,ip_address:"192.0.2.1",enabled:true,hostname:"example.invalid",description:"Test"}],states:[{ip_id:1,blocklist_id:1,current_status:"listed",last_result_type:"provider_error",error_message:"Resolver refused",codes:[]}],stats:{checks_today:1,unread_events:1,recent:[]}};
const calls=[];
const ctx=vm.createContext({document:d,Node:NodeModel,console,URLSearchParams,Date,JSON,Number,Math,Object,Array,Set,String,Boolean,confirm:()=>true,setInterval:()=>0,setTimeout:()=>0,clearTimeout:()=>{},fetch:async(path,opts)=>{if(opts.method==="POST"){calls.push([path,JSON.parse(opts.body||"null"),opts.headers]);return{ok:true,json:async()=>({id:1})}}return{ok:true,json:async()=>path==="/api/snapshot"?fixture:[]}}});
const run=s=>vm.runInContext(s,ctx);
vm.runInContext(fs.readFileSync(require("node:path").join(__dirname,"../static/app.js"),"utf8"),ctx);
(async()=>{
 await new Promise(r=>setImmediate(r));
 assert.match(d.getElementById("content").textContent,/IP, що потребують уваги/);
 assert.match(d.getElementById("content").textContent,/Resolver refused/);
 for(const page of ["ips","providers","history","events"]){run(`S.page="${page}";render()`);assert(d.getElementById("content").children.length>0)}
 for(const tab of ["providers","blocklists","settings","codes"]){run(`S.page="providers";S.tab="${tab}";render()`);assert(d.getElementById("content").children.length>0)}
 for(const type of ["provider","blocklist","code","ip","bulk"]){run(`edit("${type}")`);assert(d.getElementById("fields").children.length>0);run("dialog.close()")}
 run('edit("setting",S.snapshot.settings[0])');
 assert.equal(d.getElementById("field-value").value,"");
 await d.getElementById("editor-form").listeners.submit({preventDefault(){}});
 const last=calls.at(-1);assert.equal(last[0],"/api/provider-settings");assert.equal(last[1].secret,true);assert(!Object.hasOwn(last[1],"value"));assert.equal(last[2]["X-Nakhliebnik"],"1");
 run('edit("ip")');d.getElementById("field-ip_address").value="198.51.100.2";
 await d.getElementById("editor-form").listeners.submit({preventDefault(){}});
 assert.equal(calls.at(-1)[1].ip_address,"198.51.100.2");
 console.log("DOM-model tests passed: all pages and configuration tabs render; editor forms generate expected payloads; existing secret stays hidden.");
})().catch(e=>{console.error(e);process.exitCode=1});
