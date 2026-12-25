// Stories are built from what the archive already holds: biographies, pictured records, place notes and
// research branches. Nothing is stored for this page, so new research appears here by itself.
const storyKinds={person:['Life story','Life stories'],record:['Photograph','Photographs'],place:['Place','Places'],branch:['Family line','Family lines']}
const storyFilters=()=>({q:'',kind:'',place:'',pics:false})
let storyFilter=storyFilters(), openStory=''
const creditText=r=>[r.credit||r.source,r.licence||r.license||r.rights].filter(v=>typeof v==='string'&&v.trim()).join(', ')
const recordImage=r=>({url:regSource(r),title:r.title,year:r.year,credit:creditText(r),act:'view:'+r.id})
const pictured=r=>regHasImage(r)&&regSource(r)
function buildStories(){
  const names=placeNames().filter(n=>n.length>3).map(n=>[n,normal(n)])
  const named=text=>{const words=normal(text);return names.filter(([,n])=>words.includes(n)).map(([n])=>n)}
  const known=codes=>codes.map(regRecord).filter(Boolean)
  const out=[]
  const open=new Set(placeNames())
  const add=(kind,key,{title,when='',text,who,records,places=[],images=[]})=>out.push({
    id:kind+'-'+encodeURIComponent(key),kind,title,when,text:text.trim(),who:[...new Set(who)],records,
    places:[...new Set([...places.filter(p=>open.has(p)),...named(title+' '+text)])],images:[...images,...records.filter(pictured).map(recordImage)],
  })
  for(const id of Object.keys(people)){
    const p=shown(id)
    if(p.story?.trim())add('person',id,{title:p.name,when:dates(p)==='Dates unknown'?'':dates(p),text:p.story,who:[id],records:known(p.refs),places:locations(p),
      images:safeMedia(p.photo)?[{url:p.photo,title:p.name,credit:'',act:'photo:'+id}]:[]})
  }
  // A picture with a sentence or two behind it is a story. A bare scan stays in Records.
  for(const r of shownRecords())if(pictured(r)&&r.detail?.trim().length>=140)add('record',r.id,{title:r.title,when:String(r.year||''),text:r.detail,who:regPeople(r),records:[r]})
  for(const [name,note] of Object.entries(D.placeNotes||{}))if(open.has(name)&&String(note).trim()){
    const who=Object.keys(people).filter(id=>locations(people[id]).includes(name))
    add('place',name,{title:name,text:String(note),who,records:known(String(Object.hasOwn(D.townRefs||{},name)?D.townRefs[name]:'').split(' ')),places:[name]})
  }
  for(const {i,name,why} of shownBranches())if(why?.trim())add('branch',String(i),{title:name,text:why,who:branchPeople(i),records:known(branchCodes(i))})
  // Pictures lead, then the fuller stories.
  const rank=s=>(s.images.length?1000:0)+Math.min(900,s.text.length)
  return out.sort((a,b)=>rank(b)-rank(a))
}
const stories=()=>derive('stories',buildStories)
const findStory=id=>stories().find(s=>s.id===id)
function filterStories(){
  const {q,kind,place,pics}=storyFilter,terms=normal(q).trim().split(/\s+/)
  return stories().filter(s=>{
    if(kind&&s.kind!==kind||place&&!s.places.includes(place)||pics&&!s.images.length)return false
    const text=normal([s.title,s.when,s.text,...s.places,...s.who.map(id=>people[id].name)].join(' '))
    return terms.every(t=>text.includes(t))
  })
}
const storyPicture=(image,eager)=>'<img '+(eager?'':'loading="lazy" ')+'decoding="async" alt="" src="'+esc(image.url)+'">'
const excerpt=(text,limit)=>{const start=splitText(text,limit)[0];return start.length<text.length&&!/[.!?]$/.test(start.trim())?start.trim()+'…':start}
// Several stories can share a picture, so each card takes one that no earlier card has used.
function storyCards(list,lead){
  const used=new Set()
  return list.map((s,i)=>{
    const image=s.images.find(x=>!used.has(x.url))
    if(image)used.add(image.url)
    return storyCard(s,image,lead&&!i)
  }).join('')
}
function storyCard(s,image,lead){
  const place=s.places[0]!==s.title&&s.places[0]
  return '<li class="'+(lead?'lead ':'')+(image?'print':'page')+'">'+btn('story:'+s.id,(image?storyPicture(image,lead):'')+
    '<span class="tale"><strong>'+esc(s.title)+'</strong><span class="excerpt">'+esc(excerpt(s.text,lead?320:150))+'</span><small>'+[storyKinds[s.kind][0],s.when,place].filter(Boolean).map(v=>'<span>'+esc(v)+'</span>').join('')+'</small></span>')+
    (image?.credit?'<small class="credit">Credit: '+esc(image.credit)+'</small>':'')+'</li>'
}
function storyResults(){
  const all=stories(),list=filterStories(),{q,kind,place,pics}=storyFilter,filtered=q||kind||place||pics
  $('storyList').innerHTML=(filtered?'<div class="results"><small role="status">'+list.length+' of '+all.length+' stories</small>'+btn('sClear','Clear filters')+'</div>':'')+
    (list.length?'<ul id="storyCards" class="storyCards">'+storyCards(list.slice(0,limits.stories),!filtered&&!!list[0].images.length)+'</ul>'+moreButton('stories',list.length):'<p class="empty">No stories match. Try another word or clear the filters.</p>')
}
function storiesPage(){
  const story=openStory&&findStory(openStory)
  if(story)return storyPage(story)
  openStory='';limits.stories=24
  const all=stories(),{q,kind,place,pics}=storyFilter
  if(!all.length){
    $('main').innerHTML='<section class="wrap"><h1>Stories</h1><div class="blank"><h2>'+orHidden('No stories yet')+'</h2><p>A story appears here when someone has a biography, or when a record has a picture and a few sentences about it.</p>'+(readOnly()?btn('page:People','Browse people','border'):btn('newRecord',icon('plus')+'Add a record','primary'))+'</div></section>'
    return
  }
  const kinds=Object.entries(storyKinds).map(([k,[,n]])=>[k,n,all.filter(s=>s.kind===k).length]).filter(k=>k[2])
  const places=[...new Set(all.flatMap(s=>s.places))].sort()
  $('main').innerHTML='<section class="wrap stories"><h1>Stories</h1>'+
    '<div class="collections" role="group" aria-label="Kind of story">'+[['','All',all.length],...kinds].map(([k,n,count])=>'<button type="button" id="storyKind'+k+'" aria-pressed="'+(k===kind)+'" data-act="sKind:'+k+'">'+n+' <span class="count">'+count+'</span></button>').join('')+'</div>'+
    '<div class="filters"><input type="search" autocomplete="off" id="storyQ" aria-label="Search stories" placeholder="Name, place or a remembered detail" value="'+esc(q)+'">'+
    regSelect('storyPlace','Place',[['','Any place'],...places.map(p=>[p,p])],place)+'<label class="toggle"><input type="checkbox" id="storyPics"'+(pics?' checked':'')+'>With photos</label></div><div id="storyList"></div></section>'
  const update=()=>{limits.stories=24;storyResults()}
  $('storyQ').oninput=e=>{storyFilter.q=e.target.value;update()}
  $('storyPlace').onchange=e=>{storyFilter.place=e.target.value;update()}
  $('storyPics').onchange=e=>{storyFilter.pics=e.target.checked;update()}
  storyResults()
}
// Research notes often arrive as one long block, so break it every few sentences.
function paragraphs(text){
  return text.split(/\n+/).filter(p=>p.trim()).flatMap(block=>{
    if(block.length<700)return [block]
    const out=['']
    for(const sentence of block.split(/(?<=[\p{L}\d)]{3}[.!?])\s+(?=\p{Lu})/u)){
      if(out.at(-1).length>380)out.push('')
      out[out.length-1]+=(out.at(-1)?' ':'')+sentence
    }
    return out
  })
}
const figure=(image,cls='')=>'<figure class="'+cls+'">'+btn(image.act,storyPicture(image,cls),'frame','Enlarge image: '+image.title)+
  '<figcaption>'+esc([image.title,image.year].filter(Boolean).join(', '))+'<small>'+(image.credit?'Credit: '+esc(image.credit):'No credit recorded')+'</small></figcaption></figure>'
