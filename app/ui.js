const icons={
 tree:'M9 3h6v5H9zM12 8v5M5 16v-3h14v3M2 16h6v5H2zM16 16h6v5h-6z',
 graph:'M9 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0M2 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0M16 18a3 3 0 1 0 6 0 3 3 0 1 0-6 0M7 14l4-6m2 0 5 7M8 17l8 1',
 fan:'M2 19a10 10 0 0 1 20 0H2zm5 0a5 5 0 1 1 10 0M12 9v5M5 12l3.5 3.5M19 12l-3.5 3.5',
 pedigree:'M3 10h4v4H3zM7 12h5m0 0V5h5M12 12v7h5M17 3h4v4h-4zM17 17h4v4h-4z',
 people:'M5 8a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M2 20a6.5 6.5 0 0 1 13 0M16 5q6 3 0 6m1 3q5 1 5 6',
 book:'M12 6Q8 3 2 5v15q5-2 10 1 5-3 10-1V5Q16 3 12 6v15',
 records:'M3 5h7l2 2h9v13H3zM3 10h18',
 research:'M3 6a2 2 0 0 1 2-2h14v16H5a2 2 0 0 1-2-2zM3 17h16M8 8h7m-7 4h4',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
 about:'M4 10q4-5 8-1t8-1M4 17q4-5 8-1t8-1',question:'M8 8.5a4 4 0 1 1 6 3.4q-2 1.1-2 3.1M12 19v.2',file:'M6 3h8l5 5v13H6zM14 3v5h5',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',close:'M5 5l14 14M5 19 19 5',next:'M9 6l6 6-6 6',back:'M15 6l-6 6 6 6',check:'M4 13l5 5L20 6',cloud:'M6 18a5 5 0 1 1 0-10 7 7 0 0 1 13 2 4 4 0 0 1-1 8h-1M8 14l3 3 5-6',
 warn:'M12 3 2 21h20zM12 10v4m0 3v.1',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',zoom:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6M7 10h6m-3-3v6',
 fit:'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5',target:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v5m0 12v5M1 12h5m12 0h5M12 11v2',
 info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M11 11h1v6h1m-1-10v.3',trace:'M8 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0M22 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0M8 5h9a3.5 3.5 0 0 1 0 7H7a3.5 3.5 0 0 0 0 7h9',
 save:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',edit:'M4 16 16 4l4 4L8 20l-5 1zM14 6l4 4',home:'M2 11 12 3l10 8M5 9v12h14V9M10 21v-7h4v7',menu:'M4 6h16M4 12h16M4 18h16'
};
function icon(k){return '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+(icons[k]||icons.info)+'"/></svg>'}
function btn(act,html,cls='',aria=''){return '<button type="button" class="'+esc(cls)+'" data-act="'+esc(act)+'"'+(aria?' aria-label="'+esc(aria)+'" title="'+esc(aria)+'"':'')+'>'+html+'</button>'}
const seg=(items,v,action)=>'<div class="seg">'+items.map(k=>btn(action+':'+k,esc(k)).replace('<button','<button aria-pressed="'+(k===v)+'"')).join('')+'</div>';
function tell(msg){
 if($('panel').open){$('problem').textContent=msg;$('panel').scrollTop=0;return}
 $('toast').textContent=msg;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').textContent='',4200)
}
const ids=()=>Object.keys(people).sort((a,b)=>people[a].name.localeCompare(people[b].name,'en-GB'));
function avatar(p,cls=''){return '<span class="badge '+cls+'">'+(safeMedia(p.photo)?'<img src="'+esc(p.photo)+'" alt="">':esc(initials(p)))+'</span>'}
function personRow(id,sub){
 const p=people[id]&&shown(id);return p?btn('person:'+id,avatar(p)+'<span class="flex">'+esc(p.name)+'<small>'+esc(typeof sub==='string'?sub:[dates(p),p.place||p.location].filter(Boolean).join(' · '))+'</small></span>'+icon('next'),'entry'):''
}
const searchTerms=q=>normal(q).trim().split(/\s+/);
function peopleList(q){
 const words=searchTerms(q);return ids().filter(k=>{
 const p=shown(k),s=normal([p.name,p.place,p.location,recordedDates(p),p.born,p.died,p.grade,p.notes,p.story,...p.refs].join(' '));return words.every(w=>s.includes(w))
 }).sort((a,b)=>Number(normal(people[b].name).includes(normal(q)))-Number(normal(people[a].name).includes(normal(q))))
}
function searchHits(){
 const q=$('query').value.trim(),list=peopleList(q),rs=q?records.filter(r=>searchTerms(q).every(w=>normal([r.id,r.title,r.ref,r.detail,r.source,state.memo[r.id]?.text].join(' ')).includes(w))).sort((a,b)=>Number(normal(b.id)===normal(q))-Number(normal(a.id)===normal(q))):[];
 const out=rs.length?'<h3>Records ('+rs.length+')</h3>'+rs.map(r=>recordRow(r.id)).join(''):'',pp=list.length?'<h3>People ('+list.length+')</h3>'+list.map(k=>personRow(k)).join(''):'';
 $('total').textContent=list.length+' people · '+rs.length+' records';$('hits').innerHTML=(rs[0]&&normal(rs[0].id)===normal(q)?out+pp:pp+out)||'<p>No matching names or records.</p>'
}
function peoplePage(){
 $('main').innerHTML='<div class="wrap"><div class="row spread"><h1>People</h1>'+(readOnly()?'':btn('addPerson',icon('plus')+'Add person','border'))+'</div><input type="search" aria-label="Filter people" id="directory" placeholder="Filter by name, place, year or evidence ID" value="'+esc(qPeople)+'"><div id="list" class="list"></div></div>';
 const show=()=>{const hits=peopleList(qPeople);$('list').innerHTML='<p class="muted" role="status">'+hits.length+' people</p><div class="grid">'+hits.map(k=>personRow(k)).join('')+'</div>'};
 $('directory').oninput=e=>{qPeople=e.target.value;show()};show()
}
function render(reset=true){
 $('demo').hidden=!readOnly();
 $('nav').innerHTML=['Tree','People','Records',...(siteConfig.features.research?['Research']:[])].map(k=>btn('page:'+k,icon(k.toLowerCase())+k).replace('<button','<button '+(page===k?'aria-current="page"':''))).join('');
 $('tools').innerHTML=(readOnly()?'':'<button id="status" data-act="settings"></button>')+btn('search',icon('search'),'icon','Search people and records')+(readOnly()?'':btn('add',icon('plus'),'primary icon','Add to archive'))+btn('settings',icon('menu'),'icon','Archive menu');
 status(statusText);
 if(page!=='Tree')chartStop();
 if(page==='Tree')chart(reset);else if(page==='People')peoplePage();else if(page==='Research')researchPage();else recordsPage();
 if(reset)$('main').scrollTop=0
}
function go(next){dismiss();page=next;render();const target=$('chart')||$('main').querySelector('h1');if(target){if(target.tagName==='H1')target.tabIndex=-1;target.focus({preventScroll:true})}}
const current=()=>stack.at(-1);
function dismiss(){stack=[];$('panel').close()}
const editViews=['add','edit','connect','newRecord','import','history','resolve','confirm'];
function openView(type,id='',tab='Overview',replace=false){
 if(readOnly()&&editViews.includes(type))return;
 if(current()){current().scroll=$('panel').scrollTop;if(current().type==='search')current().query=$('query')?.value;if(replace)stack.pop()}
 stack.push({type,id,tab});showPanel()
}
function back(){stack.pop();if(!stack.length)return dismiss();showPanel(true)}
function panel(title,html,center=false){
 const el=$('panel');el.className=center?'center':'';
 el.innerHTML='<div class="top row nowrap">'+(stack.length>1?btn('back',icon('back'),'icon','Go back'):'')+'<strong id="heading" class="flex">'+esc(title)+'</strong>'+(!readOnly()&&['person','doc'].includes(current()?.type)?'<small role="status" id="syncStatus">'+esc(statusText)+'</small>':'')+btn('close',icon('close'),'icon','Close')+'</div><div class="inside"><div id="problem" role="status"></div>'+html+'</div>';
 if(!el.open)el.showModal();el.scrollTop=0;(el.querySelector('[autofocus]')||el.querySelector('.top button')).focus({preventScroll:true})
}
function showPanel(restore=false){
 const v=current(),{type,id,tab}=v;
 if(type==='person'){
  chosen=id;panel('Profile',profile(id,tab));
  if(page==='Tree'&&$('chart'))chart(false)
 }else if(type==='search'){
  panel('Search the archive','<input type="search" autofocus id="query" aria-label="Search the archive" value="'+esc(v.query||'')+'" placeholder="Name, place, year or reference"><small role="status" id="total"></small><div id="hits" class="list"></div>',true);$('query').oninput=searchHits;searchHits()
 }else if(type==='doc')panel('Record '+id,recordDetail(id));
 else if(type==='add')panel('Add to archive',btn('addPerson',icon('people')+'New person','entry')+(chosen?btn('connect:'+chosen,icon('trace')+'Relationship','entry'):'')+btn('newRecord',icon('records')+'Research record','entry'),true);
 else if(type==='legend')panel('Reading the tree','<h2>'+Object.keys(people).length+' people</h2><p>'+edges.length+' links · '+records.length+' records</p><h3>Certainty</h3><dl class="key"><dt>'+certaintyBadge('Confirmed')+'</dt><dd>A family account or an explicit record. Solid line.</dd><dt>'+certaintyBadge('Probable')+'</dt><dd>Several clues agree. Long dashes.</dd><dt>'+certaintyBadge('Tentative')+'</dt><dd>Possible, or still to be checked. Short dashes.</dd></dl><p>Every parent and sibling link carries one of these. In Graph they shrink to symbols until you zoom in. Open a profile and choose Family for the evidence behind each link.</p><p>Colours group branches. They do not measure certainty. Tree and Graph include everyone'+(side==='both'?'':' on the selected side. The totals above cover the whole archive')+'. Pedigree and Fan follow the selected person’s parents.</p><p>Drag to move. Pinch or scroll to zoom. Use the arrow keys to explore people and Enter to open a profile.</p>'+btn('home',icon('home')+'Return to tree','primary'),true);
 else if(type==='trace')traceForm(id||chosen);
 else if(type==='edit')profileEditor(id);
 else if(type==='connect')linkEditor(id,tab);
 else if(type==='newRecord')recordEditor(id);
 else managePanel(type,id);
 if(restore)$('panel').scrollTop=v.scroll||0
}
const other=(e,k)=>e.from===k?e.to:e.from;
const certaintyIcons={Confirmed:'check',Probable:'about',Tentative:'question'};
const certaintyBadge=level=>'<span class="cert '+level.toLowerCase()+'">'+icon(certaintyIcons[level])+level+'</span>';
const kinHead=(name,level)=>'<div class="row spread kin"><strong>'+esc(name)+'</strong>'+certaintyBadge(level)+'</div>';
function heldNotes(id){
 const notes=(D.heldAssociations||[]).filter(e=>e.from===id||e.to===id)
 return notes.length?'<h3>Reported associations</h3><p class="muted">These notes do not create routes in the tree.</p>'+notes.map(e=>'<div class="block">'+personRow(other(e,id),e.type==='parent'?(e.from===id?'Possible parent':'Possible child'):e.type==='grandson'?(e.from===id?'Recorded grandson':'Recorded grandparent'):e.type==='spouse'?'Reported spouse':'Shared memorial')+'<p>'+esc(e.assessment)+'</p><details><summary>Review sources</summary>'+e.refs.map(recordRow).join('')+'</details></div>').join(''):''
}
// An inferred sibling is only as certain as the weaker of the two links to the shared parent.
function sharedCertainty(a,b){
 const link=(child,parent)=>linkCertainty(edges.find(e=>e.type==='parent'&&e.from===child&&e.to===parent)||{});
 return people[a].parents.filter(v=>v&&people[b].parents.includes(v)).map(v=>weakest(link(a,v),link(b,v))).sort((x,y)=>levels.indexOf(x)-levels.indexOf(y))[0]
}
const profileFields={name:'Name',dates:'Dates',born:'Born',died:'Died',place:'Place',location:'Location',story:'Biography',source:'Source',url:'Source link',notes:'Private notes',photo:'Photograph',scan:'Attached document',parents:'Parents'};
// The saved state holds each edited field and link, so this needs no request. Values stay out: they may belong to a living person.
function profileEdits(id){
 const fields=Object.keys(state.people[id]||{}).map(k=>profileFields[k]),out=[];
 if(fields.length)out.push('<strong>'+(D.people[id]?'Profile edited':'Profile added here')+'</strong><small>'+esc(fields.join(', '))+'</small>');
 for(const e of Object.values(state.links))if([e.from,e.to].includes(id))out.push('<div class="row spread"><strong>'+esc((e.hidden?'Link removed: ':'Link edited: ')+relation(e,id).toLowerCase()+', '+people[other(e,id)].name)+'</strong>'+(e.hidden?'':certaintyBadge(linkCertainty(e)))+'</div><small>'+esc(e.assessment)+'</small>');
 return out
}
function certaintyPanel(id,refs,meaning){
 const edits=profileEdits(id),p=people[id];
 return '<section class="note certainty" aria-label="Certainty"><div class="row spread"><h3>Certainty</h3>'+certaintyBadge(personCertainty(p))+'</div><p><strong>Assessed as: '+esc(p.grade||'Not assessed')+'.</strong> '+esc(meaning)+'</p>'+
  regDetails('Source records ('+refs.length+')',refs.map(r=>recordRow(r.id)).join(''),refs.length<5)+
  regDetails('Edits in this archive ('+edits.length+')',edits.length&&edits.map(html=>'<div class="edit">'+html+'</div>').join('')+(readOnly()?'':btn('history',icon('clock')+'Version history')),edits.length>0&&edits.length<5)+
  (refs.length||edits.length?'':'<p class="muted">No source records or edits are linked to this person yet.</p>')+'</section>'
}
function family(id){
 const ties=edges.filter(e=>[e.from,e.to].includes(id)),p=people[id],direct=ties.map(e=>other(e,id));
 const shared=ids().filter(k=>k!==id&&!direct.includes(k)&&people[k].parents.some(v=>v&&p.parents.includes(v)));
 return (readOnly()?'':btn('connect:'+id,icon('plus')+'Add relationship','border full'))+ties.map(e=>{
  const k=other(e,id);return '<div class="block">'+kinHead(relation(e,id),linkCertainty(e))+personRow(k)+'<p class="muted">'+esc(e.assessment)+'</p>'+(e.refs.length?'<details><summary>References to check</summary><small>These records relate to the two profiles. Some do not address this link directly.</small>'+e.refs.map(recordRow).join('')+'</details>':'')+(readOnly()?'':btn('linkEdit:'+id+':'+edges.indexOf(e),icon('edit')+'Review link','border'))+'</div>'
 }).join('')+(shared.length?'<h3>Shared parent in this tree</h3><p class="muted">Inferred from the links shown above.</p>'+shared.map(k=>'<div class="block">'+kinHead('Sibling',sharedCertainty(id,k))+personRow(k)+'</div>').join(''):'')
}
function profile(id,tab){
 const p=shown(id),ps=D.people[id],hidden=isHidden(id),refs=p.refs.map(k=>records.find(r=>r.id===k)).filter(Boolean);
 const grade={Lead:'A research lead. The proposed identity or connection still needs checking. See Family for reported associations and Evidence for the source limits.',Family:'Based on the family account. Check individual relationships for supporting documents.',Probable:'Several clues agree. A direct link is still missing.',Candidate:'A possible match. The identity remains unconfirmed.',Disputed:'The records conflict. Read the alternatives before relying on this identity.',Personal:'An addition to the archive. Check its source before drawing conclusions.','Parents named':'The entry names parents. Identity across different records still needs checking.'}[p.grade]||'Read the evidence and limits below. This assessment applies to the person, not every relationship.';
 let info='';
 if(tab==='Overview'){
  info='<p class="copy">'+esc(p.story||(hidden?'Living people’s details are hidden. Change this in Archive settings.':'No biography recorded.'))+'</p>'+certaintyPanel(id,refs,grade);
  if(p.born||p.died||p.place)info+=[['Born',p.born],['Died',p.died],['Place',p.place]].filter(x=>x[1]).map(([a,b])=>'<div class="row spread"><strong>'+a+'</strong>'+esc(b)+'</div>').join('');
  if(p.source||urlOK(p.url))info+='<h3>Source note</h3><p class="copy">'+esc(p.source||'')+'</p>'+external(p.url,'Open source');
  if(p.scan)info+=btn('scan:'+id,icon('records')+'Attached document','border full');
  if(ps&&!hidden&&state.people[id]&&Object.keys(state.people[id]).some(k=>k in ps))info+='<details><summary>Original research profile</summary>'+[ps.name,recordedDates(ps),ps.location,ps.story,ps.source].map(x=>'<p>'+esc(x)+'</p>').join('')+'</details>';
  if(!readOnly())info+='<h3>Private notes</h3><textarea id="notes" aria-label="Private notes" placeholder="Add a memory or a question…">'+esc(p.notes)+'</textarea><small id="noteStatus">Changes save automatically.</small>'
 }else if(tab==='Family')info=family(id)+heldNotes(id);
 else if(tab==='Evidence')info=(refs.some(r=>r.expansion)?'<p class="muted">Includes comparisons and background reading. A linked source may concern another person with a similar name.</p>':'')+(readOnly()?'':btn('newRecord:'+id,icon('plus')+'Add record','border full'))+refs.map(r=>recordRow(r.id)).join('');
 else{
  const events=[...refs.filter(r=>r.year).map(r=>[r.year,recordRow(r.id)]),...[['Birth',p.born],['Death',p.died]].filter(x=>x[1]).map(([k,d])=>[+(d.match(/\d{4}/)?.[0]||9999),'<p>'+k+' · '+esc(d)+'</p>'])].sort((a,b)=>a[0]-b[0]);
  info='<p>'+esc(dates(p))+'</p><p class="muted">Dates include linked records and publications. Some are possible matches.</p>'+events.map(x=>x[1]).join('')+refs.filter(r=>!r.year).map(r=>recordRow(r.id)).join('')
 }
 return '<div class="row spread">'+(p.photo?btn('photo:'+id,avatar(p,'big'),'','View photograph'):avatar(p,'big'))+(readOnly()?'':btn('edit:'+id,icon('edit')+'Edit','border'))+'</div><h2>'+esc(p.name)+'</h2><p class="muted">'+esc([dates(p),p.location||p.place].filter(Boolean).join(' · '))+'</p><div class="row overall">'+certaintyBadge(personCertainty(p))+'</div><div class="row">'+btn('focus:'+id,icon('target')+'Focus','primary flex')+btn('trace:'+id,icon('trace')+'Trace','border flex')+'</div>'+seg(['Overview','Family','Timeline','Evidence'],tab,'tab')+info
}
function personOptions(chosen='',omit=''){
 return ids().filter(k=>k!==omit).map(k=>'<option value="'+k+'" '+(chosen===k?'selected':'')+'>'+esc(people[k].name+' · '+dates(shown(k))+' ['+k+']')+'</option>').join('')
}
function traceForm(id){
 panel('Trace a connection','<div class="stack"><label>From<select id="start">'+personOptions(id)+'</select></label><label>To<select id="end">'+personOptions(ids().find(key=>key!==id))+'</select></label><label class="row"><input type="checkbox" id="proposed" checked> Include probable and tentative links</label><div id="steps"></div></div>');
 const draw=()=>{let a=$('start').value,b=$('end').value,t=findPath(a,b,$('proposed').checked);vTrace=t;
 $('steps').innerHTML=t?btn('showTrace',icon('graph')+'Show on graph','primary full')+t.map((k,i)=>{
 let e=i&&edges.find(x=>[x.from,x.to].includes(k)&&other(x,k)===t[i-1]&&($('proposed').checked||linkCertainty(x)==='Confirmed'));
 return (e?''+kinHead(relation(e,t[i-1]),linkCertainty(e))+'<small>'+esc(e.assessment)+'</small>':'')+personRow(k)
 }).join(''):'<p>No connection with these settings.</p>'};
 for(const id of ['start','end','proposed'])$(id).onchange=draw;draw()
}
let vTrace;
