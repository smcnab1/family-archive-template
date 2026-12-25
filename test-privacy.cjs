// Hiding living people's details must hide them on every page. All names and markers here are invented.
const fs=require('node:fs'),assert=require('node:assert/strict'),{test}=require('node:test');
const source=fs.readFileSync('app/model.js','utf8').split('async function start(')[0]+'\n'+
 ['app/ui','app/manage','ged','layouts','sides','chart','records','browse','stories','triage'].map(f=>fs.readFileSync(f+'.js','utf8')).join('\n;\n');
const siteConfig=JSON.parse(fs.readFileSync('family.config.json','utf8'));

function fixture(){
 const d=JSON.parse(fs.readFileSync('sample-data/archive.json','utf8')),record=id=>d.library.find(r=>r.id===id);
 for(const id of ['s','a','co'])d.people[id].dates='Private';
 d.people.co.name='Danor "Skipper" Sample';
 d.people.s.story+=' TAVISECRET born 2002.';
 Object.assign(d.people.s,{notes:'SELFNOTESECRET',source:'SOURCESECRET'});
 // Linked to a living person.
 record('SAMPLE3').detail+=' RECORDSECRET Tavi Example, born 2002, lives at 14 Kite Lane.';
 record('SAMPLE5').detail+=' NOTESECRET Oriel Example born 1974.';
 d.placeNotes.Lanternfen+=' PLACESECRET Tavi Example (born 2002).';
 d.branches[0][1]+=' BRANCHSECRET Oriel Example, born 1974.';
 // Only named in the text.
 const loose=(id,title,detail,more={})=>d.library.push({id,year:1990,title,grade:'Conflict',source:'Invented',ref:'',detail,persons:['g'],...more});
 const long=' An invented sentence that is only here to make this entry long enough to become a story of its own on the Stories page of the archive.';
 loose('LOOSE1','Loose letter','LOOSESECRET EXAMPLE, Tavi moved house in 2002.'+long,{scan:record('SAMPLE3').scan,next:'NEXTSECRET ask again'});
 loose('LOOSE2','Loose postcard','NICKSECRET Skipper won the race.');
 loose('LOOSE3','Loose table','Nothing here.');d.transcriptions.LOOSE3=[['Name','Born'],['Oriel Jun Example','CELLSECRET']];
 loose('SAFE1','Open letter','SAFERECORD Mera Example kept bees.'+long,{scan:record('SAMPLE3').scan});
 d.related.SAFE1='SAFE2 LOOSE1';loose('SAFE2','Second open letter','Taviana Examples is somebody else.');
 d.placeNotes.Farhollow='FARSECRET Oriel Example ran the shop here.';d.placeNotes.Mossgate='SAFEPLACE A quiet invented village.';
 d.branches.push(['Loose line','LINESECRET Danor Sample joined later.','SAFE1'],['Open line','SAFEBRANCH They kept bees.','SAFE1 SAFE2']);
 d.logbook.push(['Visit','LOGSECRET Spoke to Tavi Example, born 2002.'],['Library','SAFELOG Read the invented index.']);
 d.people.g.story+=' BIOSECRET Grandchild Tavi Example was born in 2002.';
 d.people.reed.story+=' SAFEBIO';
 d.relationships[0].assessment='Probable. EDGESECRET born 2002.';delete d.relationships[0].certainty;d.relationships[0].tentative=true;
 d.heldAssociations=[{type:'spouse',from:'g',to:'reed',assessment:'HELDSECRET Oriel Example said so.',refs:['LOOSE1']}];
 return d;
}
const secret=/\w*SECRET|2002|1974|14 Kite Lane/g;
const suite=()=>{
 personRow=(id,sub)=>people[id]?btn('person:'+id,esc(people[id].name)+(typeof sub==='string'?esc(sub):esc(dates(shown(id))))):'';
 archiveCamera=()=>({stop(){},frame:()=>({x:0,y:0,z:1})});
 let csv='';download=(name,text)=>csv=text;
 const text=()=>['main','storyList','storyCards','regCount','regMatches','regBody','triageCounts','triageList','list','hits','total','panel'].map(id=>$(id).innerHTML+' '+$(id).textContent).join('\n');
 const clear=()=>{for(const id in nodes)nodes[id].innerHTML=nodes[id].textContent=''};
 // Everything a reader can open, by route.
 function walk(storyIds,recordIds){
  const out={},see=(name,draw)=>{clear();const html=draw();out[name]=(out[name]||'')+text()+(typeof html==='string'?html:'')};
  storyFilter=storyFilters();register=regFilters();triageFilter=triageFilters();peopleFilter=peopleFilters();qPeople='';stack=[];
  page='Stories';openStory='';see('stories',storiesPage);
  for(const id of storyIds){openStory=id;see('story',storiesPage)}
  openStory='';page='Records';
  see('records',recordsPage);see('gallery',()=>{register.group='images';recordsPage()});register=regFilters();
  for(const id of recordIds){see('record',()=>recordDetail(id));see('view',()=>recordRow(id))}
  see('csv',()=>{regCSV();return csv});
  page='Research';
  for(researchSection of ['Questions','Branches','Timeline','Log'])see(researchSection,researchPage);
  researchSection='Places';
  for(researchPlace of Object.keys(D.placeNotes))see('Places',researchPage);
  page='People';see('people',peoplePage);
  for(const id in people)for(const tab of ['Overview','Family','Timeline','Evidence'])see('profile',()=>profile(id,tab));
  page='Tree';for(mode of ['tree','graph','pedigree','fan']){chosen='s';see('chart',()=>chart(true))}
  see('trace',()=>{traceForm('s');$('start').value='s';$('end').value='g';$('proposed').checked=true;$('start').onchange();return $('steps').innerHTML});
  return out;
 }
 const search=q=>{clear();$('query').value=q;searchHits();return $('hits').innerHTML+$('total').textContent};
 const found=html=>[...new Set(html.match(secret)||[])];
 D=fixture();
 return {walk,search,found,
  living(on){showLiving=on;apply(empty())},
  ids:()=>({stories:stories().map(s=>s.id),records:records.map(r=>r.id)}),
  storySearch(q){storyFilter={...storyFilters(),q};return filterStories().map(s=>s.id)},
  recordSearch(q){register={...regFilters(),q};return regResults().map(r=>r.id)},
  issueSearch(q){triageFilter={...triageFilters(),q};return filterIssues().map(i=>i.title)},
  peopleSearch:q=>peopleList(q),
  missing:id=>missingDetails(id),
  withDates(){peopleFilter={...peopleFilters(),detail:'dates'};qPeople='';return filterPeople().sort()},
  issues:()=>issues(),
  hits:()=>({records:shownRecords().length,all:records.length}),
  mentions:text=>mentionsHidden(text),
  rename(id,name){D.people[id].name=name;apply(empty())},
 };
};
function start(){
 const nodes={},el=()=>({innerHTML:'',textContent:'',value:'',style:{},classList:{toggle(){}},focus(){},showModal(){},setAttribute(){},addEventListener(){},querySelector:()=>el(),querySelectorAll:()=>Array.from({length:40},el),getContext:()=>({measureText:s=>({width:s.length*8})})});
 const document={getElementById:id=>nodes[id]??=el(),createElement:el,querySelector:el};
 return new Function('document','nodes','siteConfig','fixture','secret','window',source+'\n;return ('+suite+')()')(document,nodes,siteConfig,fixture,secret,{addEventListener(){}});
}
const markers=['TAVISECRET','RECORDSECRET','NOTESECRET','PLACESECRET','BRANCHSECRET','LOOSESECRET','NICKSECRET','CELLSECRET','FARSECRET','LINESECRET','LOGSECRET','BIOSECRET','EDGESECRET','HELDSECRET','NEXTSECRET','SOURCESECRET','SELFNOTESECRET'];

