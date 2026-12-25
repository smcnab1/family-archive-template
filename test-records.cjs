const fs=require('node:fs'), assert=require('node:assert/strict');
const source=fs.readFileSync('app/model.js','utf8').split('async function start(')[0]+'\n'+['sides.js','records.js','browse.js','stories.js','triage.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n');
const siteConfig=JSON.parse(fs.readFileSync('family.config.json','utf8'));
const tests=()=>{
 let out=''
 const btn=(a,t,cls)=>'<button data-act="'+esc(a)+'" class="'+esc(cls)+'">'+t+'</button>'
 const icon=n=>'icon '+n,personRow=id=>btn('person:'+id,esc(people[id].name)), tell=console.log
 download=(fn,t)=>out=t
 D=JSON.parse(fs.readFileSync('sample-data/archive.json','utf8'));apply(empty())
 for(const r of records){
  const html=recordDetail(r.id)
  assert(html.includes(esc(r.title))&&splitText(r.detail).every(part=>html.includes(esc(part.trim()))))
  assert(html.includes('id="memo"')&&html.includes('id="flag"'))
  assert.equal(html.includes('<table>'),!!D.transcriptions[r.id])
  for(const id of regPeople(r))assert(html.includes('data-act="person:'+id+'"'))
  register.q=r.id.toLowerCase();assert.deepEqual(regResults().map(record=>record.id),[r.id])
 }
 register=regFilters();recordsPage()
 assert.equal(($('regMatches').innerHTML.match(/class="tile"/g)||[]).length,records.length)
 register.group='images';assert.deepEqual(regResults().map(r=>r.id).sort(),records.filter(r=>r.scan).map(r=>r.id).sort());regRender()
 assert.match($('regMatches').innerHTML,/Credit: Illustration by the template authors, CC0 1\.0/)
 register.group='documents';assert.ok(regResults().length&&regResults().every(r=>!r.scan))
 register=regFilters();register.pics=true;assert.equal(regResults().length,8)
 register=regFilters();register.type='Letters and notebooks';assert.deepEqual(regResults().map(r=>r.id),['SAMPLE6','SAMPLE2','SAMPLE13'])
 assert.equal(recordType({title:'Burial of a kite',type:'Postcards'}),'Postcards');assert.equal(recordType({title:'Odd scrap'}),'Other records')
 register=regFilters()
 for(const grade of new Set(records.map(r=>r.grade))){register.grade=grade;assert(regResults().every(r=>r.grade===grade))}
 register=regFilters()
 for(const order of ['featured','id','year','latest']){register.order=order;assert.equal(regResults().length,records.length)}
 register.q='EX-001';assert.deepEqual(regResults().map(record=>record.id),['SAMPLE1'])
 register.q='';state.memo.SAMPLE1={text:' =FORMULA()',flag:true};register.group='saved';recordAction('rCSV')
 assert(out.includes("' =FORMULA()"));assert(!out.includes('SAMPLE2,'))
 recordAction('rClear');assert.equal(regResults().length,records.length)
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
new Function('document','fs','assert','siteConfig',source+'\n'+tests.toString().slice(tests.toString().indexOf('{')+1,-1))(document,fs,assert,siteConfig)
