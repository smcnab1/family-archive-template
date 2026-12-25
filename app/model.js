'use strict';
const $=id=>document.getElementById(id), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let D,people={},records=[],edges=[],state,revision=0,base,dirty=false,sending=false,conflict=null,statusText='Opening',saveTimer,label='Archive edit',prepared=false;
let chosen='',mode='tree',trace=null,page='Tree',stack=[],theme='Auto',side='both',showLiving=true,qPeople='',toastTimer;
// The Worker sets this for the public demo. Every read-only check goes through here.
const readOnly=()=>D?.readOnly===true;
const normal=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(), same=(a,b)=>JSON.stringify(a)===JSON.stringify(b), copy=x=>structuredClone(x);
const safeId=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(x)&&!(x in Object.prototype)&&!['prototype'].includes(x);
const validMedia=s=>typeof s==='string'&&(/^\/api\/media\/[a-f0-9]{64}$/.test(s)||/^data:(image\/(jpeg|png|webp)|application\/pdf);base64,[A-Za-z0-9+/]+=*$/.test(s));
const safeMedia=s=>validMedia(s)?s:'';
const archiveFile=path=>{if(!path||typeof path!=='string'||path.includes('..')||!/^([\w-]+\/)*[\w ()\-.,’]+$/.test(path))return '';return '/data/'+path.split('/').map(encodeURIComponent).join('/')};
// Uploads, plus stored files whose address is exactly what archiveFile would build.
function viewable(url){
 if(safeMedia(url))return url;
 try{return url.startsWith('/data/')&&archiveFile(decodeURIComponent(url.slice(6)))===url?url:''}catch{return ''}
}
// A link's type describes the person it points to. The second name describes the person it comes from.
const kinship={parent:['Parent','Child'],sibling:['Sibling','Sibling'],partner:['Partner','Partner'],
 grandchild:['Grandchild','Grandparent'],granddaughter:['Granddaughter','Grandparent'],grandson:['Grandson','Grandparent'],
 nephew:['Nephew','Uncle or aunt'],niece:['Niece','Uncle or aunt'],
 stepchild:['Stepchild','Step-parent'],stepson:['Stepson','Step-parent'],stepdaughter:['Stepdaughter','Step-parent']};