function storyPage(s){
  const list=filterStories(),at=list.findIndex(x=>x.id===s.id),[first,...rest]=s.images
  const step=(story,label)=>story?btn('story:'+story.id,'<small>'+label+'</small><strong>'+esc(story.title)+'</strong>'):'<span></span>'
  const more=(title,items,open)=>items.length?(open?'<h2>'+title+'</h2>'+items.join(''):regDetails(title+' ('+items.length+')',items.join(''))):''
  $('main').innerHTML='<article class="wrap story">'+btn('page:Stories',icon('back')+'All stories','return')+
    '<div class="heading"><h1>'+esc(s.title)+'</h1><p class="muted">'+[storyKinds[s.kind][0],s.when].filter(Boolean).map(v=>'<span>'+esc(v)+'</span>').join('')+'</p></div>'+
    (first?figure(first,'hero'):'')+'<div class="spread"><div class="prose">'+paragraphs(s.text).map(p=>'<p>'+esc(p)+'</p>').join('')+
    (rest.length?'<div class="prints">'+rest.map(i=>figure(i)).join('')+'</div>':'')+'</div><aside>'+
    more('People',s.who.map(id=>personRow(id)),s.who.length<7)+
    (s.places.length?'<h2>Places</h2><div class="row">'+s.places.map(p=>btn('sPlace:'+encodeURIComponent(p),esc(p),'chip','Stories from '+p)).join('')+'</div>':'')+
    more('Sources',s.records.map(r=>recordRow(r.id)),s.records.length<7)+'</aside></div>'+
    '<nav class="turn" aria-label="More stories">'+step(list[at-1],'Previous story')+step(at<0?null:list[at+1],'Next story')+'</nav></article>'
}
function storyAction(a,b){
  if(a==='story'){dismiss();openStory=b;page='Stories';render();const h=$('main').querySelector('h1');if(h){h.tabIndex=-1;h.focus({preventScroll:true})}return}
  openStory=''
  if(a==='sClear')storyFilter=storyFilters()
  if(a==='sPlace')storyFilter={...storyFilters(),place:decodeURIComponent(b)}
  if(a==='sKind')storyFilter.kind=b
  render()
  $(a==='sKind'?'storyKind'+b:'storyQ')?.focus({preventScroll:true})
}
