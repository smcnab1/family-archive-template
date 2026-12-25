const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{test}=require('node:test');
const {sidePeople,sideNames,sideFromUrl,sideUrl}=new Function(fs.readFileSync('sides.js','utf8')+';return {sidePeople,sideNames,sideFromUrl,sideUrl}')();
const person=(father=null,mother=null)=>({parents:[father,mother]});
const people={root:person('dad','mum'),sibling:person('dad','mum'),dad:person('grandad','gran'),mum:person(null,'nan'),
 grandad:person('shared'),gran:person(),nan:person('shared'),shared:person(),partner:person()};
const shown=(p,side)=>Object.keys(sidePeople(p,side));

test('Each side shows the root and that parent\'s ancestors',()=>{
 const before=JSON.stringify(people);
 assert.deepEqual(shown(people,'paternal'),['root','dad','grandad','gran','shared']);
 assert.deepEqual(shown(people,'maternal'),['root','mum','nan','shared']);
 assert.equal(sidePeople(people,'both'),people);
 assert.equal(JSON.stringify(people),before);
});
test('A missing parent leaves the root, and an empty archive stays empty',()=>{
 assert.deepEqual(shown({root:person('dad'),dad:person()},'maternal'),['root']);
 assert.deepEqual(shown({root:{parents:[]}},'paternal'),['root']);
 assert.deepEqual(shown({},'maternal'),[]);
});
const config={siteTitle:'All',familyName:'Both names',sides:{paternal:{label:'P',surname:'North',title:'North archive'},maternal:{label:'M',title:'South archive'}}};
test('Names follow the side and fall back to the site names',()=>{
 assert.deepEqual(sideNames(config,'paternal'),{title:'North archive',familyName:'North'});
 assert.deepEqual(sideNames(config,'maternal'),{title:'South archive',familyName:'Both names'});
 for(const [c,side] of [[config,'both'],[{...config,sides:undefined},'paternal']])assert.deepEqual(sideNames(c,side),{title:'All',familyName:'Both names'});
});
test('The address only selects a configured side',()=>{
 assert.equal(sideFromUrl(config,'?side=maternal'),'maternal');
 for(const s of ['','?side=both','?side=constructor','?side=x'])assert.equal(sideFromUrl(config,s),'both');
 assert.equal(sideFromUrl({},'?side=maternal'),'both');
});
test('The address drops an unused side and keeps everything else',()=>{
 const at=(q,side)=>sideUrl('https://a.test/'+q,side);
 assert.equal(at('?a=1&side=x&b=2#c','both'),'https://a.test/?a=1&b=2#c');
 assert.equal(at('?side=x','both'),'https://a.test/');
 assert.equal(at('?a=b%20c','both'),'https://a.test/?a=b%20c');
 assert.equal(at('?a=1','maternal'),'https://a.test/?a=1&side=maternal');
});
test('The build rejects incomplete sides',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sides-')),site=JSON.parse(fs.readFileSync('family.config.json','utf8'));
 const {paternal,maternal}=config.sides;
 const build=sides=>{
  fs.writeFileSync(path.join(dir,'family.config.json'),JSON.stringify({...site,sides}));
  return spawnSync('python3',[path.resolve('build.py')],{cwd:dir,encoding:'utf8'}).stderr;
 };
 try{
  for(const bad of [null,[],{},{paternal},{paternal,maternal:'M'},{paternal,maternal:{label:'M'}},{paternal,maternal:{label:' ',title:'T'}},{paternal,maternal:{...maternal,surname:1}}])
   assert.match(build(bad),/ValueError: Expected .*sides/,JSON.stringify(bad));
  // Valid or absent sides pass the config checks and stop at the stylesheet this folder does not have.
  for(const good of [undefined,config.sides])assert.match(build(good),/FileNotFoundError.*style\.css/);
 }finally{fs.rmSync(dir,{recursive:true})}
});