test('With living people shown, every page still shows everything',()=>{
 const app=start();app.living(true);const {stories,records}=app.ids(),pages=app.walk(stories,records);
 const all=Object.values(pages).join('\n');
 for(const m of markers)assert.ok(all.includes(m),m);
 for(const [page,marks] of Object.entries({story:['TAVISECRET','RECORDSECRET','PLACESECRET','BRANCHSECRET','LOOSESECRET'],record:['RECORDSECRET','NOTESECRET','CELLSECRET'],csv:['RECORDSECRET'],Branches:['BRANCHSECRET','LINESECRET'],Places:['PLACESECRET','FARSECRET'],Log:['LOGSECRET'],Questions:['EDGESECRET','HELDSECRET','NEXTSECRET']}))
  for(const m of marks)assert.ok(pages[page].includes(m),page+' '+m);
 assert.match(app.search('RECORDSECRET'),/SAMPLE3/);assert.match(app.search('1974'),/SAMPLE5/);
 assert.deepEqual(app.storySearch('RECORDSECRET'),['record-SAMPLE3']);assert.deepEqual(app.recordSearch('NOTESECRET'),['SAMPLE5']);
 assert.deepEqual(app.peopleSearch('TAVISECRET'),['s']);assert.ok(!app.missing('s').includes('dates'));assert.deepEqual(app.withDates(),[]);
});
test('With living people hidden, no page, story, record or export leaks them',()=>{
 const app=start();app.living(true);const {stories,records}=app.ids();
 app.living(false);
 // Old story and record addresses are opened too, not only the listed ones.
 for(const [page,html] of Object.entries(app.walk(stories,records)))assert.deepEqual(app.found(html),[],page);
});
test('With living people hidden, no search finds them',()=>{
 const app=start();app.living(false);
 for(const q of [...markers,'2002','1974','Kite Lane','LOOSE1','SAMPLE3']){
  assert.match(app.search(q),/^<p>No matching names or records\.<\/p>0 people · 0 records$/,q);
  assert.deepEqual([app.storySearch(q),app.recordSearch(q),app.issueSearch(q),app.peopleSearch(q)],[[],[],[],[]],q);
 }
});
test('Items that neither link to nor name a living person stay visible, and counts match',()=>{
 const app=start();app.living(false);const {stories,records}=app.ids(),pages=app.walk(stories,records);
 assert.ok(pages.story.includes('SAFERECORD')&&pages.story.includes('SAFEBIO')&&pages.story.includes('SAFEPLACE')&&pages.story.includes('SAFEBRANCH'));
 assert.ok(pages.record.includes('SAFERECORD')&&pages.Branches.includes('SAFEBRANCH')&&pages.Places.includes('SAFEPLACE')&&pages.Log.includes('SAFELOG'));
 assert.ok(pages.csv.includes('SAFE2')&&!pages.csv.includes('LOOSE1'));
 const {records:left,all}=app.hits();assert.ok(left>0&&left<all);
 assert.ok(pages.records.includes(left+' of '+left+' records'));
 assert.ok(!pages.people.includes('Lanternfen line'),'Hidden branches leave the filters too');
 assert.match(pages.profile,/Living people’s details are hidden/);
});
test('A hidden living person is not counted as having dates, or listed as a research gap',()=>{
 const app=start();app.living(false);
 for(const id of ['s','a','co'])assert.ok(app.missing(id).includes('dates')&&app.missing(id).includes('story'));
 assert.deepEqual(app.withDates(),['a','co','s']);
 assert.ok(!app.issues().some(i=>i.kind==='detail'&&['s','a','co'].includes(i.who[0])));
});
test('Names are matched in full, reversed, with middle names and by nickname, but not inside other words',()=>{
 const app=start();app.living(false);
 for(const text of ['TAVI EXAMPLE','Tavi\nExample','Example, Tavi','Tavi J. Example’s kite','(Tavi Example)','Skipper','Danor Sample','Danor Skipper Sample'])assert.ok(app.mentions(text),text);
 for(const text of ['Tavi','Example','Mera Example','Taviana Example','Tavi Examples','Skippers',''])assert.ok(!app.mentions(text),text);
 app.rename('s','Távi Rowan (née O’Moss) Example Jr');
 for(const text of ['Tavi Example','Tavi O\'Moss','Távi Rowan Example'])assert.ok(app.mentions(text),text);
 assert.ok(!app.mentions('O’Moss farm'));
 app.living(true);assert.ok(!app.mentions('Tavi Example'));
});
