const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{test}=require('node:test');
const {sidePeople,sideNames,sideFromUrl,sideUrl}=new Function(fs.readFileSync('sides.js','utf8')+';return {sidePeople,sideNames,sideFromUrl,sideUrl}')();
const person=(father=null,mother=null)=>({parents:[father,mother]});
const people={root:person('dad','mum'),sibling:person('dad','mum'),dad:person('grandad','gran'),mum:person(null,'nan'),
 grandad:person('shared'),gran:person(),nan:person('shared'),shared:person(),partner:person()};
const shown=(p,side,edges=[])=>Object.keys(sidePeople(p,side,edges));
const link=(type,from,to,tentative=false)=>({type,from,to,tentative});

test('Each side shows the root, siblings and that parent\'s ancestors',()=>{
 const before=JSON.stringify(people);
 assert.deepEqual(shown(people,'paternal'),['root','sibling','dad','grandad','gran','shared']);
 assert.deepEqual(shown(people,'maternal'),['root','sibling','mum','nan','shared']);
 assert.equal(sidePeople(people,'both',[]),people);
 assert.equal(JSON.stringify(people),before);
});
test('A missing parent leaves the root, and an empty archive stays empty',()=>{
 assert.deepEqual(shown({root:person('dad'),dad:person()},'maternal'),['root']);
 assert.deepEqual(shown({root:{parents:[]}},'paternal'),['root']);
 assert.deepEqual(shown({},'maternal'),[]);
});
// Compares sides as sets, so a failure names the person who is missing or extra.
const sides=(p,edges,paternal,maternal)=>{
 for(const [side,ids] of Object.entries({paternal,maternal}))assert.deepEqual(new Set(shown(p,side,edges)),new Set(ids.split(' ')),side);
 assert.equal(sidePeople(p,'both',edges),p);
};
test('A side follows every link through its parent and leaves out the other side',()=>{
 const named=(name,...parents)=>({name,...person(...parents)});
 const p={root:named('Tavi Fenn','dad','mum'),sister:named('Isa Fenn'),child:named('Pip Fenn','root','wife'),wife:named('Wren Moss'),
  dad:named('Oriel Fenn','grandad','gran'),grandad:named('Bram Fenn',null,'greatgran'),gran:named('Lio Reed'),greatgran:named('Mera Quill'),
  greataunt:named('Suri Quill'),cousin:named('Nell Hart','cousinDad','greataunt'),cousinDad:named('Joss Hart'),cousinChild:named('Finn Vale','cousin'),
  mum:named('Danor Sample','nanDad','nan'),nan:named('Ivara Sample'),nanDad:named('Kel Sample'),uncle:named('Rook Sample','nanDad','nan'),uncleWife:named('Una Fenn'),
  stranger:named('Zed Fenn'),strangerWife:named('Zia Fenn')};
 const edges=[link('sibling','sister','root'),link('sibling','greataunt','greatgran',true),link('partner','dad','mum'),link('partner','uncleWife','uncle'),
  link('granddaughter','root','grandad'),link('granddaughter','root','nan'),link('partner','stranger','strangerWife')];
 sides(p,edges,'root sister child wife dad grandad gran greatgran greataunt cousin cousinDad cousinChild','root sister child wife mum nan nanDad uncle uncleWife');
});
test('A missing parent keeps the siblings and does not open the other side',()=>{
 const p={root:person(null,'mum'),brother:person(null,'mum'),sister:person(),mum:person(null,'nan'),nan:person(),aunt:person(null,'nan')};
 sides(p,[link('sibling','root','sister')],'root brother sister','root brother sister mum nan aunt');
});
test('A half-sibling does not bring the other parent\'s partner across',()=>{
 const p={root:person('dad','mum'),dad:person(),mum:person(),linked:person('ex','mum'),half:person('dad','second'),ex:person('exDad'),exDad:person(),second:person()};
 sides(p,[link('sibling','linked','root')],'root linked dad half second','root linked mum ex exDad');
});
test('A marriage between the sides shows the couple and their children on both, not their families',()=>{
 const p={root:person('dad','mum'),dad:person('grandad'),mum:person('pop'),grandad:person(),pop:person(),
  uncle:person('grandad'),aunt:person('pop'),cousin:person('uncle','aunt'),auntSister:person(),farCousin:person('auntSister')};
 sides(p,[link('partner','uncle','aunt'),link('sibling','aunt','auntSister'),link('sibling','mum','auntSister')],
  'root dad grandad uncle aunt cousin','root mum pop aunt uncle cousin auntSister farCousin');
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