const relation=(e,k)=>Object.hasOwn(kinship,e.type)?kinship[e.type][e.from===k?0:1]:'Relative ('+e.type+')';
const levels=['Confirmed','Probable','Tentative'];
const wording=text=>/^confirmed\b/i.test(text)?'Confirmed':/^probable\b/i.test(text)?'Probable':'Tentative';
// Links reviewed in the editor carry a certainty. Older links are read from the tentative flag, then the assessment.
const linkCertainty=e=>levels.includes(e.certainty)?e.certainty:e.tentative===false?'Confirmed':wording(String(e.assessment??'').trim());
// Family accounts count as confirmed, as they do for links.
const personCertainty=p=>/^family\b/i.test(p.grade??'')?'Confirmed':wording(String(p.grade??'').trim());
const weakest=(...list)=>levels[Math.max(...list.map(v=>levels.indexOf(v)))];
const empty=()=>({people:{},links:{},memo:{},records:{},imports:{}});
const urlOK=s=>typeof s==='string'&&/^https?:\/\//i.test(s);
const external=(url,title)=>urlOK(url)?'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(title)+'</a>':'';
const initials=p=>p.name.trim().split(/\s+/).filter((v,i,a)=>!i||i===a.length-1).map(v=>v[0]).join('').toUpperCase();
// "Private" in dates marks a living person. It is a placeholder, so it is never displayed.
const isPrivate=v=>normal(v).trim()==='private';
const recordedDates=p=>isPrivate(p.dates)?'':p.dates||'';
// Recorded dates come first: they can hold detail that born and died lack, such as "c. 1832".
const dates=p=>recordedDates(p)||[p.born,p.died&&'d. '+p.died].filter(Boolean).join(' · ')||'Dates unknown';
// The base profile is checked too, so an edit to dates cannot unmark someone.
const isLiving=id=>!people[id].died&&(isPrivate(D.people[id]?.dates)||isPrivate(people[id].dates));
const isHidden=id=>!showLiving&&isLiving(id);
// Text as plain lower-case words, so punctuation, accents and line breaks never hide a match.
const plainWords=s=>normal(s).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
// Ways a text can name someone: the full name, first and last name in either order (with up to two words
// between), and any name in quotes or brackets. A first name alone is too common to match.
function nameForms(name){
 const aside=/(?<=^|\s)(?:["“]([^"”]+)["”]|['‘]([^'’]+)['’]|[(\[]([^)\]]+)[)\]])(?=[\s,]|$)/g;
 const main=plainWords(name.replace(aside,' ')).replace(/ (jr|sr|i{2,3}|iv)$/,'').split(' '),[first,last]=[main[0],main.at(-1)];
 const forms=[plainWords(name),main.join(' ')];
 if(main.length>1)forms.push(first+'(?: \\S+){0,2} '+last,last+' '+first);
 for(const [,double,single,bracket] of name.matchAll(aside)){
  // Brackets often hold a birth surname, which the whole family shares, so they only count beside another name.
  const other=plainWords(double||single||bracket).replace(/^(nee|born|formerly|aka|known as) /,'');
  if(other)forms.push(...(bracket?[]:[other]),first+' '+other,other+' '+last)
 }
 return forms.filter(Boolean)
}
const hiddenNames=()=>derive('hiddenNames',()=>{
 const forms=Object.keys(people).filter(isHidden).flatMap(id=>[people[id].name,D.people[id]?.name||'']).flatMap(nameForms);
 return forms.length?new RegExp('(?:^| )(?:'+[...new Set(forms)].join('|')+')(?= |$)'):null
});
const mentionsHidden=(...text)=>!showLiving&&!!hiddenNames()?.test(plainWords(text.flat(Infinity).join(' ')));
// Everything below hides a whole item when it is linked to a hidden person or names one. Display, counts,
// filters and search must use these lists, not records, D.branches, D.placeNotes or D.logbook.
const hiddenRecords=()=>derive('hiddenRecords',()=>new Set(showLiving?[]:records.filter(r=>regPeople(r).some(isHidden)||
 mentionsHidden(Object.entries(r).map(([k,v])=>k==='scan'?'':v),D.pictures?.[r.pic],D.transcriptions?.[r.id],state.memo[r.id]?.text,(D.manifest||[]).filter(m=>m?.id===r.id).map(m=>[m.original,m.file]))).map(r=>r.id)));
const openRecord=id=>!hiddenRecords().has(id);
const shownRecords=()=>derive('shownRecords',()=>records.filter(r=>openRecord(r.id)));
const allShown=codes=>String(codes||'').split(' ').every(openRecord);
const shownBranches=()=>derive('shownBranches',()=>(D.branches||[]).map(([name,why,codes],i)=>({i,name,why,codes})).filter(b=>allShown(b.codes)&&!mentionsHidden(b.name,b.why)));
const shownLog=()=>(D.logbook||[]).filter(entry=>!mentionsHidden(entry));
const assessment=e=>[e.from,e.to].some(id=>people[id]&&isHidden(id))||mentionsHidden(e.assessment)?'Living people’s details are hidden.':e.assessment;
const orHidden=text=>showLiving?text:'Nothing to show while living people’s details are hidden.';
// Use this to display a person. Editors, saves, backups and GEDCOM exports read people directly.
const shown=id=>showLiving?people[id]:derive('shown',()=>Object.fromEntries(Object.entries(people).map(([id,p])=>{
 const next={...p,refs:p.refs.filter(openRecord)};
 if(isHidden(id))Object.assign(next,{born:'',dates:'',url:'',scan:''});
 for(const field of ['story','source','notes'])if(isHidden(id)||mentionsHidden(p[field]))next[field]='';
 return [id,next]
})))[id];
function linkKey(e){return [e.type,e.from,e.to].join('~')}
function compose(s){
 const pp=copy(D.people),rr=[...D.library];
 for(const k of Object.keys(s))if(!Object.hasOwn(empty(),k)||typeof s[k]!=='object'||!s[k]||Array.isArray(s[k]))throw Error('Invalid archive section.');
 for(const [id,p] of Object.entries(s.people)){
  if(!safeId(id)||!p||typeof p!=='object')throw Error('Invalid profile ID.');
  for(const [f,v] of Object.entries(p)){
   if(f==='parents'){if(!Array.isArray(v)||v.length>2||v.some(x=>x!==null&&!safeId(x)))throw Error('Check the parents.');continue}
   if(!['name','story','place','born','died','dates','source','url','notes','scan','photo','location'].includes(f)||typeof v!=='string'||(['photo','scan'].includes(f)&&v&&!validMedia(v)))throw Error('Unsupported profile field '+f)
  }
  const next=pp[id]={parents:[null,null],refs:[],grade:'Personal',...pp[id],...p};
  if(!next.name?.trim())throw Error('A name is required.');
 }
 if(Object.keys(pp).length>1200)throw Error('This edition supports up to 1,200 people.');
 const links=[];
 for(const [id,p] of Object.entries(pp)){
  const parents=p.parents.filter(Boolean);
  if(new Set(parents).size!==parents.length)throw Error('Duplicate parent.');
  for(const target of parents){
   if(!pp[target])throw Error('Unknown parent of '+p.name);
   const edge=D.relationships.find(e=>e.type==='parent'&&e.from===id&&e.to===target);
   links.push(edge||{from:id,to:target,type:'parent',assessment:'Personal addition',tentative:true,refs:[]})
  }
 }
 links.push(...D.relationships.filter(e=>e.type!=='parent'));
 for(const [key,e] of Object.entries(s.links)){
  if(!e||!safeId(e.from)||!safeId(e.to)||e.from===e.to||!pp[e.from]||!pp[e.to]||!Object.hasOwn(kinship,e.type)||key!==linkKey(e)||typeof e.tentative!=='boolean'||(e.certainty!==undefined&&!levels.includes(e.certainty))||typeof e.assessment!=='string'||!Array.isArray(e.refs)||!e.refs.every(safeId))throw Error('Invalid family link.');
  const i=links.findIndex(v=>linkKey(v)===key);if(i>=0)links.splice(i,1);
  if(!e.hidden&&(e.type!=='parent'||pp[e.from].parents.includes(e.to)))links.push(e)
 }
 let stack=new Set,done=new Set;
 function visit(id){
  if(done.has(id))return;
  if(stack.has(id))throw Error('A person cannot be their own ancestor.');
  stack.add(id);pp[id].parents.filter(Boolean).forEach(visit);stack.delete(id);done.add(id)
 }
 Object.keys(pp).forEach(visit);
 for(const [id,r] of Object.entries(s.records)){
  if(!safeId(id)||id!==r.id||!r.personal||!r.title?.trim()||D.library.some(x=>x.id===id)||!Array.isArray(r.persons)||r.persons.some(v=>!safeId(v)||!pp[v])||(r.scan&&!safeMedia(r.scan))||r.pic)throw Error('Check personal record '+id);
  for(const f of ['title','source','url','ref','detail','grade','review'])if(typeof r[f]!=='string')throw Error('Check record field '+f);
  if(r.year!==null&&!Number.isInteger(r.year))throw Error('Check record year.');
  rr.push(r);r.persons.forEach(k=>pp[k].refs.push(id))
 }
 for(const [id,m] of Object.entries(s.memo))if(!safeId(id)||typeof m.text!=='string'||typeof m.flag!=='boolean')throw Error('Check record notes.');
 return {pp,rr,links}
}
function apply(s){
 const m=compose(s);state=s;people=m.pp;records=m.rr;edges=m.links;
 if(!people[chosen])chosen=Object.keys(people)[0]||''
}
// Lists worked out from the archive are kept until it changes. apply() always replaces people.
const derived=new Map();let derivedFrom;
function derive(key,build){
 if(derivedFrom!==people){derived.clear();derivedFrom=people}
 key+=showLiving;if(!derived.has(key))derived.set(key,build());return derived.get(key)
}
const locations=p=>[...new Set([p.place,p.location].filter(Boolean).flatMap(v=>v.split(' · ')).filter(v=>v!=='Family account'))];
const placeNames=()=>derive('places',()=>[...new Set([...Object.keys(D.townRefs||{}),...Object.keys(D.placeNotes||{}),...Object.values(people).flatMap(locations)])].filter(name=>showLiving||
 allShown(Object.hasOwn(D.townRefs||{},name)?D.townRefs[name]:'')&&!mentionsHidden(name,Object.hasOwn(D.placeNotes||{},name)?D.placeNotes[name]:'')&&!Object.keys(people).some(id=>isHidden(id)&&locations(people[id]).includes(name))).sort());
function findPath(start,end,all=true){
 let visited=new Map([[start,null]]),queue=[start];
 for(const k of queue){
  if(k===end){let ids=[];for(let t=end;t;t=visited.get(t))ids.unshift(t);return ids}
  for(const e of edges){
   if(!all&&linkCertainty(e)!=='Confirmed')continue;
   let id=e.from===k?e.to:e.to===k?e.from:null;
   if(id&&!visited.has(id)){visited.set(id,k);queue.push(id)}
  }
 }
 return null
}
const readFile=f=>new Promise((resolve,reject)=>{let r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('File could not be read.'));r.readAsDataURL(f)});
async function request(url,options={}){
 const headers=new Headers(options.headers);
 if(D?.namespace)headers.set('X-Archive-Namespace',D.namespace);
 const r=await fetch(url,{cache:'no-store',credentials:'same-origin',redirect:'error',...options,headers});
 const data=await r.json().catch(()=>null);
 if(!r.ok||!data)throw Object.assign(Error(data?.error||'Please reopen the private site and sign in.'),{status:r.status});
 return data
}
async function upload(file,pdf=false){
 if(readOnly()||!file||!file.size)return '';
 if(file.size>12582912||!['image/png','image/jpeg','image/webp',...(pdf?['application/pdf']:[])].includes(file.type))throw Error('Choose a JPG, PNG or WebP'+(pdf?' or PDF':'')+' up to 12 MiB.');
 return (await request('/api/media',{method:'POST',headers:{'Content-Type':file.type},body:file})).url
}
function download(filename,string,mime){
 const u=URL.createObjectURL(new Blob([string],{type:mime}));saveURL(u,filename);setTimeout(()=>URL.revokeObjectURL(u),60000)
}
function saveURL(url,filename){const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove()}
let cache;
async function localDB(){
 if(cache)return cache;
 cache=await new Promise((ok,no)=>{const req=indexedDB.open('family-archive',1);req.onupgradeneeded=()=>req.result.createObjectStore('edits');req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error)});return cache
}
async function storage(id,value){
 const db=await localDB();return new Promise((ok,no)=>{
  const tx=db.transaction('edits',value===undefined?'readonly':'readwrite'),store=tx.objectStore('edits');
  const op=value===null?store.delete(id):value===undefined?store.get(id):store.put(value,id);
  tx.oncomplete=()=>ok(op.result);tx.onabort=tx.onerror=()=>no(tx.error)
 })
}
function status(t){statusText=t;const inside=$('syncStatus');if(inside){inside.textContent=t;inside.classList.toggle('warn',!['Saved','Saving'].includes(t))}const el=$('status');if(el){el.title=el.ariaLabel=t+' · Archive settings';el.innerHTML=icon(t==='Saved'?'cloud':t==='Saving'?'clock':'warn')+'<span class="extra">'+esc(t)+'</span>';el.classList.toggle('warn',!['Saved','Saving'].includes(t))}}
function merge3(original,local,remote,path=[],issues=[]){
 if(same(original,remote)||same(local,remote))return local;
 if(same(original,local))return remote;
 if([local,remote].every(x=>x&&typeof x==='object'&&!Array.isArray(x))&&(original==null||typeof original==='object')){
  const out={};for(const k of new Set([...Object.keys(local),...Object.keys(remote)])){
   const v=merge3(original?.[k],local[k],remote[k],[...path,k],issues);if(v!==undefined)out[k]=v
  }return out
 }
 issues.push(path.join(' / '));return local
}
let token=0,chain=Promise.resolve(),queuedOK=true;
function persist(value){
 if(readOnly())return chain;
 chain=chain.catch(()=>{}).then(()=>storage(D.namespace,value)).then(()=>queuedOK=true).catch(()=>{queuedOK=false;if(dirty)status('Keep open')});
 return chain
}
function change(s,why,delay=150){
 if(readOnly())return;
 const limit=D.attachments?8:1;
 if(new Blob([JSON.stringify(s)]).size>limit*1024*1024)throw Error('Personal changes exceed '+limit+' MiB. Reduce the size of text or imported records.');
 apply(s);token++;label=why;dirty=true;status('Saving');persist({rev:revision,data:copy(state),base,label});
 clearTimeout(saveTimer);saveTimer=setTimeout(flush,delay)
}
async function flush(){
 if(readOnly()||!dirty||sending||conflict)return;
 sending=true;const t=token,snapshot=copy(state);
 try{
  await chain;
  const response=await request('/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({rev:revision,data:snapshot,label})});
  revision=response.rev;base=snapshot;
  if(t===token){dirty=false;persist(null);status('Saved')}
  else persist({rev:revision,data:copy(state),base,label});
 }catch(e){
  if(e.status===409){try{await reconcile()}catch{status('Retry save')}}
  else status(!queuedOK?'Keep open':'Retry save');
 }finally{sending=false;if(dirty&&!conflict&&(t!==token||statusText==='Saving')){clearTimeout(saveTimer);saveTimer=setTimeout(flush,300)}}
}
async function reconcile(){
 const remote=await request('/api/state');remote.data={...empty(),...remote.data};compose(remote.data);
 const issues=[],merged=merge3(base,state,remote.data,[],issues);
 try{compose(merged)}catch(e){issues.push(e.message)}
 if(issues.length){conflict={remote,issues,merged};status('Resolve');if(!$('panel').open)openView('resolve');else tell('Version conflict. Open archive settings to resolve.');return}
 revision=remote.rev;base=remote.data;change(merged,'Combined edits');if(!$('panel').open)render(false)
}
async function sync(){
 if(!prepared||sending||conflict||document.hidden)return;
 if(dirty)return flush();
 if($('panel').open||$('viewer').open)return;
 try{const head=await request('/api/state?head=1');if(dirty||sending||conflict)return;if(head.rev>revision){
  const s=await request('/api/state');if(dirty||sending||$('panel').open||s.rev<=revision)return;
  apply({...empty(),...s.data});base=copy(state);revision=s.rev;trace=null;render(false);tell('Updated from your other device.')
 }status('Saved')}catch{if(!dirty)status('Disconnected')}
}
async function start(){
 try{
  D=await request('/api/archive');
  const current=await request('/api/state');
  apply({...empty(),...current.data});base=copy(state);revision=current.rev;
  const pending=readOnly()?null:await storage(D.namespace).catch(()=>null);
  if(pending){
   if(!same(pending.data,state)){apply(pending.data);base=pending.base;revision=pending.rev;dirty=true;label=pending.label}
   else persist(null)
  }
  prepared=true;render();status('Saved');
  if(dirty){status('Saving');await flush()}
  setInterval(sync,30000);window.addEventListener('online',sync);document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();else if(dirty)flush()})
 }catch(e){$('main').innerHTML='<div class="loading"><h2>Archive unavailable</h2><p>'+esc(e.message)+'</p>'+btn('reload','Try again','primary')+'</div>';console.error(e)}
}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}})
