const inputField=(k,title,v='',kind='text',more='')=>'<label>'+esc(title)+(kind==='area'?'<textarea name="'+k+'" '+more+'>'+esc(v)+'</textarea>':'<input type="'+kind+'" name="'+k+'" value="'+esc(v)+'" '+more+'>')+'</label>';
const uploadField=(k,title,value,pdf=false)=>(D.attachments?inputField(k,title,'','file','accept="image/jpeg,image/png,image/webp'+(pdf?',application/pdf':'')+'"'):'')+(value?'<label class="row"><input name="remove'+k+'" type="checkbox"> Remove existing attachment</label>':'');
const form=(html,save)=>'<form id="editor" class="stack">'+html+'<button class="primary">'+esc(save)+'</button></form>';
const uid=prefix=>prefix+crypto.randomUUID().replaceAll('-','').slice(0,12);
function submit(fn){
 const f=$('editor');f.onsubmit=async e=>{
  e.preventDefault();if(f.ariaBusy==='true')return;
  const fd=new FormData(f);f.ariaBusy='true';f.classList.add('modalBusy');
  try{await fn(fd,f)}catch(error){tell(error.message)}finally{f.ariaBusy='false';f.classList.remove('modalBusy')}
 }
}
function profileEditor(k){
 if(readOnly())return;
 const p=people[k]||{},fields=[['name','Full name'],['dates','Dates as recorded'],['born','Born'],['died','Died'],['place','Place'],['story','Biography','area'],['source','Source or reference','area'],['url','Source link','url']];
 panel(k?'Edit profile':'Add person',form(fields.map(([f,title,t])=>inputField(f,title,p[f],t,f==='name'?'required autofocus maxlength="180"':'')).join('')+uploadField('photo','Profile photograph',p.photo)+uploadField('scan','Document image',p.scan),k?'Save profile':'Create profile')+(!D.people[k]&&k?btn('removePerson:'+k,'Remove added person','danger full'):''));
 submit(async(fd,f)=>{
  const id=k||uid('p'),next=copy(state),patch=next.people[id]||={};
  for(const [field] of fields){
   const v=fd.get(field).trim();if(field==='name'&&!v)throw Error('Enter a name.');
   if(field==='url'&&v&&!urlOK(v))throw Error('Use an http or https link.');
   if(v!==(p[field]||''))patch[field]=v
  }
  for(const field of ['photo','scan']){
   if(fd.has('remove'+field))patch[field]='';
   if(fd.get(field)?.size)patch[field]=await upload(fd.get(field))
  }
  if(!f.isConnected)return;
  change(next,k?'Edited profile':'Added person');chosen=id;trace=null;dismiss();render(false);openView('person',id)
 })
}
const confidence={maybe:'Tentative',probable:'Probable',direct:'Confirmed'};
function linkEditor(id,idx){
 if(readOnly())return;
 const e=idx==='Overview'?null:edges[+idx],p=people[id];
 panel(e?'Review relationship':'Link a relative',form('<p>Relationship to <strong>'+esc(p.name)+'</strong></p>'+(e?personRow(other(e,id),relation(e,id)):'<label>Relative<select name="relative">'+personOptions('',id)+'</select></label><label>Relationship<select name="type"><option value="parent">Parent</option><option value="child">Child</option><option value="sibling">Sibling</option><option value="partner">Partner</option></select></label>')+'<label>Certainty<select name="confidence">'+Object.entries(confidence).map(([k,level])=>'<option value="'+k+'"'+(e&&linkCertainty(e)===level?' selected':'')+'>'+level+(k==='direct'?' or family account':'')+'</option>').join('')+'</select></label>'+inputField('assessment','Why is this link supported?',e?.assessment||'','area','required')+inputField('refs','References to check, separated by spaces',e?.refs.join(' ')||''),'Save relationship')+(e?btn('unlink:'+idx,'Remove link from active tree','danger full'):btn('addPerson','Add a new person first','full')));
 submit(fd=>{
  const s=copy(state),target=fd.get('relative'),type=fd.get('type');
  if(!e&&edges.some(x=>[x.from,x.to].includes(id)&&other(x,id)===target))throw Error('These people already have a direct link. Review it in Family.');
  const l=e?{...e}:type==='child'?{type:'parent',from:target,to:id}:{type,from:id,to:target};
  l.assessment=fd.get('assessment').trim();if(!l.assessment)throw Error('Add an explanation.');
  l.certainty=confidence[fd.get('confidence')];l.tentative=l.certainty!=='Confirmed';l.refs=fd.get('refs').trim().split(/\s+/).filter(Boolean);
  if(l.refs.some(k=>!records.some(r=>r.id===k)))throw Error('Use existing record IDs.');
  if(!e&&l.type==='parent'){
   const [father,mother]=people[l.from].parents;if(father&&mother)throw Error('Two parents are already linked. Review those links first.');
   (s.people[l.from]||={}).parents=father?[father,l.to]:[l.to,mother||null]
  }
  s.links[linkKey(l)]=l;change(s,'Reviewed family relationship');trace=null;dismiss();render(false);openView('person',id,'Family')
 })
}
function recordEditor(key){
 if(readOnly())return;
 const r=state.records[key]||{},id=r.id||uid('R').slice(0,9);
 panel(r.id?'Edit record':'Add research record',form('<small>Reference '+esc(id)+'</small>'+inputField('title','Title',r.title,'text','required maxlength="240"')+inputField('year','Year',r.year??'','number','min="1" max="9999"')+inputField('ref','Reference or page',r.ref)+inputField('source','Repository or source',r.source)+inputField('url','Source link',r.url,'url')+inputField('detail','Evidence and limits',r.detail,'area')+inputField('grade','Assessment',r.grade||'Personal')+'<details><summary>Link to people</summary>'+ids().map(k=>'<label class="row nowrap"><input type="checkbox" name="persons" value="'+k+'" '+(r.persons?.includes(k)||key===k?'checked':'')+'><span class="flex">'+esc(people[k].name)+'<small>'+esc(dates(shown(k)))+'</small></span></label>').join('')+'</details>'+uploadField('scan','Photograph or PDF',r.scan,true),'Save record'));
 submit(async(fd,f)=>{
  const next=copy(state);let m={id,personal:true,persons:fd.getAll('persons'),year:Number(fd.get('year'))||null,review:new Date().toISOString().slice(0,10),scan:r.scan||'',pdf:r.pdf||false};
  for(const k of ['title','ref','source','url','detail','grade'])m[k]=fd.get(k).trim();
  if(m.url&&!urlOK(m.url))throw Error('Use an http or https link.');
  if(fd.has('removescan')){m.scan='';m.pdf=false}
  if(fd.get('scan')?.size){m.scan=await upload(fd.get('scan'),true);m.pdf=fd.get('scan').type==='application/pdf'}
  if(!f.isConnected)return;
  next.records[id]=m;change(next,'Saved research record');dismiss();render(false);openView('doc',id)
 })
}
function note(e){
 if(readOnly())return;
 const id=e.target.id,k=current()?.id;
 if(!k||!['notes','memo','flag'].includes(id))return;
 const next=copy(state);
 if(id==='notes'){(next.people[k]||={}).notes=$('notes').value}
 else next.memo[k]={text:$('memo').value,flag:$('flag').checked};
 change(next,id==='notes'?'Profile note':'Record annotation',650);
 if(id==='flag'&&$('regMatches'))regRender()
}
function removeLink(i){
 if(readOnly())return;
 const e=edges[+i],s=copy(state);
 if(e.type==='parent')(s.people[e.from]||={}).parents=people[e.from].parents.map(p=>p===e.to?null:p);
 s.links[linkKey(e)]={...e,hidden:true};change(s,'Removed active link');trace=null;dismiss();render(false)
}
