// One camera for all tree modes and the document reader.
let familyCamera=null, readerCamera=null, lastView=null;
// Where each parent and sibling link shows its certainty. Coordinates match layout().
function linkMarks(mode,nodes,edges,widthOf){
  const by=new Map(nodes.map(n=>[n.id,n])),used=[],marks=[];
  const free=(x,y,w)=>!used.some(b=>Math.abs(x-b.x)<(w+b.w)/2+2&&Math.abs(y-b.y)<18);
  const parents=edges.filter(e=>e.type==='parent');
  for(const e of [...parents,...edges.filter(e=>e.type==='sibling')]){
    const a=by.get(e.from),b=by.get(e.to),level=linkCertainty(e),w=mode==='graph'?22:widthOf(level,11)+14;
    let spots;
    if(mode==='graph'){
      const p=e.d.match(/-?[\d.]+/g).map(Number),end=p.slice(-2),bend=p.length===6?p.slice(2,4):[(p[0]+end[0])/2,(p[1]+end[1])/2];
      spots=[.5,.4,.6,.32,.68].map(t=>[0,1].map(i=>p[i]*(1-t)**2+2*bend[i]*t*(1-t)+end[i]*t*t));
    }else if(mode==='pedigree')spots=[[b.x-104+w/2,b.y-38]];
    else if(e.type==='parent'){
      // Siblings share the lines to their parents, so the marks sit by the child: left parent on the left.
      const row=parents.filter(x=>x.from===e.from).sort((x,y)=>by.get(x.to).x-by.get(y.to).x);
      spots=[[a.x+(row.length>1&&row[0]===e?-1:1)*(w/2+5),a.y-49]];
    }else if(a.y!==b.y)spots=[[(a.x+b.x)/2,(a.y+b.y)/2]];
    else spots=Math.abs(a.x-b.x)<=215?[[(a.x+b.x)/2,a.y+38]]:[[b.x-Math.sign(b.x-a.x)*107,a.y-56]];
    let [x,y]=spots.find(([x,y])=>free(x,y,w))||spots[0];
    if(mode!=='graph')while(!free(x,y,w))y-=18;
    used.push({x,y,w});marks.push({e,x,y,w,level});
  }
  return marks;
}
// The smallest zoom at which names on the cards are comfortable to read.
const READABLE=.85;
// Opens on the largest of these areas that stays readable. A large tree never opens zoomed out to fit.
function landingView(frame,boxes,root,max=1){
  for(const box of boxes){const view=frame(box,max);if(view.z>=READABLE)return view}
  // On the narrowest phones, the closest relatives a little smaller beat one card and two cut-off ones.
  const near=frame(boxes.at(-1),max);
  return near.z>=.75?near:{x:root.x,y:root.y,z:READABLE};
}
function boxAround(nodes){
  const x=nodes.map(n=>n.x),y=nodes.map(n=>n.y),left=Math.min(...x)-98,top=Math.min(...y)-38;
  return {x:left,y:top,width:Math.max(...x)+98-left,height:Math.max(...y)+38-top};
}
function generationName(depth,root){
  const up=['Parents','Grandparents','Great-grandparents'],down=['Children','Grandchildren','Great-grandchildren'];
  if(!depth)return root+'’s generation';
  const n=Math.abs(depth),names=depth>0?up:down;
  return names[n-1]||(n-2)+'× '+names[2].toLowerCase();
}
function chartStop(){familyCamera?.stop();familyCamera=null}
// The band of the chart left clear by the overlays along its top and bottom edges.
function clearBand(rects,height){
  let top=0,bottom=height;
  for(const r of rects){
    if(!(r.bottom>r.top)||r.bottom<=0||r.top>=height)continue;
    if(r.top+r.bottom<height)top=Math.max(top,r.bottom);
    else bottom=Math.min(bottom,r.top);
  }
  return {top,bottom};
}
function archiveCamera(svg, world, bounds, initial, draw, photo=false, overlays=[], gap=20){
  let width=0,height=0,middle=0,room=0,fit=1,frame=0,track=false,drag=false,origin,blocked=false,ended=false;
  const points=new Map(), state={x:0,y:0,z:1};
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  const clamp=z=>Math.min(Math.max(6,fit*3),Math.max(fit*.74,z));
  function paint(){
    world.setAttribute('transform','translate('+(width/2-state.x*state.z)+' '+(middle-state.y*state.z)+') scale('+state.z+')');
    draw({...state,width,height,fit});
  }
  function stopFrame(){cancelAnimationFrame(frame);frame=0}
  function set(target,animate=false){
    stopFrame();
    target.z=clamp(target.z);
    if(!animate || reduced.matches){Object.assign(state,target);paint();return}
    const from={...state},start=performance.now();
    function tick(now){
      const k=Math.min(1,Math.max(0,(now-start)/215)),t=1-(1-k)**3;
      state.z=from.z*(target.z/from.z)**t;
      state.x=from.x+(target.x-from.x)*t;state.y=from.y+(target.y-from.y)*t;
      paint(); if(k<1)frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
  }
  function frameBox(b,max=Infinity){
    const w=Math.max(40,width-(photo?22:36)),h=Math.max(50,room);
    return {x:b.x+b.width/2,y:b.y+b.height/2,z:Math.min(max,w/b.width,h/b.height)};
  }
  function size(){
    if(ended || !svg.isConnected)return;
    const first=!width;
    width=svg.clientWidth;height=svg.clientHeight;
    if(!width||!height)return;
    if(photo){room=height-(height<415?76:100);middle=room/2+4} // Clear of the controls along the bottom.
    else{
      const y=svg.getBoundingClientRect().top;
      const {top,bottom}=clearBand([...overlays].map(el=>{const r=el.getBoundingClientRect();return {top:r.top-y,bottom:r.bottom-y}}),height);
      middle=(top+bottom)/2;room=bottom-top-gap;
    }
    const all=frameBox(bounds,photo?Infinity:1.22);
    fit=all.z;
    if(first){
      const start=initial(width,height,frameBox);
      track=!start;
      set(start||all);
    } else if(track)set(all);
    else set({...state});
  }
  function centre(x,y,z,animate=true){
    track=false;set({x,y,z},animate);
  }
  function zoom(ratio,x=width/2,y=middle,animate=false){
    const z=clamp(state.z*ratio),d=1/state.z-1/z;
    centre(state.x+(x-width/2)*d,state.y+(y-middle)*d,z,animate);
  }
  function action(k) {
    if(k==='fit'){track=true;set(frameBox(bounds,photo?Infinity:1.22),true)}
    if(k==='plus'||k==='minus')zoom(k==='plus'?1.42:1/1.42,width/2,middle,true);
    if(k==='actual')centre(state.x,state.y,1);
  }
  const pos=e=>{const box=svg.getBoundingClientRect();return [e.clientX-box.left,e.clientY-box.top]};
  function midpoint(){
    const [a,b]=points.values();
    return b?[(a[0]+b[0])/2,(a[1]+b[1])/2,Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))]:[...a,1];
  }
  svg.onpointerdown=e=>{
    if(e.button!==0 || points.size>=2)return;
    stopFrame();
    if(!points.size){origin=pos(e);drag=blocked=false}
    points.set(e.pointerId,pos(e));
    if(points.size===2){drag=blocked=true;for(const id of points.keys())if(svg.hasPointerCapture(id)===false)try{svg.setPointerCapture(id)}catch{}}
  };
  svg.onpointermove=e=>{
    if(!points.has(e.pointerId))return;
    const p=pos(e);
    if(!drag&&Math.hypot(p[0]-origin[0],p[1]-origin[1])<5)return;
    if(!drag)try{svg.setPointerCapture(e.pointerId)}catch{}
    drag=blocked=true;
    const [x,y,d]=midpoint();
    points.set(e.pointerId,p);
    const [u,v,r]=midpoint();
    state.x-=(u-x)/state.z;state.y-=(v-y)/state.z;
    zoom(r/d,u,v);
  };
  svg.onpointerup=svg.onpointercancel=e=>points.delete(e.pointerId);
  svg.onlostpointercapture=e=>{if(e.target===svg)points.delete(e.pointerId)};
  svg.onpointerleave=e=>{if(!svg.hasPointerCapture(e.pointerId))points.delete(e.pointerId)};
  svg.addEventListener('click',e=>{if(blocked && e.detail){e.preventDefault();e.stopImmediatePropagation()}},true);
  svg.addEventListener('wheel',e=>{
    e.preventDefault();
    const delta=e.deltaY*(e.deltaMode===1?18:e.deltaMode===2?height:1);
    zoom(Math.exp(-Math.max(-160,Math.min(160,delta))*(e.ctrlKey?.009:.0025)),...pos(e));
  },{passive:false});
  svg.ondblclick=e=>{if(!e.target.closest('[data-act]'))zoom(1.8,...pos(e),true)};
  svg.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey)return;
    const k=e.key,cmd={'+':'plus','=':'plus','-':'minus','0':'fit','Home':photo?'fit':'core'}[k];
    if(cmd){e.preventDefault();if(cmd==='core')chartAction('chart','core');else action(cmd);return}
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(k))return;
    e.preventDefault();const d=85/state.z;
    centre(state.x+(k==='ArrowRight'?d:k==='ArrowLeft'?-d:0),state.y+(k==='ArrowDown'?d:k==='ArrowUp'?-d:0),state.z,false);
  });
  size();
  const observer=new ResizeObserver(size);observer.observe(svg);
  return {action,centre,state,frame:frameBox,stop(){ended=true;observer.disconnect();stopFrame()}};
}
function chartAction(a,b,c){
  if(a!=='chart'){c=b;b=a}
  if(b==='mode'&&['tree','graph','pedigree','fan'].includes(c)){
    mode=c;
    if(mode==='pedigree'||mode==='fan')trace=null;
    chart(true);
    document.querySelector('.switcher [aria-pressed="true"]')?.focus({preventScroll:true});
  } else if(b==='target'&&familyCamera?.selected){
    const n=familyCamera.selected;familyCamera.centre(n.x,n.y,Math.max(1,familyCamera.state.z));
  }
  else if(b==='core'&&familyCamera){
    const {x,y,z}=familyCamera.landing();familyCamera.centre(x,y,z);
    if($('jump'))$('jump').value='';
  }
  else familyCamera?.action(b);
}
function chart(reset=true){
  chartStop();
  if(!Object.keys(people).length){
    $('main').innerHTML='<section class="wrap"><h1>'+esc(sideNames(siteConfig,side).title)+'</h1><p>'+esc(siteConfig.intro)+'</p>'+(readOnly()?'':btn('settings','Import a GEDCOM','primary')+btn('addPerson','Add a person','border'))+'</section>';
    return;
  }
  const narrow=$('main').clientWidth<=650,graph=mode==='graph',fan=mode==='fan',tree=mode==='tree';
  const result=layout(mode,sidePeople(people,side,edges),edges,chosen,narrow?24:78),nodes=result.nodes;
  const by=new Map(nodes.map(n=>[n.id,n])),active=by.get(chosen)||nodes[0];
  const route=trace?.length?new Set(trace):null;
  const near=new Set([chosen]),maybe=new Map();
  const linkLabel=e=>people[e.to].name+' is '+relation(e,e.from).toLowerCase()+' of '+people[e.from].name+'. '+linkCertainty(e)+'. '+assessment(e);
  const edgeHtml=result.edges.map(e=>{
    const {from,to}=e;
    const hot=from===chosen||to===chosen;
    if(hot){near.add(from);near.add(to)}
    const onpath=route?.has(from)&&route.has(to)&&Math.abs(trace.indexOf(from)-trace.indexOf(to))===1;
    const level=linkCertainty(e),unsure=level!=='Confirmed';
    if(unsure)maybe.set(to,level);
    return {weight:onpath?2:hot?1:0,html:'<path aria-hidden="true" vector-effect="non-scaling-stroke" class="tie'+(unsure?' maybe '+level.toLowerCase():'')+(hot?' hot':'')+(onpath?' route':route?' fade':'')+'" d="'+e.d+'"><title>'+esc(linkLabel(e))+'</title></path>'};
  });
  // Tree and Graph are drawn around the first person in the archive, Pedigree and Fan around the selected one.
  const root=(tree||graph)&&by.get(Object.keys(people)[0])||active;
  const direct=reach([root.id],id=>people[id].parents.filter(v=>by.has(v)));
  function jumpSelect(){
    const depths=[...new Set(nodes.map(n=>n.depth))].sort((a,b)=>b-a);
    const option=(value,name,count)=>'<option value="'+value+'">'+esc(name)+' ('+count+')</option>';
    const branches=shownBranches().map(({i,name})=>[i,name,branchPeople(i).filter(id=>by.has(id)).length]).filter(b=>b[2]);
    return '<select id="jump" aria-label="Jump to a generation or branch"><option value="">Jump to…</option><optgroup label="Generations">'+
      depths.map(d=>option('g'+d,generationName(d,people[root.id].name.split(' ')[0]),nodes.filter(n=>n.depth===d).length)).join('')+'</optgroup>'+
      (branches.length?'<optgroup label="Branches">'+branches.map(([i,name,count])=>option('b'+i,name,count)).join('')+'</optgroup>':'')+'</select>';
  }
  // Rows and branches can be far wider than the screen, so a jump lands on one relative at a readable size.
  function jump(value){
    const at=Number(value.slice(1)),members=value[0]==='b'?branchPeople(at).map(id=>by.get(id)).filter(Boolean):nodes.filter(n=>n.depth===at);
    if(!value||!members.length)return;
    const view=familyCamera.frame(boxAround(members),1);
    if(view.z>=READABLE)return familyCamera.centre(view.x,view.y,view.z);
    const line=members.filter(n=>direct.has(n.id)),pool=line.length?line:members;
    const x=value[0]==='b'?pool.reduce((sum,n)=>sum+n.x,0)/pool.length:familyCamera.state.x;
    const n=pool.reduce((a,b)=>Math.abs(b.x-x)<Math.abs(a.x-x)?b:a);
    familyCamera.centre(n.x,n.y,Math.max(READABLE,Math.min(1,familyCamera.state.z)));
  }
  function landing(frame){
    const kin=familyLinks(people,edges)[root.id],at=ids=>[root,...ids.map(id=>by.get(id)).filter(Boolean)],parents=[...kin.parents];
    // Pedigree has no children or siblings to show, so it opens on the grandparents instead.
    const around=mode==='pedigree'?parents.flatMap(id=>people[id].parents):[...kin.siblings,...kin.partners,...kin.children];
    // A phone has height to spare, so a row of grandparents above is shown whole rather than cut off at the top.
    const raised=b=>tree&&narrow&&nodes.some(n=>n.y<b.y&&n.y>b.y-184&&Math.abs(n.x-b.x-b.width/2)<b.width/2+98)?[{...b,y:b.y-184,height:b.height+184},b]:[b];
    return landingView(frame,[result.bounds,...raised(boxAround(at([...parents,...around]))),...raised(boxAround(at(parents)))],root,graph?.95:1); // Under 100% the graph uses short certainty marks.
  }
  const labels={tree:'Tree',graph:'Graph',pedigree:'Pedigree',fan:'Fan'};
  const toggles=Object.entries(labels).map(([id,label])=>'<button type="button" data-act="chart:mode:'+id+'" aria-pressed="'+(mode===id)+'">'+icon(id)+label+'</button>').join('');
  const sides=siteConfig.sides&&{paternal:siteConfig.sides.paternal.label,maternal:siteConfig.sides.maternal.label,both:'Both'};
  const tool=(id,label)=>btn('chart:'+id,icon(id),'icon',label);
  const controls='<div class="float switcher" role="group" aria-label="Tree view">'+toggles+'</div>'+
    '<div class="float legend">'+btn('legend',icon('info')+'<span class="sample" aria-hidden="true"></span><span class="extra">Certainty key</span>','','Certainty key')+'</div>'+
    '<div class="float trace">'+(route?btn('clearTrace',icon('close')+'<span class="extra">Clear path</span>','','Clear highlighted path'):btn('trace',icon('trace')+'<span class="extra">Trace connection</span>','','Trace a connection'))+'</div>'+
    '<div class="float guide" role="group" aria-label="Find your place">'+btn('chart:core',icon('home')+'<span class="wide">Re-centre on core family</span><span class="brief">Core family</span>','','Re-centre on core family')+btn('chart:fit',icon('fit')+'Fit all','','Fit all '+nodes.length+' people')+jumpSelect()+'</div>'+
    '<div class="float zoom" role="group" aria-label="Zoom">'+tool('target','Centre on selection')+'<span class="divider"></span>'+tool('minus','Zoom out')+'<output aria-live="off" id="scale"></output>'+tool('plus','Zoom in')+'</div>';
  const sideSwitch=sides?'<div class="float sides" role="group" aria-label="Family side">'+Object.entries(sides).map(([id,label])=>'<button type="button" data-act="side:'+id+'" aria-pressed="'+(side===id)+'">'+esc(label)+'</button>').join('')+'</div>':'';
  const measure=document.createElement('canvas').getContext('2d');
  function widthOf(s,size=15){measure.font='600 '+size+'px -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif';return measure.measureText(s).width}
  function shorten(text,w,size){
    let s=String(text||'').trim().slice(0,256);
    if(widthOf(s,size)<=w)return s;
    while(s.length&&widthOf(s+'…',size)>w)s=s.slice(0,-1);
    return s+'…';
  }
  function nameLines(name,w,size){
    if(widthOf(name,size)<=w)return [name];
    const words=name.split(/\s+/);
    let first=words.shift();
    while(words.length>1&&widthOf(first+' '+words[0],size)<=w)first+=' '+words.shift();
    return [first,words.join(' ')].filter(Boolean).map(t=>shorten(t,w,size));
  }
  const nodeHtml=nodes.map((n,i)=>{
    const id=n.id,p=shown(id),name=p.name||'Unnamed person',date=dates(p)||'',sel=id===active.id;
    const cls='node'+(sel?' sel':'')+(fan&&maybe.has(id)?' maybe':'')+(route?(route.has(id)?' onpath':' fade'):'');
    const label=name+(date?', '+date:'')+(fan&&maybe.has(id)?', '+maybe.get(id).toLowerCase()+' link':'');
    const tag='<g data-act="person:'+esc(id)+'" class="'+cls+'" tabindex="'+(sel?'0':'-1')+'" role="button" aria-label="'+esc(label)+'" style="color:var(--c'+n.branch+')"'+(fan?'':' transform="translate('+n.x+' '+n.y+')"')+'><title>'+esc(label)+'</title>';
    if(fan){
      const lines=nameLines(name,n.labelWidth,14);
      return tag+'<path class="card" d="'+n.path+'"/><g text-anchor="middle" transform="translate('+n.x+' '+n.y+') rotate('+n.rotation+')">'+lines.map((l,j)=>'<text y="'+(j*17-(lines.length-1)*8.5+(date?-5:5))+'">'+esc(l)+'</text>').join('')+
        (date?'<text class="small" y="'+(lines.length===1?15:23)+'">'+esc(shorten(date,n.labelWidth,13))+'</text>':'')+'</g></g>';
    }
    const r=graph?(sel?27:22):20,cx=graph?0:-64;
    const photo=p.photo&&safeMedia(p.photo);
    const avatar='<circle class="'+(graph?'card':'avatar')+'" cx="'+cx+'" cy="0" r="'+r+'"/>'+
      (photo?'<clipPath id="face'+i+'"><circle cx="'+cx+'" r="'+(r-2)+'"/></clipPath><image x="'+(cx-r)+'" y="'+(-r)+'" width="'+(2*r)+'" height="'+(2*r)+'" preserveAspectRatio="xMidYMid slice" href="'+esc(photo)+'" clip-path="url(#face'+i+')"/>':
       '<text class="initial" x="'+cx+'" y="6" text-anchor="middle">'+esc(initials(p))+'</text>');
    if(graph){
      n.label=shorten(name,172,15);n.textWidth=widthOf(n.label);
      return tag+avatar+'<text class="caption" text-anchor="middle">'+esc(n.label)+'</text></g>';
    }
    const lines=nameLines(name,117,15);
    return tag+'<rect class="card" x="-98" y="-38" width="196" height="76" rx="14"/>'+avatar+
      lines.map((l,j)=>'<text x="-32" y="'+(j*17-(lines.length-1)*9+(date?-5:5))+'">'+esc(l)+'</text>').join('')+
      (date?'<text x="-32" class="small" y="'+(lines.length===1?16:24)+'">'+esc(shorten(date,117,13))+'</text>':'')+'</g>';
  }).join('');
  const marks=fan?[]:linkMarks(mode,nodes,result.edges,widthOf);
  const markHtml=marks.map(({e,x,y,w,level})=>{
    const wide=widthOf(level,11)+14,off=route&&!(route.has(e.from)&&route.has(e.to));
    return '<g role="img" aria-label="'+esc(linkLabel(e))+'" class="mark '+level.toLowerCase()+(off?' fade':'')+'" transform="translate('+x+' '+y+')"><g>'+
      '<g class="short"><circle r="9"/><text y="4.5" text-anchor="middle">'+{Confirmed:'✓',Probable:'≈',Tentative:'?'}[level]+'</text></g>'+
      '<g class="long"><rect x="'+(-wide/2)+'" y="-8.5" width="'+wide+'" height="17" rx="8.5"/><text y="4" text-anchor="middle">'+level+'</text></g></g></g>';
  }).join('');
  $('main').innerHTML='<section class="canvas '+mode+'" aria-label="'+labels[mode]+' view"><svg id="chart" role="group" tabindex="0" aria-label="'+labels[mode]+', '+nodes.length+' people. Arrow keys pan. Tab to a person, move between people with arrows and press Enter to open. Plus and minus zoom, Home returns to the core family, zero fits all."><g id="world">'+(fan?'':edgeHtml.sort((a,b)=>a.weight-b.weight).map(x=>x.html).join(''))+nodeHtml+markHtml+'</g></svg>'+controls+(siteConfig.intro?'<p class="float archive-intro">'+esc(siteConfig.intro)+'</p>':'')+'</section>'+sideSwitch;
  const svg=$('chart'),scale=$('scale'),els=[...svg.querySelectorAll('.node')];
  const labelsByPriority=graph?nodes.map((n,i)=>({n,text:els[i].querySelector('.caption'),initial:els[i].querySelector('.initial'),rank:n===active?-20:route?.has(n.id)?-10:near.has(n.id)?-6:n.branch===0?-2:n.depth})).sort((a,b)=>a.rank-b.rank):[];
  let lastZ=0;
  function paintLabels(z){
    if(Math.abs(z-lastZ)<.001)return;
    lastZ=z;
    const used=[],size=Math.max(.85,.95/z),h=20*size;
    // shortcut: marks stop growing at 4x, where a child's two marks would touch. Below 24% zoom they shrink with the chart.
    $('world').setAttribute('class',z<1?'far':'near');
    $('world').setAttribute('style','--mark:'+Math.min(4,size));
    if(!graph)return;
    for(const {n,text,initial} of labelsByPriority){
      if(initial)initial.style.visibility=z<.58?'hidden':'visible';
      const w=n.textWidth*size+10*size;
      text.style.display='none';
      for(const [side,clear] of [[1,true],[-1,true],[1,false],[-1,false]]){ // Keep clear of certainty marks if possible.
        const y=n.y+side*((n===active?27:22)+h*.78);
        if(used.some(b=>Math.abs(n.x-b.x)<(w+b.w)/2&&Math.abs(y-b.y)<h))continue;
        if(clear&&marks.some(m=>Math.abs(n.x-m.x)<w/2+(z<1?11:36)*size&&Math.abs(y-m.y)<h/2+10*size))continue;
        if((n!==active||side===1)&&nodes.some(b=>b!==n&&Math.abs(n.x-b.x)<w/2+25&&Math.abs(y-b.y)<h/2+25))continue;
        used.push({x:n.x,y,w});text.style.display='';
        text.setAttribute('transform','translate(0 '+(y-n.y+5*size)+') scale('+size+')');break;
      }
    }
  }
  function initial(w,h,frameBox){
    if(!reset&&lastView?.mode===mode&&(graph||tree||lastView.focus===chosen))return {...lastView.state};
    if(route){
      const via=nodes.filter(n=>route.has(n.id));
      if(via.length){
        const x=via.map(n=>n.x),y=via.map(n=>n.y),left=Math.min(...x),top=Math.min(...y);
        return frameBox({x:left-110,y:top-70,width:Math.max(...x)-left+220,height:Math.max(...y)-top+140},1.45);
      }
    }
    if(chosen!==Object.keys(people)[0]&&(tree||graph))return {x:active.x,y:active.y,z:Math.min(1.1,w/330)};
    return landing(frameBox);
  }
  let current=nodes.indexOf(active);
  function select(i){
    if(i<0)return;
    els[current]?.setAttribute('tabindex','-1');current=i;els[i].setAttribute('tabindex','0');
  }
  svg.addEventListener('focusin',e=>select(els.indexOf(e.target)));
  svg.addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;
    const start=els.indexOf(e.target);if(start<0)return;
    if(e.key==='Enter'||e.key===' '){
      e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));return;
    }
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!delta)return;
    e.preventDefault();let best=Infinity,next=-1;
    nodes.forEach((n,i)=>{
      const dx=n.x-nodes[start].x,dy=n.y-nodes[start].y;
      const f=dx*delta[0]+dy*delta[1],side=dx*delta[1]-dy*delta[0];
      if(f<.5)return;const score=f+side*side/f*2+Math.abs(side);
      if(score<best){best=score;next=i}
    });
    if(next<0)return;
    select(next);els[next].focus({preventScroll:true});
    const n=nodes[next];familyCamera.centre(n.x,n.y,Math.max(.92,familyCamera.state.z));
  });
  familyCamera=archiveCamera(svg,$('world'),result.bounds,initial,({x,y,z})=>{
    scale.textContent=Math.round(z*100)+'%';paintLabels(z);
    lastView={mode,focus:chosen,state:{x,y,z}};
  },false,$('main').querySelectorAll('.float'),graph?48:20); // Graph captions reach past the layout bounds.
  familyCamera.selected=active;
  familyCamera.landing=()=>landing(familyCamera.frame);
  $('jump').onchange=e=>jump(e.target.value);
}
// Shows a list of {url,title,note} full screen, starting at one of them.
function viewImages(list,start=0){
  if(!viewable(list[start]?.url))return tell('This file is unavailable.');
  const first=list[start];
  list=list.filter(item=>viewable(item.url));
  const dlg=$('viewer'),many=list.length>1;
  let at=list.indexOf(first),fitted=true;
  const step=(by,label)=>'<button type="button" class="icon step '+(by<0?'previous':'following')+'" data-step="'+by+'" aria-label="'+label+'">'+icon(by<0?'back':'next')+'</button>';
  dlg.innerHTML='<div class="viewerTop"><p id="imageTitle" aria-live="polite"></p><button type="button" autofocus class="icon close" aria-label="Close image">'+icon('close')+'</button></div>'+
    '<div id="stage"></div>'+(many?step(-1,'Previous image')+step(1,'Next image'):'')+
    '<div id="imageTools" class="float" role="group" aria-label="Image controls">'+
    [['minus','Zoom out'],['fit','Fit to screen'],['plus','Zoom in']].map(([cmd,label])=>'<button type="button" class="icon" data-camera="'+cmd+'" aria-label="'+label+'">'+icon(cmd)+'</button>').join('')+
    '<a download id="original" aria-label="Download original" class="icon">'+icon('save')+'</a></div>';
  function show(i){
    if(!list[i])return;
    at=i;fitted=true;readerCamera?.stop();readerCamera=null;
    const {url,title,note}=list[i],name=title||'Archive image';
    $('imageTitle').innerHTML='<strong>'+esc(name)+'</strong><small>'+esc([many&&(i+1)+' of '+list.length,note].filter(Boolean).join(', '))+'</small>';
    dlg.setAttribute('aria-label',name);
    $('original').setAttribute('href',url);
    // aria-disabled keeps focus on the button, so the arrow keys still reach the viewer.
    for(const b of dlg.querySelectorAll('[data-step]'))b.setAttribute('aria-disabled',String(!list[i+Number(b.dataset.step)]));
    $('stage').innerHTML='<div id="reading" class="loading" role="status">Opening image…</div>';
    const loading=$('reading'),img=new Image();
    img.onerror=()=>{if(loading.isConnected)loading.textContent='This file cannot be previewed. Use the download button to save the original.'};
    img.onload=()=>{
      if(!loading.isConnected||!dlg.open)return;
      const w=img.naturalWidth,h=img.naturalHeight;
      loading.outerHTML='<svg id="picture" role="img" tabindex="0" aria-label="'+esc(name)+'. Plus and minus zoom, zero fits. Arrow keys move around a zoomed image."><g id="sheet"><image href="'+esc(url)+'" width="'+w+'" height="'+h+'"/></g></svg>';
      readerCamera=archiveCamera($('picture'),$('sheet'),{x:0,y:0,width:w,height:h},()=>null,({z,fit})=>{fitted=z<=fit*1.02},true);
      swipe($('picture'));
    };
    img.src=url;
  }
  // A one-finger sideways flick changes image, unless the image is zoomed in.
  function swipe(svg){
    let from=null;
    svg.addEventListener('pointerdown',e=>{from=e.pointerType!=='mouse'&&!from&&fitted?{id:e.pointerId,x:e.clientX,y:e.clientY}:null});
    svg.addEventListener('pointercancel',()=>{from=null});
    svg.addEventListener('pointerup',e=>{
      if(from?.id!==e.pointerId)return;
      const x=e.clientX-from.x,y=e.clientY-from.y;from=null;
      if(!fitted)return;
      const next=at+(x<0?1:-1);
      if(Math.abs(x)>50&&Math.abs(x)>Math.abs(y)*1.5&&list[next])show(next);
      else if(Math.hypot(x,y)>5)readerCamera?.action('fit');
    });
  }
  for(const b of dlg.querySelectorAll('[data-camera]'))b.onclick=()=>readerCamera?.action(b.dataset.camera);
  for(const b of dlg.querySelectorAll('[data-step]'))b.onclick=()=>show(at+Number(b.dataset.step));
  dlg.querySelector('button.close').onclick=()=>dlg.close();
  dlg.onkeydown=e=>{
    if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey)return;
    const by={ArrowLeft:-1,ArrowRight:1}[e.key],cmd={'+':'plus','=':'plus','-':'minus','0':'fit'}[e.key];
    if(by&&fitted){e.preventDefault();e.stopPropagation();show(at+by)}
    else if(cmd&&e.target.id!=='picture'){e.preventDefault();readerCamera?.action(cmd)}
  };
  dlg.onclose=()=>{readerCamera?.stop();readerCamera=null;dlg.replaceChildren()};
  if(!dlg.open)dlg.showModal();
  show(at);
}
