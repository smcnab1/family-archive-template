// One camera for all tree modes and the document reader.
let familyCamera=null, readerCamera=null, lastView=null;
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
    if(photo){middle=height/2;room=height-(height<415?122:162)}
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
    const k=e.key,cmd={'+':'plus','=':'plus','-':'minus','0':'fit','Home':'fit'}[k];
    if(cmd){e.preventDefault();action(cmd);return}
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(k))return;
    e.preventDefault();const d=85/state.z;
    centre(state.x+(k==='ArrowRight'?d:k==='ArrowLeft'?-d:0),state.y+(k==='ArrowDown'?d:k==='ArrowUp'?-d:0),state.z,false);
  });
  size();
  const observer=new ResizeObserver(size);observer.observe(svg);
  return {action,centre,state,stop(){ended=true;observer.disconnect();stopFrame()}};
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
  else familyCamera?.action(b);
}
function chart(reset=true){
  chartStop();
  if(!Object.keys(people).length){
    $('main').innerHTML='<section class="wrap"><h1>'+esc(sideNames(siteConfig,side).title)+'</h1><p>'+esc(siteConfig.intro)+'</p>'+(readOnly()?'':btn('settings','Import a GEDCOM','primary')+btn('addPerson','Add a person','border'))+'</section>';
    return;
  }
  const graph=mode==='graph',fan=mode==='fan',tree=mode==='tree';
  const result=layout(mode,sidePeople(people,side,edges),edges,chosen),nodes=result.nodes;
  const by=new Map(nodes.map(n=>[n.id,n])),active=by.get(chosen)||nodes[0];
  const route=trace?.length?new Set(trace):null;
  const near=new Set([chosen]),maybe=new Set();
  const edgeHtml=result.edges.map(e=>{
    const {from,to}=e;
    const hot=from===chosen||to===chosen;
    if(hot){near.add(from);near.add(to)}
    const onpath=route?.has(from)&&route.has(to)&&Math.abs(trace.indexOf(from)-trace.indexOf(to))===1;
    if(e.tentative!==false)maybe.add(to);
    const label=people[from].name+' · '+e.type+' · '+people[to].name+' · '+e.assessment;
    return {weight:onpath?2:hot?1:0,html:'<path aria-hidden="true" vector-effect="non-scaling-stroke" class="tie'+(e.tentative!==false?' maybe':'')+(hot?' hot':'')+(onpath?' route':route?' fade':'')+'" d="'+e.d+'"><title>'+esc(label)+'</title></path>'};
  });
  const labels={tree:'Tree',graph:'Graph',pedigree:'Pedigree',fan:'Fan'};
  const toggles=Object.entries(labels).map(([id,label])=>'<button type="button" data-act="chart:mode:'+id+'" aria-pressed="'+(mode===id)+'">'+icon(id)+label+'</button>').join('');
  const sides=siteConfig.sides&&{paternal:siteConfig.sides.paternal.label,maternal:siteConfig.sides.maternal.label,both:'Both'};
  const tool=(id,label)=>btn('chart:'+id,icon(id),'icon',label);
  const controls='<div class="float switcher" role="group" aria-label="Tree view">'+toggles+'</div>'+
    '<div class="float legend">'+btn('legend',icon('info')+'<span class="sample" aria-hidden="true"></span><span class="extra">Proposed links</span>','','Relationship key')+'</div>'+
    '<div class="float trace">'+(route?btn('clearTrace',icon('close')+'<span class="extra">Clear path</span>','','Clear highlighted path'):btn('trace',icon('trace')+'<span class="extra">Trace connection</span>','','Trace a connection'))+'</div>'+
    '<div class="float zoom" role="group" aria-label="View controls">'+tool('target','Centre on selection')+'<span class="divider"></span>'+tool('minus','Zoom out')+'<output aria-live="off" id="scale"></output>'+tool('plus','Zoom in')+tool('fit','Fit all visible people')+'</div>';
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
    const id=n.id,p=people[id],name=p.name||'Unnamed person',date=dates(p)||'',sel=id===active.id;
    const cls='node'+(sel?' sel':'')+(fan&&maybe.has(id)?' maybe':'')+(route?(route.has(id)?' onpath':' fade'):'');
    const label=name+(date?', '+date:'')+(fan&&maybe.has(id)?', proposed link':'');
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
  $('main').innerHTML='<section class="canvas '+mode+'" aria-label="'+labels[mode]+' view"><svg id="chart" role="group" tabindex="0" aria-label="'+labels[mode]+', '+nodes.length+' people. Arrow keys pan. Tab to a person, move between people with arrows and press Enter to open. Plus and minus zoom, zero fits."><g id="world">'+(fan?'':edgeHtml.sort((a,b)=>a.weight-b.weight).map(x=>x.html).join(''))+nodeHtml+'</g></svg>'+controls+(siteConfig.intro?'<p class="float archive-intro">'+esc(siteConfig.intro)+'</p>':'')+'</section>'+sideSwitch;
  const svg=$('chart'),scale=$('scale'),els=[...svg.querySelectorAll('.node')];
  const labelsByPriority=graph?nodes.map((n,i)=>({n,text:els[i].querySelector('.caption'),initial:els[i].querySelector('.initial'),rank:n===active?-20:route?.has(n.id)?-10:near.has(n.id)?-6:n.branch===0?-2:n.depth})).sort((a,b)=>a.rank-b.rank):[];
  let lastZ=0;
  function paintGraph(z){
    if(!graph||Math.abs(z-lastZ)<.001)return;
    lastZ=z;
    const used=[],size=Math.max(.85,.95/z),h=20*size;
    for(const {n,text,initial} of labelsByPriority){
      if(initial)initial.style.visibility=z<.58?'hidden':'visible';
      const w=n.textWidth*size+10*size;
      text.style.display='none';
      for(const side of [1,-1]){
        const y=n.y+side*((n===active?27:22)+h*.78);
        if(used.some(b=>Math.abs(n.x-b.x)<(w+b.w)/2&&Math.abs(y-b.y)<h))continue;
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
    return null;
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
    scale.textContent=Math.round(z*100)+'%';paintGraph(z);
    lastView={mode,focus:chosen,state:{x,y,z}};
  },false,$('main').querySelectorAll('.float'),graph?48:20); // Graph captions reach past the layout bounds.
  familyCamera.selected=active;
}
function viewImage(url,title){
  if(!safeMedia(url))return tell('This file is unavailable.');
  const dlg=$('viewer');
  readerCamera?.stop();
  dlg.innerHTML='<button type="button" autofocus class="icon close" aria-label="Close image">'+icon('close')+'</button>'+
    '<div id="reading" class="loading" role="status">Opening document…</div>'+
    '<div id="imageTools" class="float" role="group" aria-label="Document controls">'+
    [['minus','Zoom out'],['fit','Fit document'],['plus','Zoom in']].map(([cmd,label])=>'<button type="button" class="icon" data-camera="'+cmd+'" aria-label="'+label+'">'+icon(cmd)+'</button>').join('')+
    '<a download href="'+esc(url)+'" aria-label="Download original" class="icon">'+icon('save')+'</a></div>';
  dlg.setAttribute('aria-label',title||'Document viewer');
  dlg.querySelector('button.close').onclick=()=>dlg.close();
  dlg.onclose=()=>{readerCamera?.stop();readerCamera=null;dlg.replaceChildren()};
  if(!dlg.open)dlg.showModal();
  const loading=$('reading'),img=new Image();
  img.onerror=()=>{if(loading.isConnected)loading.textContent='This file cannot be previewed. Use the download button to save the original.'};
  img.onload=()=>{
    if(!loading.isConnected||!dlg.open)return;
    const w=img.naturalWidth,h=img.naturalHeight;
    loading.outerHTML='<svg id="picture" role="img" tabindex="0" aria-label="'+esc(title||'Archive image')+'. Arrow keys pan, plus and minus zoom, zero fits."><g id="sheet"><image href="'+esc(url)+'" width="'+w+'" height="'+h+'"/></g></svg>';
    readerCamera=archiveCamera($('picture'),$('sheet'),{x:0,y:0,width:w,height:h},()=>null,()=>{},true);
    for(const button of dlg.querySelectorAll('[data-camera]'))button.onclick=()=>readerCamera?.action(button.dataset.camera);
  };
  img.src=url;
}
