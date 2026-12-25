let importPlan=null;
const mediaFields=s=>[...Object.values(s.people).flatMap(p=>[[p,'photo'],[p,'scan']]),...Object.values(s.records).map(r=>[r,'scan'])].filter(([p,k])=>p[k]);
async function bundled(){
 const s=copy(state),loaded=new Map();
 for(const [p,k] of mediaFields(s)){
  const url=p[k];if(!safeMedia(url))throw Error('Invalid media.');
  if(!url.startsWith('/'))continue;
  if(!loaded.has(url)){
   const r=await fetch(url,{credentials:'same-origin',redirect:'error',cache:'no-store'});
   if(!r.ok)throw Error('Attachment unavailable. Reconnect and try again.');
   const data=await readFile(await r.blob());if(!validMedia(data))throw Error('Attachment unavailable.');
   loaded.set(url,data)
  }
  p[k]=loaded.get(url)
 }
 return s
}
async function restoreFiles(s){
 compose(s);for(const [p,k] of mediaFields(s)){
  if(!p[k].startsWith('data:'))throw Error('This backup is missing attachment bytes.');
  p[k]=await upload(await (await fetch(p[k])).blob(),true)
 }return s
}
async function backup(){
 tell('Preparing your private file…');
 const snapshot=await bundled();
 download('archive-private-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify({format:'family-archive-1',revision,edits:snapshot}),'application/json');
 tell('Backup prepared. Store it securely.')
}
function planImport(plan,title){
 importPlan={...plan,title,rev:revision,stamp:token};
 openView('import')
}
async function readImport(f){
 if(readOnly()||!f)return;if(f.size>180*1024*1024)throw Error('The file exceeds 180 MiB.');
 const t=await f.text();
 if(/\.ged(com)?$/i.test(f.name)){
  const g=readGed(t),s=copy(state);
  Object.assign(s.people,g.people);for(const e of g.links)s.links[linkKey(e)]=e;
  compose(s);return planImport({s,items:Object.values(g.people).map(p=>p.name),conflicts:[],message:'Each individual becomes a separate profile. Names are never merged automatically. Imported links are proposed.'},'Import GEDCOM')
 }
 const data=JSON.parse(t,(k,v)=>{if(['constructor','prototype','__proto__'].includes(k))throw Error('Unsupported key.');return v});
 if(data.format!=='family-archive-1'||!data.edits)throw Error('Choose a Family Archive JSON backup.');
 const s={...empty(),...data.edits};compose(s);
 planImport({s,items:['Profiles with edits · '+Object.keys(s.people).length,'Private records · '+Object.keys(s.records).length,'Record annotations · '+Object.keys(s.memo).length],conflicts:[],message:'This replaces personal edits and attachments. The current research edition stays in place. Save a backup first.'},'Restore backup')
}
const appearanceSettings=()=>'<h3>Appearance</h3>'+seg(['Auto','Light','Dark'],theme,'theme')+'<h3>Show living people’s details</h3>'+seg(['On','Off'],showLiving?'On':'Off','living')+'<p class="muted">Off hides living people’s dates, biographies and life stories. It also hides any record, place, branch, log entry or search result that is linked to them or names them. Their names stay in the tree. Text that is not linked to them and does not give their name cannot be spotted, so check it yourself.</p><p class="muted">This only changes what this browser shows. It is not access control: anyone who can open the archive can turn it back on. Editing forms, backups and GEDCOM exports still include everything.</p>';
function managePanel(type,id){
 if(type==='settings'&&readOnly()){
  panel('Archive settings',appearanceSettings()+'<h3>Archive</h3>'+btn('ged',icon('save')+'Export GEDCOM','entry'))
 }else if(type==='settings'){
  panel('Archive settings','<h2>'+esc(statusText)+'</h2><p class="muted">Revision '+revision+'. Changes sync while connected.</p>'+(conflict?btn('resolve','Resolve conflicting edits','primary full'):btn('retry','Sync now','border full'))+appearanceSettings()+'<h3>Archive</h3>'+btn('backup',icon('save')+'Download private backup','entry')+btn('history',icon('clock')+'Version history','entry')+btn('ged',icon('save')+'Export GEDCOM','entry')+'<h3>Import or restore</h3><label>GEDCOM or Family Archive JSON backup<input id="filein" type="file" accept=".ged,.gedcom,.json"></label><p class="muted">Downloads can include living people and are unencrypted.</p>');
  $('filein').onchange=e=>readImport(e.target.files[0]).catch(err=>tell(err.message))
 }else if(type==='import'){
  const p=importPlan;
  panel(p.title,'<p>'+esc(p.message||'Only changes are imported. Originals stay untouched. Check each field before merging.')+'</p><p>'+p.items.length+' entries</p><details><summary>Review changes</summary>'+p.items.map(v=>'<p>'+esc(v)+'</p>').join('')+'</details>'+(p.conflicts.length?'<div class="note">Already edited here. These will be skipped. Keep the earlier copy for comparison.<p>'+esc(p.conflicts.join(', '))+'</p></div>':'')+(p.items.length?btn('acceptImport','Apply changes','primary full'):'')+btn('skip','Leave unchanged','full'))
 }else if(type==='resolve'){
  panel('Version conflict','<p>Another device edited the same information. Your changes are paused. Download a copy before choosing.</p><div class="note">'+conflict.issues.map(path=>{
    const field=s=>{const v=path.split(' / ').reduce((a,k)=>a?.[k],s);return esc(v==null?'Removed':typeof v==='object'?'Record changed':safeMedia(v)?'Attachment':String(v).slice(0,600))};
    return '<p><strong>'+esc(path)+'</strong><br>This device · '+field(state)+'<br>Saved · '+field(conflict.remote.data)+'</p>'
   }).join('')+'</div>'+btn('backup','Download my pending version','border full')+btn('keep','Keep my conflicting fields and merge others','primary full')+btn('chooseRemote','Use the entire saved version','full'))
 }else if(type==='history'){
  panel('Version history','<div id="versions">Checking saved revisions…</div>');historyRows()
 }else if(type==='confirm'){
  panel('Confirm change','<p>'+esc(confirmation.text)+'</p>'+btn('yes',esc(confirmation.label),'primary full')+btn('back','Cancel','full'),true)
 }
}
let confirmation;
function confirmChange(text,label,fn){if(readOnly())return;confirmation={text,label,fn};openView('confirm')}
async function historyRows(before){
 const el=$('versions');if(!el)return;
 try{
  const {versions}=await request('/api/history'+(before?'?before='+before:''));
  if(!before)el.innerHTML='<p>Restoring creates a new revision. The research edition is unchanged.</p>';
  $('older')?.remove();el.insertAdjacentHTML('beforeend',versions.map(v=>btn('restore:'+v.rev,'<span class="flex">'+v.rev+' · '+esc(v.label)+'<small>'+new Date(v.time).toLocaleString('en-GB')+'</small></span>'+(v.rev===revision?'Current':'Restore'),'entry')).join('')+(versions.length===100?'<div id="older">'+btn('older:'+versions.at(-1).rev,'Older revisions')+'</div>':btn('restore:0','Original research only','entry')))
 }catch(e){el.textContent=e.message}
}
async function manageAction(a,b){
 if(readOnly()&&a!=='ged')return;
 if(a==='retry'){if(dirty)await flush();else{dismiss();await sync()}if($('panel').open)showPanel();else tell(statusText)}
 if(a==='backup')await backup();
 if(a==='ged')download('archive-private.ged',writeGed(people,edges),'text/plain;charset=utf-8');
 if(a==='skip')dismiss();
 if(a==='acceptImport'){
  const plan=importPlan;if(plan.rev!==revision||plan.stamp!==token||conflict)throw Error('The archive changed. Review the file again.');
  const s=copy(plan.s);
  if(plan.title==='Restore backup')await restoreFiles(s);
  if(!current()||current().type!=='import'||plan!==importPlan)return;
  if(plan.rev!==revision||plan.stamp!==token||conflict)throw Error('The archive changed. Review the file again.');
  change(s,plan.title);trace=null;go('Tree');tell('Applied. Check the save status before closing.')
 }
 if(a==='older')await historyRows(b);
 if(a==='restore'&&+b!==revision){
  if(dirty||conflict)throw Error('Finish syncing before restoring.');
  confirmChange('Restore personal changes from revision '+b+' as a new revision?','Restore',async()=>{
   const mark=token,rev=revision,view=current();const s=await request('/api/state?rev='+b);if(current()!==view||token!==mark||revision!==rev||dirty||conflict)return;change({...empty(),...s.data},'Restored revision '+b);trace=null;go('Tree')
  })
 }
 if(a==='yes')await confirmation.fn();
 if(a==='chooseRemote')return confirmChange('Discard all pending edits on this device? Save a backup first if you need them.','Use saved version',()=>manageAction('remote'));
 if(a==='keep'||a==='remote'){
  const {remote}=conflict;
  const issues=[],s=a==='remote'?remote.data:merge3(base,state,remote.data,[],issues);
  compose(s);revision=remote.rev;base=copy(remote.data);conflict=null;
  if(a==='remote'){apply(s);dirty=false;persist(null);status('Saved')}else change(s,'Resolved version conflict');
  trace=null;go('Tree')
 }
}
