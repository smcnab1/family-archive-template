// Shared filters for the browsing pages, and the People page.
const pageSize=60, limits={people:pageSize,records:pageSize,stories:24,triage:40}
const lists={people:()=>peopleResults(),records:()=>regRender(),stories:()=>storyResults(),triage:()=>triageResults()}
const listIds={people:'peopleCards',records:'regMatches',stories:'storyCards',triage:'issueCards'}
const moreButton=(key,total)=>total>limits[key]?'<div class="more">'+btn('more:'+key,'Show more ('+(total-limits[key])+' left)','border')+'</div>':''
function showMore(key){
  if(!Object.hasOwn(limits,key))return
  const from=limits[key]
  limits[key]+=pageSize
  lists[key]()
  $(listIds[key])?.children?.[from]?.querySelector('button,summary')?.focus()
}
// Text up to the limit stays open. The rest folds away at the end of a sentence.
function splitText(text,limit=420){
  text=String(text||'').trim()
  if(text.length<=limit*1.3)return [text,'']
  const head=text.slice(0,limit)
  const sentence=Math.max(0,...[...head.matchAll(/[\p{L}\d)]{3}[.!?](?=\s)|\n/gu)].map(m=>m.index+m[0].length))
  const end=sentence>limit*.4?sentence:head.lastIndexOf(' ')>0?head.lastIndexOf(' '):limit
  return [text.slice(0,end),text.slice(end)]
}
function foldText(text){
  const [start,rest]=splitText(text)
  return '<p class="copy lead">'+esc(start)+'</p>'+(rest?regDetails('Read the rest','<p class="copy">'+esc(rest.trim())+'</p>'):'')
}
// People linked to any record a research branch lists.
const branchCodes=i=>(D.branches?.[i]?.[2]||'').split(' ').filter(Boolean)
const branchPeople=i=>derive('branch'+i,()=>[...new Set(branchCodes(i).map(regRecord).filter(Boolean).flatMap(regPeople))])
// One menu covers both sides and branches. Its value is "side:x" or "branch:n".
function scopeSelect(id,value){
  const option=(v,name)=>'<option value="'+esc(v)+'"'+(v===value?' selected':'')+'>'+esc(name)+'</option>'
  const group=(name,options)=>options.length?'<optgroup label="'+name+'">'+options.join('')+'</optgroup>':''
  const sides=Object.entries(siteConfig.sides||{}).map(([k,s])=>option('side:'+k,s.label))
  const branches=shownBranches().map(({i,name})=>option('branch:'+i,name))
  return sides.length+branches.length?'<select id="'+id+'" aria-label="Side or branch">'+option('','Whole family')+group('Sides',sides)+group('Branches',branches)+'</select>':''
}
function scopePeople(value){
  const [type,key]=value.split(':')
  if(!key)return null
  return derive('scope'+value,()=>new Set(type==='side'?Object.keys(sidePeople(people,key,edges)):branchPeople(Number(key))))
}
const detailNames={dates:'dates',place:'place',story:'biography',refs:'sources',parents:'parents'}
// A living person's dates count as recorded, unless living people's details are hidden.
const missingDetails=(id,p=shown(id))=>{
  const has={dates:isLiving(id)&&!isHidden(id)||dates(p)!=='Dates unknown',place:p.place||p.location,story:p.story,refs:p.refs.length,parents:p.parents.some(Boolean)}
  return Object.keys(detailNames).filter(k=>!has[k])
}
const firstYear=p=>Number(String(p.born||recordedDates(p)||p.died||'').match(/\d{4}/)?.[0]||9999)

const peopleFilters=()=>({scope:'',certainty:'',detail:'',order:'name'})
let peopleFilter=peopleFilters()
function filterPeople(){
  const {scope,certainty,detail,order}=peopleFilter,within=scopePeople(scope)
  const list=peopleList(qPeople).filter(id=>{
    if(within&&!within.has(id)||certainty&&personCertainty(people[id])!==certainty)return false
    if(!detail)return true
    const gaps=missingDetails(id)
    return detail==='complete'?!gaps.length:gaps.includes(detail)
  })
  if(order==='name')return list
  return list.sort((a,b)=>(order==='oldest'?1:-1)*(firstYear(shown(a))-firstYear(shown(b))))
}
function personCard(id){
  const p=shown(id),gaps=missingDetails(id),names=Object.keys(detailNames),kept=names.length-gaps.length
  const note=kept+' of '+names.length+' details recorded'+(gaps.length?'. Missing '+gaps.map(k=>detailNames[k]).join(', '):'')
  return '<li>'+btn('person:'+id,avatar(p)+'<span class="who"><strong>'+esc(p.name)+'</strong><span>'+esc(dates(p))+'</span><span>'+esc(p.place||p.location||'Place unknown')+'</span></span>'+
    '<span class="state">'+certaintyBadge(personCertainty(p))+'<span class="meter" role="img" aria-label="'+esc(note)+'" title="'+esc(note)+'">'+names.map(k=>'<i'+(gaps.includes(k)?'':' class="on"')+'></i>').join('')+'</span></span>','person')+'</li>'
}
function peopleResults(){
  const list=filterPeople(),filtered=qPeople||Object.values(peopleFilter).join()!==Object.values(peopleFilters()).join()
  $('list').innerHTML='<div class="results"><small role="status">'+(filtered?list.length+' of ':'')+Object.keys(people).length+' people</small>'+(filtered?btn('pClear','Clear filters'):'')+'</div>'+
    (list.length?'<ul id="peopleCards" class="peopleCards">'+list.slice(0,limits.people).map(personCard).join('')+'</ul>'+moreButton('people',list.length):'<p class="empty">No one matches. Try another name or clear the filters.</p>')
}
function peoplePage(){
  limits.people=pageSize
  const {scope,certainty,detail,order}=peopleFilter
  $('main').innerHTML='<section class="wrap"><div class="actions"><h1>People</h1>'+(readOnly()?'':btn('addPerson',icon('plus')+'Add person','primary'))+'</div>'+
    '<div class="filters"><input type="search" autocomplete="off" aria-label="Search people" id="directory" placeholder="Name, place, year or record ID" value="'+esc(qPeople)+'">'+scopeSelect('pScope',scope)+
    regSelect('pCertainty','Certainty',[['','Any certainty'],...levels.map(l=>[l,l])],certainty)+
    regSelect('pDetail','Completeness',[['','All profiles'],['complete','Complete'],...Object.entries(detailNames).map(([k,n])=>[k,'Missing '+n])],detail)+
    regSelect('pOrder','Order',[['name','Name A to Z'],['oldest','Earliest born'],['newest','Latest born']],order)+'</div><div id="list"></div></section>'
  const update=()=>{limits.people=pageSize;peopleResults()}
  $('directory').oninput=e=>{qPeople=e.target.value;update()}
  for(const key of ['Scope','Certainty','Detail','Order'])if($('p'+key))$('p'+key).onchange=e=>{peopleFilter[key.toLowerCase()]=e.target.value;update()}
  peopleResults()
}
function clearPeople(){
  qPeople='';peopleFilter=peopleFilters()
  peoplePage()
  $('directory').focus({preventScroll:true})
}
