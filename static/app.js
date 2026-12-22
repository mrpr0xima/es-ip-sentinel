"use strict";
const $=id=>document.getElementById(id);
const root=$("content"),dialog=$("editor"),form=$("editor-form");
const pages={
 dashboard:["Огляд","Поточна репутація IP та стан перевірок"],
 ips:["IP-адреси","Адреси, що перевіряються за активними списками"],
 providers:["Провайдери","Керуйте DNSBL, конфігурацією та інтерпретацією відповідей"],
 history:["Історія перевірок","Результати, коди відповідей та транспортні помилки"],
 events:["Події","Зміни репутації IP та проблеми перевірок"]
};
const S={page:"dashboard",snapshot:null,tab:"providers",search:"",status:"all",ipFilter:"",listFilter:"",before:"",history:[],events:[],requestId:0,editor:null};
const statusText={listed:"У списку",not_listed:"Чистий",unknown:"Невідомо",provider_error:"Помилка провайдера",transport_error:"Помилка DNS",config_error:"Помилка конфігурації",healthy:"Працює",failed:"Тест не пройдено",not_configured:"Тест не задано",status_change:"Зміна статусу",check_error:"Помилка перевірки",check_recovered:"Відновлено",critical:"Критичний",warning:"Попередження",info:"Інформаційний"};
const tones={listed:"bad",not_listed:"good",provider_error:"warn",transport_error:"warn",config_error:"warn",healthy:"good",failed:"bad",critical:"bad",warning:"warn",info:"info",check_error:"warn",check_recovered:"good",status_change:"info"};
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined&&text!==null)n.textContent=String(text);return n}
function append(parent,...children){for(const ch of children.flat())if(ch!==null&&ch!==undefined)parent.append(ch instanceof Node?ch:document.createTextNode(String(ch)));return parent}
function btn(text,fn,kind="secondary",small=false){const b=el("button",`button ${kind}${small?" small":""}`,text);b.type="button";b.addEventListener("click",fn);return b}
function badge(status,label){return el("span",`badge ${tones[status]||""}`,label||statusText[status]||status||"—")}
function date(value){return value?new Date(value).toLocaleString("uk-UA",{dateStyle:"short",timeStyle:"short"}):"—"}
function primary(a,b){return append(el("div"),el("div","cell-primary",a),b?el("div","cell-sub",b):null)}
function actions(...nodes){return append(el("div","action-row"),...nodes)}
function panel(title,body,actions=[]){return append(el("section","panel"),append(el("div","panel-header"),el("h2","",title),append(el("div","panel-actions"),...actions)),body)}
function table(headers,rows,empty="Немає даних"){if(!rows.length)return el("div","empty",empty);let t=el("table"),head=el("thead"),hr=el("tr"),body=el("tbody");headers.forEach(h=>hr.append(el("th","",h)));head.append(hr);for(const row of rows){const tr=el("tr");row.forEach(c=>tr.append(append(el("td"),c)));body.append(tr)}return append(el("div","table-wrap"),append(t,head,body))}
function message(text,error=false){const n=$("notice");n.className=`notice${error?" error":""}`;n.textContent=text;n.hidden=false;clearTimeout(message.timer);message.timer=setTimeout(()=>n.hidden=true,6500)}
async function api(path,method="GET",body){const opts={method,headers:{"Accept":"application/json"}};if(method!=="GET"){opts.headers["X-ES-IP-Sentinel"]="1";if(body!==undefined){opts.headers["Content-Type"]="application/json";opts.body=JSON.stringify(body)}}const r=await fetch("/api"+path,opts),data=await r.json().catch(()=>({error:"Некоректна відповідь сервера"}));if(!r.ok)throw new Error(data.error||`HTTP ${r.status}`);return data}
function connection(ok){const a=$("connection");a.className=`connection ${ok?"ok":"fail"}`;a.textContent=ok?"Сервер доступний":"Сервер недоступний"}
async function load(quiet=false){try{S.snapshot=await api("/snapshot");connection(true);$("event-count").textContent=S.snapshot.stats.unread_events||"";if(S.page==="history"||S.page==="events"){if(!quiet||(!dialog.open&&!S.before))await loadRows()}else if(!dialog.open&&!root.contains(document.activeElement))render();else if(!quiet&&!dialog.open)render()}catch(e){connection(false);if(!quiet)message(e.message,true);if(!S.snapshot)root.replaceChildren(el("div","empty","Не вдалося підключитися до PostgreSQL/API."))}}
async function mutate(path,body,success){try{const r=await api(path,"POST",body);message(typeof success==="function"?success(r):success);await load();return r}catch(e){message(e.message,true);return null}}
function navigate(page){S.page=page;S.search="";S.status="all";S.before="";S.ipFilter="";S.listFilter="";if(page==="history"||page==="events")S[page]=[];for(const b of document.querySelectorAll(".nav"))b.classList.toggle("active",b.dataset.page===page);$("page-title").textContent=pages[page][0];$("page-description").textContent=pages[page][1];if(page==="history"||page==="events")loadRows();else render()}
document.querySelectorAll(".nav").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.page)));
$("refresh").addEventListener("click",()=>load());
function options(select,items,selected){for(const [value,label] of items){const o=el("option","",label);o.value=String(value);select.append(o)}select.value=String(selected??"");return select}
function selector(items,value,change){const x=options(el("select"),items,value);x.addEventListener("change",()=>change(x.value));return x}
function findIp(id){return S.snapshot.ips.find(x=>x.id===id)}
function findList(id){return S.snapshot.blocklists.find(x=>x.id===id)}
function findProvider(id){return S.snapshot.providers.find(x=>x.id===id)}
function listName(id){const b=findList(id);return b?`${b.provider_name} · ${b.name}`:"—"}
function safeValue(s){return String(s??"").toLowerCase()}
function searchMatch(...values){return !S.search||values.some(v=>safeValue(v).includes(S.search.toLowerCase()))}
function searchBox(placeholder){const i=el("input");i.placeholder=placeholder;i.value=S.search;i.type="search";i.addEventListener("input",()=>{S.search=i.value;const pos=i.selectionStart;render();const newInput=root.querySelector('input[type="search"]');if(newInput){newInput.focus();try{newInput.setSelectionRange(pos,pos)}catch(_){}}});return i}
function metric(label,value,sub,tone=""){return append(el("div",`metric ${tone}`),el("small","",label),el("strong","",value),el("div","sub",sub))}
function render(){if(!S.snapshot)return;root.replaceChildren();if(S.page==="dashboard")renderDashboard();else if(S.page==="ips")renderIps();else if(S.page==="providers")renderProviders();else if(S.page==="history")renderHistory();else renderEvents()}
function errors(s){return s.last_result_type&&!["listed","not_listed"].includes(s.last_result_type)}
function stateBadge(s){return append(el("div","badge-stack"),badge(s.current_status),errors(s)?badge(s.last_result_type):null)}
function stateCodes(s){return append(el("div","badge-stack"),...(s.codes||[]).map(c=>badge(c.severity,c.name||c.code)),s.error_message?el("div","error-text",s.error_message):null)}
function renderDashboard(){const d=S.snapshot,active=d.ips.filter(i=>i.enabled&&!i.archived_at),listed=new Set(d.states.filter(s=>s.current_status==="listed").map(s=>s.ip_id)),errorSet=new Set(d.states.filter(errors).map(s=>s.ip_id)),cards=append(el("div","metrics"),metric("Активні IP",active.length,`${d.blocklists.filter(b=>b.enabled&&findProvider(b.provider_id)?.enabled).length} активних списків`),metric("IP у списках",listed.size,"Останній підтверджений статус",listed.size?"alert":""),metric("IP з помилками",errorSet.size,"Остання перевірка неуспішна",errorSet.size?"warning":""),metric("Перевірок за 24 год",d.stats.checks_today,"Усі результати"));root.append(cards);
 const recent=d.stats.recent||[],chart=el("div","panel-body chart"),max=Math.max(1,...recent.map(r=>Number(r.total)));if(!recent.length)chart.append(el("div","empty","Графік з’явиться після перших перевірок."));else recent.forEach(r=>{let p=el("progress");p.max=max;p.value=Number(r.total);p.title=`${r.total} перевірок, ${r.listed} у списках, ${r.errors} помилок`;append(chart,append(el("div","chart-row"),el("span","",new Date(r.hour).toLocaleTimeString("uk-UA",{hour:"2-digit",minute:"2-digit"})),p,el("span","",r.total)))});
 const health=el("div","panel-body");if(!d.blocklists.length)health.append(el("div","empty","Додайте DNSBL-провайдера."));else d.blocklists.forEach(b=>health.append(append(el("div","summary-line"),primary(b.name,b.provider_name),badge(b.enabled&&findProvider(b.provider_id)?.enabled?b.health_status||"unknown":"unknown",b.enabled&&findProvider(b.provider_id)?.enabled?null:"Вимкнено"))));
 root.append(append(el("div","overview-grid"),panel("Перевірки за 24 години",chart),panel("Стан джерел",health,[btn("Провайдери",()=>navigate("providers"),"secondary",true)])));
 const shown=d.states.filter(s=>s.current_status==="listed"||errors(s)).sort((a,b)=>Number(b.current_status==="listed")-Number(a.current_status==="listed"));
 root.append(panel("IP, що потребують уваги",table(["IP-адреса","DNSBL","Статус","Коди / помилки","Перевірено"],shown.map(s=>[primary(findIp(s.ip_id)?.ip_address,findIp(s.ip_id)?.hostname),listName(s.blocklist_id),stateBadge(s),stateCodes(s),date(s.last_checked_at)]),"Проблемних станів не зафіксовано. Це не означає, що всі IP вже перевірено."),[btn("Усі IP",()=>navigate("ips"),"secondary",true)]));
}
function renderIps(){const d=S.snapshot;root.append(append(el("div","toolbar"),searchBox("IP, hostname, опис"),selector([["all","Усі статуси"],["listed","У списках"],["errors","З помилками"],["active","Активні"],["archived","Архів"]],S.status,v=>{S.status=v;render()}),el("div","fill"),btn("Імпорт IP",()=>edit("bulk"),"secondary"),btn("Додати IP",()=>edit("ip"),"primary")));
 const rows=d.ips.filter(i=>{const states=d.states.filter(s=>s.ip_id===i.id);return searchMatch(i.ip_address,i.hostname,i.description)&&({all:true,listed:states.some(s=>s.current_status==="listed"),errors:states.some(errors),active:i.enabled&&!i.archived_at,archived:!!i.archived_at}[S.status])}).map(i=>{const st=d.states.filter(s=>s.ip_id===i.id),states=append(el("div","badge-stack"),...st.map(s=>{const b=stateBadge(s);b.title=listName(s.blocklist_id);return b}));if(!st.length)states.append(badge("unknown",i.archived_at?"Архів":i.enabled?"Очікує перевірки":"Вимкнено"));return [primary(i.ip_address,i.hostname),i.description||"—",states,st.length?Math.max(...st.map(s=>new Date(s.last_checked_at||0).getTime()))>0?date(Math.max(...st.map(s=>new Date(s.last_checked_at||0).getTime()))):"—":"—",actions(btn("Редагувати",()=>edit("ip",i),"secondary",true),btn("Історія",()=>{navigate("history");S.ipFilter=String(i.id);loadRows()},"secondary",true),...(i.enabled&&!i.archived_at?[btn("Перевірити",()=>mutate(`/ips/${i.id}/check`,undefined,r=>r.queued?`Поставлено в чергу: ${r.queued}`:"Немає активних сумісних списків"),"secondary",true)]:[]))]});
 root.append(panel(`IP-адреси · ${rows.length}`,table(["IP / hostname","Опис","Стани","Остання перевірка","Дії"],rows,"Додайте першу IP-адресу або змініть фільтр.")));
}
function renderProviders(){const d=S.snapshot;const tabs=append(el("div","tabs"),...[["providers","Провайдери"],["blocklists","DNSBL-списки"],["settings","Налаштування"],["codes","Коди відповідей"]].map(([key,label])=>{const b=el("button",`tab${S.tab===key?" active":""}`,label);b.addEventListener("click",()=>{S.tab=key;S.search="";render()});return b}));root.append(tabs);
 const types={providers:["Провайдер","provider"],blocklists:["DNSBL-список","blocklist"],settings:["Налаштування","setting"],codes:["Код відповіді","code"]};
 root.append(append(el("div","toolbar"),searchBox("Пошук"),el("div","fill"),btn("Додати",()=>edit(types[S.tab][1]),"primary")));
 if(S.tab==="providers"){root.append(el("div","inline-note","Шаблони Spamhaus вимкнені за замовчуванням. Перед ввімкненням перевірте права доступу, умови використання та контрольний запит."));root.append(panel("Провайдери",table(["Назва","Slug","Списки","Стан","Дії"],d.providers.filter(p=>searchMatch(p.name,p.slug,p.description)).map(p=>[primary(p.name,p.description),p.slug,d.blocklists.filter(b=>b.provider_id===p.id).length,badge(p.enabled?"healthy":"unknown",p.enabled?"Активний":"Вимкнено"),actions(btn("Редагувати",()=>edit("provider",p),"secondary",true),btn("+ DNSBL",()=>edit("blocklist",{provider_id:p.id}),"secondary",true))]))))}
 else if(S.tab==="blocklists"){root.append(panel("DNSBL-списки",table(["Список / зона","Тип IP","Інтервал","Контрольний тест","Стан","Дії"],d.blocklists.filter(b=>searchMatch(b.name,b.provider_name,b.endpoint)).map(b=>[primary(`${b.provider_name} · ${b.name}`,b.endpoint),b.target_type,`${b.interval_seconds/60} хв`,append(el("div"),badge(b.health_status||"unknown"),el("div","cell-sub",date(b.health_checked_at))),badge(b.enabled?"healthy":"unknown",b.enabled?"Увімкнено":"Вимкнено"),actions(btn("Редагувати",()=>edit("blocklist",b),"secondary",true),btn("Тест",()=>{if(confirm("Виконати контрольний DNS-запит до провайдера?"))mutate(`/blocklists/${b.id}/test`,undefined,r=>`${statusText[r.status]||r.status}: ${r.message}`)},"secondary",true),btn("+ Код",()=>edit("code",{blocklist_id:b.id}),"secondary",true))]))))}
 else if(S.tab==="settings"){root.append(panel("Налаштування провайдерів",table(["Провайдер","Ключ","Значення","Дії"],d.settings.filter(s=>searchMatch(findProvider(s.provider_id)?.name,s.key)).map(s=>[findProvider(s.provider_id)?.name||"—",el("span","mono",s.key),s.secret?badge("info","Приховано"):el("span","mono",JSON.stringify(s.value)),btn("Редагувати",()=>edit("setting",s),"secondary",true)]),"Для DQS створіть dqs_key як секретне налаштування провайдера.")))}
 else{root.append(panel("Коди відповідей",table(["DNSBL","Тип / код","Назва","Інтерпретація","Критичність","Сповіщення","Дії"],d.codes.filter(c=>searchMatch(listName(c.blocklist_id),c.code,c.name,c.description)).map(c=>[listName(c.blocklist_id),primary(c.response_type.toUpperCase(),c.code),primary(c.name,c.description),badge(c.result_type),badge(c.severity),c.enabled?(c.notify?"Так":"Ні"):"Вимкнено",btn("Редагувати",()=>edit("code",c),"secondary",true)]))))}
}
async function loadRows(){if(!S.snapshot)return;const token=++S.requestId,page=S.page,q=new URLSearchParams({limit:"100"});if(S.ipFilter)q.set("ip_id",S.ipFilter);if(S.listFilter)q.set("blocklist_id",S.listFilter);if(S.before)q.set("before_id",S.before);try{const rows=await api(`/${page}?${q}`);if(token===S.requestId&&S.page===page){S[page]=rows;render()}}catch(e){message(e.message,true)}}
function historyToolbar(){return append(el("div","toolbar"),selector([["","Усі IP"],...S.snapshot.ips.map(i=>[i.id,i.ip_address])],S.ipFilter,v=>{S.ipFilter=v;S.before="";loadRows()}),selector([["","Усі DNSBL"],...S.snapshot.blocklists.map(b=>[b.id,listName(b.id)])],S.listFilter,v=>{S.listFilter=v;S.before="";loadRows()}),el("div","fill"),btn("Оновити",()=>{S.before="";loadRows()}))}
function pager(rows){return append(el("div","pagination"),...(S.before?[btn("На початок",()=>{S.before="";loadRows()},"secondary",true)]:[]),...(rows.length===100?[btn("Старіші",()=>{S.before=String(rows.at(-1).id);loadRows()},"secondary",true)]:[]))}
function renderHistory(){root.append(historyToolbar());const rows=S.history;root.append(panel("Результати",append(el("div"),table(["Час","IP","DNSBL","Результат","Коди / помилка","Тривалість"],rows.map(r=>[date(r.checked_at),el("span","mono",r.ip_address),`${r.provider_name} · ${r.blocklist_name}`,badge(r.result_type),append(el("div"),append(el("div","badge-stack"),...(r.codes||[]).map(c=>badge(c.severity,`${c.code} · ${c.name}`))),r.error_message?el("div","error-text",r.error_message):null),`${r.duration_ms} мс · ${r.attempts} спр.`]),"Історія поки порожня."),pager(rows))))}
function renderEvents(){root.append(historyToolbar());const rows=S.events;root.append(panel("Події",append(el("div"),table(["Час","IP","DNSBL","Тип","Опис","Стан"],rows.map(r=>[date(r.occurred_at),el("span","mono",r.ip_address),`${r.provider_name} · ${r.blocklist_name}`,append(el("div","badge-stack"),badge(r.kind),badge(r.severity)),r.message,r.acknowledged_at?badge("good","Переглянуто"):btn("Позначити прочитаною",()=>mutate(`/events/${r.id}/ack`,undefined,"Подію позначено прочитаною"),"secondary",true)]),"Подій поки немає."),pager(rows))))}
const configs={
 provider:{title:"Провайдер",path:"/providers",fields:[
  ["name","Назва","text","",true],["slug","Slug","text","",true],["description","Опис","textarea",""],["website_url","Сайт","url",""],["documentation_url","Документація","url",""],["terms_url","Умови використання","url",""],["enabled","Провайдер увімкнено","checkbox",false]]},
 blocklist:{title:"DNSBL-список",path:"/blocklists",fields:[
  ["provider_id","Провайдер","provider",undefined,true],["name","Назва","text","",true],["endpoint","DNS-зона або шаблон","text","",true,"Наприклад: zen.spamhaus.org або {dqs_key}.zen.dq.spamhaus.net"],["target_type","Тип IP","select","ip",true,null,[["ip","IPv4 та IPv6"],["ipv4","IPv4"],["ipv6","IPv6"]]],["interval_seconds","Інтервал, секунд","number",3600,true,"Від 300 до 604800"],["timeout_ms","Таймаут, мс","number",5000,true],["max_retries","Повторні спроби","number",1,true],["priority","Пріоритет (менше — вище)","number",100,true],["description","Опис","textarea",""],["settings","Додаткові налаштування (JSON)","json",{},true,'Наприклад: {"test_positive_ip":"127.0.0.2","test_expected_codes":["127.0.0.2"]}'],["enabled","Список увімкнено","checkbox",false]]},
 setting:{title:"Налаштування провайдера",path:"/provider-settings",fields:[
  ["provider_id","Провайдер","provider",undefined,true],["key","Ключ","text","",true],["value","Значення","setting","",false,"JSON або звичайний текст; порожнє поле залишає наявний секрет без змін."],["secret","Приховати значення в UI","checkbox",false]]},
 code:{title:"Код відповіді",path:"/response-codes",fields:[
  ["blocklist_id","DNSBL-список","list",undefined,true],["response_type","Тип відповіді","select","a",true,null,[["a","A-запис"],["dns","DNS-код"]]],["code","Код","text","",true,"IPv4-адреса відповіді, NXDOMAIN або NODATA"],["name","Назва","text","",true],["description","Опис","textarea",""],["result_type","Інтерпретація","select","unknown",true,null,[["listed","У списку"],["not_listed","Чистий"],["provider_error","Помилка провайдера"],["unknown","Невідомо"]]],["severity","Критичність","select","info",true,null,[["info","Інформаційний"],["warning","Попередження"],["critical","Критичний"]]],["notify","Враховувати критичність у подіях","checkbox",false],["enabled","Код активний","checkbox",true]]},
 ip:{title:"IP-адреса",path:"/ips",fields:[["ip_address","IP-адреса","text","",true,"Одна IPv4 або IPv6 адреса"],["hostname","Hostname","text",""],["description","Опис","textarea",""],["enabled","Моніторинг увімкнено","checkbox",true],["archived","Архівувати (історія збережеться)","checkbox",false]]},
 bulk:{title:"Імпорт IP",path:"/ips/bulk",fields:[["addresses","IP-адреси","textarea","",true,"Розділяйте новим рядком, пробілом, комою або крапкою з комою. До 2000 адрес. Дублікати пропускаються."]]}
};
function edit(type,model={}){
 const cfg=configs[type],existing=!!model.id;
 if(type==="blocklist"&&S.snapshot.providers.length===0){message("Спочатку створіть провайдера.",true);return}
 if(type==="setting"&&S.snapshot.providers.length===0){message("Спочатку створіть провайдера.",true);return}
 if(type==="code"&&S.snapshot.blocklists.length===0){message("Спочатку створіть DNSBL-список.",true);return}
 S.editor={type,model};$("editor-title").textContent=`${existing?"Редагувати":type==="bulk"?"":"Додати"} ${cfg.title}`.trim();$("form-error").hidden=true;const fieldRoot=$("fields");fieldRoot.replaceChildren();const inputs={};
 for(const [key,label,kind,def,required,hint,items] of cfg.fields){
  let value=key==="archived"?!!model.archived_at:(model[key]??def),node;
  if(kind==="provider"||kind==="list"||kind==="select"){
   const choices=kind==="provider"?S.snapshot.providers.map(p=>[p.id,p.name]):kind==="list"?S.snapshot.blocklists.map(b=>[b.id,listName(b.id)]):items;
   node=options(el("select"),choices,value??choices[0]?.[0]);if(existing&&(kind==="provider"||kind==="list"))node.disabled=true;
  }else if(kind==="textarea"||kind==="json"){node=el("textarea");node.value=kind==="json"?JSON.stringify(value??{},null,2):value??""}
  else{node=el("input");node.type=kind==="setting"?(model.secret?"password":"text"):kind;
   if(kind==="checkbox")node.checked=!!value;
   else if(kind==="setting")node.value=model.secret?"":(existing?JSON.stringify(value):"");
   else node.value=value??"";
   if(existing&&key==="ip_address")node.readOnly=true;
   if(kind==="number"){node.step="1";if(key==="interval_seconds"){node.min="300";node.max="604800"}if(key==="timeout_ms"){node.min="500";node.max="30000"}if(key==="max_retries"){node.min="0";node.max="3"}}
  }
  node.id=`field-${key}`;node.required=!!required;node.dataset.kind=kind;node.name=key;inputs[key]=node;
  const l=el("label","",label);l.htmlFor=node.id;
  const wrap=el("div",kind==="checkbox"?"field full check-field":`field${["textarea","json","setting","provider","list"].includes(kind)||key==="endpoint"?" full":""}`);
  if(kind==="checkbox")append(wrap,node,l);else append(wrap,l,node,hint?el("small","",hint):null);
  fieldRoot.append(wrap);
 }
 if(inputs.secret)inputs.secret.addEventListener("change",()=>inputs.value.type=inputs.secret.checked?"password":"text");
 dialog.showModal();
}
$("cancel").addEventListener("click",()=>dialog.close());$("cancel-top").addEventListener("click",()=>dialog.close());
form.addEventListener("submit",async e=>{
 e.preventDefault();if(!S.editor)return;
 const {type,model}=S.editor,cfg=configs[type],payload={};if(model.id)payload.id=model.id;
 $("form-error").hidden=true;$("save").disabled=true;
 try{
  for(const [key,,kind] of cfg.fields){const i=$(`field-${key}`);if(kind==="checkbox")payload[key]=i.checked;else if(["provider","list","number"].includes(kind))payload[key]=Number(i.value);else if(kind==="json")payload[key]=JSON.parse(i.value);else if(kind==="setting"){if(i.value.trim()===""&&model.secret&&model.id){continue}try{payload[key]=JSON.parse(i.value)}catch(_){payload[key]=i.value}}else payload[key]=i.value}
  const r=await api(cfg.path,"POST",payload);dialog.close();message(type==="bulk"?`Додано ${r.inserted}; пропущено ${r.skipped}.`:"Збережено");await load();
 }catch(e){$("form-error").textContent=e.message;$("form-error").hidden=false}finally{$("save").disabled=false}
});
load();setInterval(()=>load(true),20000);
