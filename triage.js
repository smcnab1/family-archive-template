// The Research page's open questions: conflicts, unproven links, searches and missing details.
// All of it is read from the archive. A record can set its own status or priority.
const issueKinds={conflict:['Conflict','Conflicts'],link:['Unproven link','Unproven links'],search:['Search','Searches'],detail:['Missing details','Missing details']}
const priorities=['High','Medium','Low']
const triageFilters=()=>({q:'',kind:'',status:'',priority:'',scope:'',certainty:''})
let triageFilter=triageFilters()
const issueGrade=grade=>/^(conflict|disputed)/i.test(grade||'')?'conflict':['Access limit','Search log','Unlinked'].includes(grade)?'search':''
function buildIssues(){
  const root=Object.keys(people)[0],line=root?reach([root],id=>people[id].parents.filter(Boolean)):new Set(),out=[]
  const add=({kind,who,own={},...rest})=>{
    // Conflicts come first. Anything on the direct line moves up one level.
    const level=Math.max(0,{conflict:0,link:1,search:1,detail:2}[kind]-(who.some(id=>line.has(id))?1:0))
    const set=priorities.findIndex(p=>normal(p)===normal(own.priority))
    out.push({kind,who,status:'Open',records:[],next:'',...rest,priority:priorities[set<0?level:set]})
  }
  for(const r of shownRecords()){
    const kind=issueGrade(r.grade)||(r.next?'search':'')
    if(!kind)continue
    const status=typeof r.status==='string'&&r.status.trim()||(regMemo(r.id).flag?'In review':r.grade==='Access limit'?'Blocked':r.next?'Next step ready':'Open')
    add({kind,own:r,status,title:r.title,text:r.check||r.detail||'',next:r.next||'',who:regPeople(r),records:[r.id,...String(D.related?.[r.id]||'').split(' ').filter(regRecord)],certainty:levels.includes(r.confidence)?r.confidence:'Tentative'})
  }
  edges.forEach((e,i)=>{
    const certainty=linkCertainty(e)
    if(certainty!=='Confirmed')add({kind:'link',title:people[e.to].name+' as '+relation(e,e.from).toLowerCase()+' of '+people[e.from].name,text:assessment(e)||'',who:[e.from,e.to],records:(e.refs||[]).filter(openRecord),certainty,edit:'linkEdit:'+e.from+':'+i})
  })
  for(const e of D.heldAssociations||[])if(people[e.from]&&people[e.to])add({kind:'link',status:'Not in tree',title:people[e.from].name+' and '+people[e.to].name,text:assessment(e)||'',who:[e.from,e.to],records:(e.refs||[]).filter(openRecord),certainty:'Tentative'})
  for(const id of Object.keys(people)){
    // Hidden is not missing, so hidden details are never listed as gaps.
    const certainty=personCertainty(people[id]),gaps=missingDetails(id,people[id]).filter(k=>!isHidden(id)||!['dates','story','refs'].includes(k))
    if(issueGrade(people[id].grade)==='conflict')add({kind:'conflict',title:'Identity of '+people[id].name,text:shown(id).story||'The records conflict.',who:[id],records:shown(id).refs,certainty})
    if(gaps.length)add({kind:'detail',title:people[id].name,text:'Missing '+gaps.map(k=>detailNames[k]).join(', ')+'.',who:[id],certainty})
  }
  return out.sort((a,b)=>priorities.indexOf(a.priority)-priorities.indexOf(b.priority))
}
const issues=()=>derive('issues',buildIssues)
function filterIssues(skipKind){
  const {q,kind,status,priority,scope,certainty}=triageFilter,within=scopePeople(scope),terms=normal(q).trim().split(/\s+/)
  return issues().filter(i=>{
    if(!skipKind&&kind&&i.kind!==kind||status&&i.status!==status||priority&&i.priority!==priority||certainty&&i.certainty!==certainty)return false
    if(within&&!i.who.some(id=>within.has(id)))return false
    const text=normal([i.title,i.text,i.next,...i.records,...i.who.map(id=>people[id].name)].join(' '))
    return terms.every(t=>text.includes(t))
  })
}
function issueCard(i){
  return '<li><details class="issue '+i.priority.toLowerCase()+'"><summary><span class="flex"><strong>'+esc(i.title)+'</strong><small><span class="priority">'+i.priority+' priority</span><span>'+issueKinds[i.kind][0]+'</span><span>'+esc(i.status)+'</span>'+(i.kind==='detail'?'<span>'+esc(i.text)+'</span>':'')+'</small></span>'+certaintyBadge(i.certainty)+'</summary>'+
    (i.kind==='detail'?'':foldText(i.text||'No notes yet.'))+(i.next?'<p class="note"><strong>Next step</strong><br>'+esc(i.next)+'</p>':'')+
    i.who.slice(0,6).map(id=>personRow(id)).join('')+(i.who.length>6?'<p class="muted">And '+(i.who.length-6)+' more people.</p>':'')+i.records.map(recordRow).join('')+
    (i.edit&&!readOnly()?btn(i.edit,icon('edit')+'Review link','border'):'')+'</details></li>'
}
function triageResults(){
  const list=filterIssues(),counts=filterIssues(true),{kind}=triageFilter
  $('triageCounts').innerHTML=Object.entries(issueKinds).map(([k,[,n]])=>'<button type="button" id="issue'+k+'" class="'+k+'" aria-pressed="'+(kind===k)+'" data-act="rIssue:'+k+'"><strong>'+counts.filter(i=>i.kind===k).length+'</strong>'+n+'</button>').join('')
  $('triageList').innerHTML='<div class="results"><small role="status">'+list.length+' of '+issues().length+' open questions</small>'+(Object.values(triageFilter).some(Boolean)?btn('rAllIssues','Clear filters'):'')+'</div>'+
    (list.length?'<ul id="issueCards" class="issues">'+list.slice(0,limits.triage).map(issueCard).join('')+'</ul>'+moreButton('triage',list.length):'<p class="empty">'+(issues().length?'Nothing matches these filters.':'No open questions. Every link is confirmed and every profile is complete.')+'</p>')
}
function triageBody(){
  limits.triage=40
  const {q,status,priority,scope,certainty}=triageFilter,choices=(label,values)=>[['',label],...values.map(v=>[v,v])]
  $('regBody').innerHTML='<div id="triageCounts" class="counts" role="group" aria-label="Kind of question"></div><div class="filters"><input type="search" autocomplete="off" id="tQ" aria-label="Search open questions" placeholder="Name, place or record ID" value="'+esc(q)+'">'+
    scopeSelect('tScope',scope)+regSelect('tStatus','Status',choices('Any status',[...new Set(issues().map(i=>i.status))].sort()),status)+regSelect('tPriority','Priority',choices('Any priority',priorities),priority)+regSelect('tCertainty','Certainty',choices('Any certainty',levels),certainty)+'</div><div id="triageList"></div>'+
    '<p class="muted">Conflicts come first. Questions about direct ancestors move up one level.</p>'
  const update=()=>{limits.triage=40;triageResults()}
  $('tQ').oninput=e=>{triageFilter.q=e.target.value;update()}
  for(const key of ['Scope','Status','Priority','Certainty'])if($('t'+key))$('t'+key).onchange=e=>{triageFilter[key.toLowerCase()]=e.target.value;update()}
  triageResults()
}
