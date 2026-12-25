const fs=require('node:fs'), assert=require('node:assert/strict');
const source=fs.readFileSync('app/model.js','utf8').split('async function start(')[0]+'\n'+fs.readFileSync('records.js','utf8');
const tests=()=>{
 let out=''
 const btn=(a,t,cls)=>'<button data-act="'+esc(a)+'" class="'+esc(cls)+'">'+t+'</button>'
 const icon=n=>'icon '+n,personRow=id=>btn('person:'+id,esc(people[id].name)), tell=console.log
 download=(fn,t)=>out=t
 D=JSON.parse(fs.readFileSync('sample-data/archive.json','utf8'));apply(empty())
 for(const r of records){
  const html=recordDetail(r.id)
  assert(html.includes(esc(r.title))&&html.includes(esc(r.detail)))
  assert(html.includes('id="memo"')&&html.includes('id="flag"'))
  assert.equal(html.includes('<table>'),!!D.transcriptions[r.id])
  for(const id of regPeople(r))assert(html.includes('data-act="person:'+id+'"'))
  register.q=r.id.toLowerCase();assert.deepEqual(regResults().map(record=>record.id),[r.id])
 }
 register=regFilters();recordsPage()
 assert.equal(($('regMatches').innerHTML.match(/class="tile"/g)||[]).length,2)
 register.group='images';assert.equal(regResults().length,0)
 register=regFilters()
 for(const grade of new Set(records.map(r=>r.grade))){register.grade=grade;assert(regResults().every(r=>r.grade===grade))}
 register=regFilters()
 for(const order of ['featured','id','year','latest']){register.order=order;assert.equal(regResults().length,2)}
 register.q='EX-001';assert.deepEqual(regResults().map(record=>record.id),['SAMPLE1'])
 register.q='';state.memo.SAMPLE1={text:' =FORMULA()',flag:true};register.group='saved';recordAction('rCSV')
 assert(out.includes("' =FORMULA()"));assert(!out.includes('SAMPLE2,'))
 recordAction('rClear');assert.equal(regResults().length,2)
 for(const [section,value] of [['Branches','Lanternfen line'],['Timeline','doc:SAMPLE1'],['Places','Lanternfen'],['Log','Preparing the sample']]){
  recordAction('rSection',section);assert.ok(researchBodies().includes(value))
 }
 const s=empty()
 s.records.MY1={id:'MY1',title:'<private>',detail:'<b>Notes</b>',grade:'Own',ref:'',source:'',review:'',url:'javascript:void(0)',scan:'data:application/pdf;base64,AAAA',pdf:true,personal:true,year:null,persons:['s']}
 apply(s);const result=recordDetail('MY1')
 assert(result.includes('editRecord:MY1'));assert(result.includes('Download PDF'));assert(!result.includes('<private>'));assert(!result.includes('href="javascript:'))
 console.log('Passed fictional records, personal PDF, exact-ID search, filters, CSV and research sections.')
}
const nodes={},document={getElementById:id=>nodes[id]??={focus(){}}}
new Function('document','fs','assert',source+'\n'+tests.toString().slice(tests.toString().indexOf('{')+1,-1))(document,fs,assert)
