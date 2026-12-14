const mapboxToken = "pk.eyJ1Ijoibm9haHZpcmxvbWJpZXIiLCJhIjoiY214bm9taWZiMDF6MDMwc2F0ZHJjNWptOCJ9.lS3gP9bf1rBdQCWNFO4csg";
{
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const files=['world','big5','lakes','rivers','roads_major','cities','clubs'];
const load=document.getElementById('load');
let got=0;
Promise.all(files.map(f=>fetch('data/'+f+'.json').then(r=>{if(!r.ok)throw new Error(f);return r.json()}).then(j=>{load.textContent=`Loading the map… ${++got} of ${files.length}`;return j})))
.then(([world,countries,lakes,rivers,roads,cities,clubs])=>build({world,countries,lakes,rivers,roads,cities,clubs}))
.catch(e=>{load.textContent='The map data could not load ('+e.message+'). Try refreshing.'});

function build(d){
  const map=L.map('map',{minZoom:2,maxZoom:12,zoomControl:false,zoomSnap:1,maxBounds:[[-85,-200],[85,200]],maxBoundsViscosity:1,preferCanvas:true});
  L.control.zoom({position:'bottomright'}).addTo(map);
  map.attributionControl.setPrefix(false).addAttribution('Map data: Natural Earth · Clubs and grounds: Wikipedia, Wikidata · 2026/27');
  const pane=(n,z)=>{const p=map.createPane(n);p.style.zIndex=z;return {pane:n,renderer:L.canvas({pane:n})}};
  // layers join the map only from their zoom level, so nothing hidden is redrawn on every pan and zoom
  const zoomed=[];
  const at=(layer,min,max=99)=>zoomed.push([layer,min,max]);
  L.geoJSON(d.world,{...pane('world',201),style:{color:'#3a3f46',weight:.5,fillColor:'#24282d',fillOpacity:1},interactive:false}).addTo(map);
  L.geoJSON(d.countries,{...pane('countries',202),style:{color:'#ffffff',weight:1.1,opacity:.9,fillColor:'#000000',fillOpacity:1},interactive:false}).addTo(map);
  at(L.geoJSON(d.lakes,{...pane('water',204),style:{color:'#2f80ed',weight:.6,fillColor:'#16406e',fillOpacity:1},interactive:false}),6);
  at(L.geoJSON(d.rivers,{...pane('rivers',205),style:{color:'#2f80ed',weight:1.1,opacity:.75},interactive:false}),8);
  // minor roads are the biggest file: fetched the first time anyone zooms in far enough to see them
  const minor=L.geoJSON(null,{...pane('minor',206),style:{color:'#f5c400',weight:.7,opacity:.55},interactive:false});let minorLoad;
  at(minor,8);
  map.on('zoomend',()=>{if(map.getZoom()>=8&&!minorLoad)minorLoad=fetch('data/roads_minor.json').then(r=>r.json()).then(j=>minor.addData(j)).catch(()=>{minorLoad=null})});
  at(L.geoJSON(d.roads,{...pane('major',207),style:{color:'#f5c400',weight:1.2,opacity:.8},interactive:false}),7);

  // text labels are DOM elements: only those inside the view and allowed at this zoom are kept on the map
  const lp=map.createPane('labels');lp.style.zIndex=640;lp.style.pointerEvents='none';
  const lab=(ll,html,cls)=>L.marker(ll,{pane:'labels',interactive:false,keyboard:false,icon:L.divIcon({className:'',html:`<span class="${cls}">${html}</span>`,iconSize:null})});
  const texts=[];
  // small countries' names wait for a closer zoom so the Europe view doesn't pile them up
  d.countries.features.forEach(f=>{if(!f.properties.lp)return;const bb=L.geoJSON(f).getBounds(),span=Math.max(bb.getNorth()-bb.getSouth(),bb.getEast()-bb.getWest());
    const main=['England','France','Germany','Spain','Italy'].includes(f.properties.n);
    texts.push({ll:f.properties.lp,min:main?3:span>12?4:span>5?5:6,max:7,m:lab(f.properties.lp,esc(f.properties.n),'lbl cn'+(main?'':' sm'))})});
  const cityMin=[4,5,7,8];
  d.cities.forEach(c=>texts.push({ll:[c[1],c[2]],min:cityMin[c[3]]+(c[4]?0:1),max:99,m:lab([c[1],c[2]],'<i></i>'+esc(c[0]),'lbl c'+c[3]+(c[4]?'':' sm'))}));
  d.clubs.forEach(c=>texts.push({ll:[c.y,c.x],min:8,max:99,club:c,m:L.marker([c.y,c.x],{pane:'labels',interactive:false,keyboard:false,icon:L.divIcon({className:'',html:`<span class="code">${esc(c.code)}</span>`,iconSize:null})})}));
  const textLayer=L.layerGroup().addTo(map);

  // clubs: a disc in the club's colours. The UEFA top 30 show from the start; other top flights from country zoom, second tiers closer in
  const p1=pane('clubs',650), off=new Set(), byKey={};
  const clubLayer=L.layerGroup().addTo(map);
  d.clubs.forEach(c=>{
    const key=c.y+','+c.x;(byKey[key]=byKey[key]||[]).push(c);
    c.m=L.circleMarker([c.y,c.x],{...p1,radius:c.b?9:c.k===1?6:4.5,color:c.col[1],weight:c.b?3.5:c.k===1?2.5:2,fillColor:c.col[0],fillOpacity:1});
    c.m.bindTooltip(esc(c.n),{className:'club',direction:'top',offset:[0,-9]});
    c.m.on('click',()=>open(c));
  });
  // big ones drawn last so they sit on top
  const order=[...d.clubs].sort((a,b)=>a.b-b.b||b.k-a.k);

  const refresh=()=>{
    const z=map.getZoom(), view=map.getBounds().pad(.2);
    zoomed.forEach(([l,min,max])=>{const on=z>=min&&z<=max;if(on!==map.hasLayer(l))on?l.addTo(map):l.remove()});
    clubLayer.clearLayers();
    order.forEach(c=>{if(z>=c.v&&!off.has(c.c+' · '+c.l))clubLayer.addLayer(c.m)});
    textLayer.clearLayers();
    texts.forEach(t=>{if(z>=t.min&&z<=t.max&&view.contains(t.ll)&&!(t.club&&(z<t.club.v||off.has(t.club.c+' · '+t.club.l))))textLayer.addLayer(t.m)});
  };
  map.on('zoomend moveend',refresh);

  // info box
  const card=document.getElementById('card'), body=document.getElementById('cbody');
  function open(c,fly){
    const others=byKey[c.y+','+c.x].filter(o=>o!==c), p=c.p;
    const light=/^#(ffffff|ffd200|f5b400|6cabdd|f49ac1|9aa0a6)$/.test(c.col[0]);
    body.innerHTML=`<header style="background:${c.col[0]};border-color:${c.col[1]};color:${light?'#111':'#fff'}"><h2>${esc(c.n)}</h2><p>${esc(c.l)} · ${esc(c.c)}</p></header>
      ${p?`<figure><img alt="${esc(c.g)}"></figure><figcaption>Photo: ${esc(p.by||'Wikimedia Commons')}${p.lic?', '+esc(p.lic):''} · <a href="${esc(p.page)}" target="_blank" rel="noopener">source</a></figcaption>`:''}
      <dl><dt>Ground</dt><dd>${esc(c.g)}</dd><dt>Capacity</dt><dd>${c.cap?c.cap.toLocaleString('en-GB'):'Not available'}</dd><dt>Opened</dt><dd>${c.yr||'Not available'}</dd><dt>Town</dt><dd>${esc(c.t)}</dd></dl>
      ${c.approx?'<p class="note">'+(c.approx===2?'Pinned at the town centre; the ground position isn\'t on file.':'Pin position is approximate.')+'</p>':''}${c.nc?'<p class="note">Club colours aren\'t on file yet.</p>':''}${c.note?'<p class="note">'+esc(c.note)+'</p>':''}
      ${others.length?`<p class="note">Shares this ground with ${others.map(o=>esc(o.n)).join(', ')}.</p>`:''}
      <div class="links"><a href="https://www.google.com/maps/search/?api=1&query=${c.y},${c.x}" target="_blank" rel="noopener">Ground on Google Maps</a><a href="https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(c.n+' football club')}" target="_blank" rel="noopener">Wikipedia</a></div>`;
    // photos are the artifact's own files; fetched as blobs to fit the page's image rules
    if(p){const img=body.querySelector('figure img');fetch(p.f).then(r=>r.ok?r.blob():Promise.reject()).then(b=>{if(img.isConnected)img.src=URL.createObjectURL(b)}).catch(()=>img.closest('figure').remove())}
    card.classList.add('on');card.setAttribute('aria-hidden','false');
    if(fly)map.flyTo([c.y,c.x],Math.max(map.getZoom(),10),{duration:matchMedia('(prefers-reduced-motion:reduce)').matches?0:1.2});
  }
  document.getElementById('x').onclick=()=>{card.classList.remove('on');card.setAttribute('aria-hidden','true')};

  // league toggles, grouped by country
  const legs=document.getElementById('legs'), byC={};
  [...new Set(d.clubs.map(c=>c.c+' · '+c.l))].forEach(k=>{const [c,l]=k.split(' · ');(byC[c]=byC[c]||[]).push([k,l])});
  legs.innerHTML=Object.entries(byC).map(([c,ls])=>`<b>${esc(c)}</b>`+ls.map(([k,l])=>`<button aria-pressed="true" data-l="${esc(k)}">${esc(l)}</button>`).join('')).join('');
  legs.onclick=e=>{const b=e.target.closest('button');if(!b)return;const on=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',on);on?off.delete(b.dataset.l):off.add(b.dataset.l);refresh()};

  // jump to a country: bounds from its shape
  const jump=document.getElementById('jump'), spots=[['World',null],['Europe',L.latLngBounds([[35,-11],[62,32]])]];
  d.countries.features.filter(f=>f.properties.lp).sort((a,b)=>a.properties.n.localeCompare(b.properties.n)).forEach(f=>{
    // largest unit's bounds, so islands far offshore don't zoom the view out
    const n=f.properties.n;spots.push([n,L.geoJSON(f).getBounds()])});
  jump.insertAdjacentHTML('beforeend',spots.map((s,i)=>`<option value="${i}">${esc(s[0])}</option>`).join(''));
  jump.onchange=()=>{const s=spots[jump.value];if(!s)return;s[1]?map.flyToBounds(s[1],{duration:1}):map.flyTo([30,0],2);jump.value=''};

  // open/close the side menu
  const bar=document.getElementById('bar'), tog=document.getElementById('tog');
  const setBar=open=>{bar.classList.toggle('shut',!open);tog.setAttribute('aria-expanded',open);tog.setAttribute('aria-label',open?'Hide menu':'Show menu');tog.textContent=open?'‹':'☰'};
  tog.onclick=()=>setBar(bar.classList.contains('shut'));
  setBar(innerWidth>700);

  // search
  const q=document.getElementById('q'), res=document.getElementById('res');
  const norm=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
  q.oninput=()=>{const t=norm(q.value.trim());
    res.innerHTML=!t?'':d.clubs.map((c,i)=>[c,i]).filter(([c])=>norm(c.n+' '+c.g+' '+c.t+' '+c.code).includes(t)).slice(0,12)
      .map(([c,i])=>`<li><button data-i="${i}"><span class="sw" style="background:${c.col[0]};border-color:${c.col[1]}"></span>${esc(c.n)}<small>${esc(c.c)}</small></button></li>`).join('')};
  res.onclick=e=>{const b=e.target.closest('button');if(!b)return;open(d.clubs[b.dataset.i],true);res.innerHTML='';q.value=''};
  q.onkeydown=e=>{if(e.key==='Enter'){const b=res.querySelector('button');if(b)b.click()}};

  map.fitWorld();
  refresh();
  load.classList.add('done');
}
}
