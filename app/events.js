function appearance(){
 const dark=theme==='Dark'||(theme==='Auto'&&matchMedia('(prefers-color-scheme:dark)').matches);
 document.documentElement.dataset.theme=dark?'dark':'light'
}
try{const t=localStorage.getItem('family-archive-appearance');if(['Dark','Light'].includes(t))theme=t}catch{}
try{showLiving=localStorage.getItem('family-archive-living')!=='Off'}catch{}
appearance();matchMedia('(prefers-color-scheme:dark)').addEventListener('change',appearance);
if(siteConfig.sides){side=sideFromUrl(siteConfig,location.search);showSide()}
async function action(key){
 const [a,b,c]=key.split(':');
 if(a==='reload')return location.reload();
 if(!prepared)return;
 if(a==='chart')return chartAction(a,b,c);
 if(a==='side'){setSide(b);chart();return document.querySelector('.sides [aria-pressed="true"]')?.focus({preventScroll:true})}
 if(key==='page:Stories')openStory='';
 if(a==='page'&&(b!=='Research'||siteConfig.features.research))return go(b);
 if(a==='home'){chosen=Object.keys(people)[0]||'';trace=null;mode='tree';return go('Tree')}
 if(a==='story'||a==='sPlace'||a==='sKind'||a==='sClear')return storyAction(a,b);
 if(a==='more')return showMore(b);
 if(a==='pClear')return clearPeople();
 if(a==='back')return back();
 if(a==='close')return dismiss();
 if(['person','search','settings','add','doc','legend','trace','edit','connect','newRecord','history','resolve'].includes(a))return openView(a,b);
 if(a==='theme'){theme=b;appearance();try{localStorage.setItem('family-archive-appearance',b)}catch{}return showPanel()}
 if(a==='living'){showLiving=b!=='Off';try{localStorage.setItem('family-archive-living',b)}catch{}
  // The lists change, so a filter may name a place, branch or type that is no longer offered.
  storyFilter=storyFilters();register=regFilters();peopleFilter=peopleFilters();triageFilter=triageFilters();render(false);return showPanel()}
 if(a==='addPerson')return openView('edit','');
 if(a==='editRecord')return openView('newRecord',b);
 if(a==='linkEdit')return openView('connect',b,c);
 if(a==='unlink')return confirmChange('Hide this relationship in your active tree? The original evidence stays in the archive.','Remove link',()=>removeLink(b));
 if(a==='removePerson'){
  if(D.people[b]||edges.some(e=>e.from===b||e.to===b)||people[b].refs.length)return tell('Remove active links and detach records before removing this addition.');
  return confirmChange('Remove this added person, their notes and attachments?','Remove',()=>{const s=copy(state);delete s.people[b];for(const [k,e] of Object.entries(s.links))if(e.from===b||e.to===b)delete s.links[k];change(s,'Removed personal addition');trace=null;go('Tree')})
 }
 if(a==='tab'){current().tab=b;showPanel();$('panel').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});return}
 if(a==='focus'){reveal([b]);chosen=b;trace=null;return go('Tree')}
 if(a==='showTrace'){reveal(vTrace);trace=vTrace;chosen=trace[0];mode='graph';return go('Tree')}
 if(a==='clearTrace'){trace=null;return chart(false)}
 if(a==='view')return viewRecord(b);
 if(a==='scan'||a==='photo')return viewImages([{url:shown(b)[a],title:people[b].name}]);
 if(a.startsWith('r')&&/^r[A-Z]/.test(a))return recordAction(a,b,c);
 return manageAction(a,b)
}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-act]');if(!el||el.ariaBusy==='true')return;
 el.ariaBusy='true';action(el.dataset.act).catch(err=>tell(err.message)).finally(()=>el.ariaBusy='false')
});
$('panel').addEventListener('input',e=>{try{note(e)}catch(err){tell(err.message)}});
$('panel').addEventListener('click',e=>{if(e.target!==$('panel'))return;const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss()});
$('panel').addEventListener('close',()=>{if(!$('panel').open){stack=[];if(page==='Tree'&&document.activeElement===document.body)document.querySelector('.node.sel')?.focus({preventScroll:true})}});
document.addEventListener('keydown',e=>{
 if(!prepared||$('viewer').open||$('panel').open)return;
 if((e.key==='/'&&!e.target.matches('input,textarea,select'))||((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k')){e.preventDefault();openView('search')}
});
start();
