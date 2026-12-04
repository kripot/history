const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const clock = () => performance.now();
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
if(navigator.onLine) {
  const fonts=document.createElement('link');
  fonts.rel='stylesheet';
  fonts.href='https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600;700&family=PT+Sans:wght@400;700&family=PT+Mono&display=swap';
  document.head.append(fonts);
}

const contentTransitions=new WeakMap();
function reveal(element){
  if(!element || reduced.matches || !element.animate) return;
  element.getAnimations().forEach(animation=>animation.cancel());
  element.animate([{opacity:.25},{opacity:1}],{duration:240,easing:'ease-out'});
}
const cameraTransitions=new WeakMap();
function stopCameraMotion(view){
  const pending=cameraTransitions.get(view);
  if(pending)cancelAnimationFrame(pending.frame);
  cameraTransitions.delete(view);
}
function animateCamera(view,target,paint){
  stopCameraMotion(view);
  if(reduced.matches){Object.assign(view,target);paint();return;}
  const from=Object.fromEntries(Object.keys(target).map(key=>[key,view[key]]));
  const state={target,frame:0},started=clock();cameraTransitions.set(view,state);
  function step(now){
    const progress=reduced.matches?1:clamp((now-started)/260,0,1),eased=1-Math.pow(1-progress,3);
    for(const key of Object.keys(target))view[key]=from[key]+(target[key]-from[key])*eased;
    paint();
    if(progress<1)state.frame=requestAnimationFrame(step);
    else cameraTransitions.delete(view);
  }
  state.frame=requestAnimationFrame(step);
}
async function smoothSwap(element,render,initial=false){
  const previous=contentTransitions.get(element);
  previous?.animations.forEach(animation=>animation.cancel());
  const state={animations:[]};contentTransitions.set(element,state);
  element.style.removeProperty('overflow');
  if(initial || reduced.matches || !element.animate){render();scheduleNavigation();return;}
  const height=element.getBoundingClientRect().height;
  const out=element.animate([{opacity:getComputedStyle(element).opacity},{opacity:0}],{duration:100,fill:'forwards',easing:'ease-out'});
  state.animations.push(out);await out.finished.catch(()=>{});
  if(contentTransitions.get(element)!==state || !element.isConnected)return;
  render();
  if(reduced.matches){out.cancel();contentTransitions.delete(element);scheduleNavigation();return;}
  // Width/height attributes reserve image space before the image is decoded.
  const next=element.getBoundingClientRect().height;
  out.cancel();element.style.overflow='clip';
  const frames=[{opacity:0,height:height+'px'},{opacity:1,height:next+'px'}];
  const incoming=element.animate(frames,{duration:240,easing:'cubic-bezier(.2,.7,.2,1)'});
  state.animations.push(incoming);await incoming.finished.catch(()=>{});
  if(contentTransitions.get(element)===state){element.style.removeProperty('overflow');contentTransitions.delete(element);scheduleNavigation();}
}
reduced.addEventListener('change',()=>{if(reduced.matches)document.getAnimations().forEach(animation=>animation.finish());});

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function escapeHTML(value) {
  const span = document.createElement('span');
  span.textContent = value;
  return span.innerHTML;
}
const projectFields = [
  ['Авторы', PROJECT_META.author],
  ['Группа', PROJECT_META.group],
  ['Научный руководитель', PROJECT_META.supervisor]
];
$('#project-meta').innerHTML = projectFields
  .filter(([, value]) => value.trim())
  .map(([name, value]) => `<dt>${name}</dt><dd>${escapeHTML(value)}</dd>`)
  .join('');
function updateNavigation() {
  const sections = $$('main > [id]');
  const active = [...sections].reverse().find(section => section.getBoundingClientRect().top <= innerHeight * .42) || sections[0];
  const max = document.documentElement.scrollHeight - innerHeight;
  const atEnd = max > 0 && scrollY >= max - 3;
  const hash = '#' + (atEnd ? sections.at(-1) : active).id;
  $$('.mast a, .side a').forEach(link => link.getAttribute('href') === hash ? link.setAttribute('aria-current','location') : link.removeAttribute('aria-current'));
  $('.progress').style.transform = `scaleX(${max > 0 ? clamp(scrollY / max,0,1) : 0})`;
}
let navPending = false;
function scheduleNavigation() {
  if (navPending) return;
  navPending = true;
  requestAnimationFrame(() => { navPending = false; updateNavigation(); });
}
addEventListener('scroll',scheduleNavigation,{passive:true});
addEventListener('resize',scheduleNavigation);
updateNavigation();

function surface(canvas, draw, animated = true) {
  const ctx = canvas.getContext('2d');
  let width = 1, height = 1, visible = true, frame = 0;
  function render(time) {
    frame = 0;
    draw(ctx,width,height,time);
    const moving=typeof animated==='function'?animated():animated;
    if (visible && moving && !reduced.matches && !document.hidden) frame = requestAnimationFrame(render);
  }
  function wake() {
    if (!frame && visible && !document.hidden) frame = requestAnimationFrame(render);
  }
  new ResizeObserver(() => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    width = rect.width;
    height = rect.height;
    const ratio = Math.min(devicePixelRatio,1.6);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(canvas.width / width,0,0,canvas.height / height,0,0);
    wake();
  }).observe(canvas);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); }).observe(canvas);
  document.addEventListener('visibilitychange',wake);
  reduced.addEventListener('change',wake);
  return wake;
}
function polygon(ctx, points, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  points.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
  ctx.closePath();
  ctx.fill();
}
function stroke(ctx, points, color, width = 1) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
  ctx.stroke();
}

function sourceLink(key,label='Об источнике') {
 if(!REFERENCES[key]) return '';
 return '<button type="button" class="source source-button" data-source="'+escapeHTML(key)+'" aria-haspopup="dialog">'+escapeHTML(label.replace(' ↗',''))+'</button>';
}

function photoImage(photo, loading) {
  return '<img src="'+photo.src+'" width="'+photo.width+'" height="'+photo.height+'" alt="'+escapeHTML(photo.title)+'" loading="'+loading+'" decoding="async">';
}
function photoCaption(photo) {
  const key=Object.keys(archivalPhotos).find(key=>archivalPhotos[key]===photo);
  return '<figcaption>'+escapeHTML(photo.title)+'<span class="photo-credit">'+escapeHTML(photo.credit)+'</span><button type="button" class="source source-button" data-photo-source="'+key+'" aria-haspopup="dialog">О фотографии</button></figcaption>';
}
function photoFigure(key, className='', loading='lazy') {
  if(!key) return '';
  const photo=archivalPhotos[key];
  return '<figure class="archive-photo '+className+'"><button type="button" class="photo-open" data-photo="'+key+'" aria-label="Увеличить фотографию: '+escapeHTML(photo.title)+'">'+photoImage(photo,loading)+'</button>'+photoCaption(photo)+'</figure>';
}

const heroLayers=[['pravdaScan','hero-newspaper'],['factory','hero-workers'],['street','hero-main'],['rationScan','hero-ration'],['machineShop','hero-small']];
$('#hero-photo').innerHTML='<div class="hero-layer hero-ghost" aria-hidden="true">'+photoImage(archivalPhotos.cover,'eager')+'</div><div class="hero-layer hero-ghost hero-ghost-last" aria-hidden="true">'+photoImage(archivalPhotos.parade,'eager')+'</div>'+
'<svg class="hero-ribbon" viewBox="0 0 900 600" fill="none" aria-hidden="true"><defs><linearGradient id="ribbon-light" x1="100" y1="0" x2="800" y2="600" gradientUnits="userSpaceOnUse"><stop stop-color="#9e601e"/><stop offset=".26" stop-color="#281c10"/><stop offset=".5" stop-color="#b77a2a"/><stop offset=".7" stop-color="#352413"/><stop offset="1" stop-color="#af7025"/></linearGradient></defs><path d="M20 330C145 190 190 450 370 400S725 90 880 155M40 405C210 235 320 575 530 470S705 250 870 245" stroke="#19150f" stroke-width="62"/><path d="M20 330C145 190 190 450 370 400S725 90 880 155M40 405C210 235 320 575 530 470S705 250 870 245" stroke="url(#ribbon-light)" stroke-width="35"/><path d="M20 330C145 190 190 450 370 400S725 90 880 155M40 405C210 235 320 575 530 470S705 250 870 245" stroke="#17140f" stroke-width="13"/></svg>'+
heroLayers.map(([key,cls])=>'<button type="button" class="hero-layer '+cls+'" data-photo="'+key+'" aria-label="Рассмотреть: '+escapeHTML(archivalPhotos[key].title)+'"><span class="paper-edge">'+photoImage(archivalPhotos[key],'eager')+'</span></button>').join('');
const cover=$('#home'),collage=$('#hero-photo');
let parallaxFrame=0,parallaxX=0,parallaxY=0,targetX=0,targetY=0;
function moveCover(){
  parallaxX+=(targetX-parallaxX)*.085;parallaxY+=(targetY-parallaxY)*.085;
  collage.style.setProperty('--px',parallaxX.toFixed(2)+'px');collage.style.setProperty('--py',parallaxY.toFixed(2)+'px');
  if(Math.abs(targetX-parallaxX)+Math.abs(targetY-parallaxY)>.04)parallaxFrame=requestAnimationFrame(moveCover);
  else parallaxFrame=0;
}
function requestCoverMotion(){if(!parallaxFrame)parallaxFrame=requestAnimationFrame(moveCover);}
cover.addEventListener('pointermove',event=>{
  if(event.pointerType!=='mouse'||reduced.matches)return;
  const r=cover.getBoundingClientRect();targetX=((event.clientX-r.left)/r.width-.5)*34;targetY=((event.clientY-r.top)/r.height-.5)*24;requestCoverMotion();
});
cover.addEventListener('pointerleave',()=>{targetX=targetY=0;requestCoverMotion();});
reduced.addEventListener('change',()=>{if(reduced.matches){cancelAnimationFrame(parallaxFrame);parallaxFrame=0;targetX=targetY=parallaxX=parallaxY=0;collage.style.removeProperty('--px');collage.style.removeProperty('--py');}});
function coverNavigation(){document.body.classList.toggle('at-cover',scrollY<80);}
addEventListener('scroll',coverNavigation,{passive:true});coverNavigation();

$('#archive-photos').innerHTML=['trench','civilDefense','shelter'].map(key=>photoFigure(key)).join('');
$('#poster-photo').innerHTML=photoFigure('posters','poster-photo');

function installTabs(list,panel,items,paint) {
  let selected=-1;
  function select(index,focus=false) {
    if(index===selected){if(focus)list.children[index].focus();return;}
    const initial=selected<0;selected=index;
    const tabs=[...list.children];
    tabs.forEach((tab,i)=>{
      tab.setAttribute('aria-selected',String(i===index));
      tab.tabIndex=i===index?0:-1;
    });
    panel.setAttribute('aria-labelledby',tabs[index].id);
    smoothSwap(panel,()=>paint(items[index]),initial);
    if(focus) tabs[index].focus();
    scheduleNavigation();
  }
  items.forEach((item,index)=>{
    const b=document.createElement('button');
    b.type='button';b.textContent=item.tab;b.id=list.id+'-'+index;
    b.setAttribute('role','tab');b.setAttribute('aria-controls',panel.id);
    b.addEventListener('click',()=>select(index));
    list.append(b);
  });
  list.addEventListener('keydown',event=>{
    const index=[...list.children].indexOf(event.target);
    const last=items.length-1;
    const moves={ArrowLeft:(index+last)%items.length,ArrowRight:(index+1)%items.length,Home:0,End:last};
    if(index<0 || !(event.key in moves)) return;
    event.preventDefault();select(moves[event.key],true);
  });
  panel.tabIndex=0;
  select(0);
}
installTabs($('#timeline-tabs'),$('#timeline-panel'),timeline,item=>{
  const panel=$('#timeline-panel');
  panel.classList.toggle('has-photo',Boolean(item.photo));
  panel.innerHTML=photoFigure(item.photo,'time-photo')+'<div><span class="index">'+item.date+'</span><h3>'+item.title+'</h3><p>'+item.body+'</p>'+sourceLink(item.ref)+(item.ref==='evac'?' '+sourceLink('diaries','Источник дневникового эпизода'):'')+'</div>';
});
function readingFold(title, html) {
  return `<details class="reading-fold"><summary>${escapeHTML(title)}</summary><div class="reading-body">${html}</div></details>`;
}
function hallReading(item) {
  const reading = hallReadings[item.tab];
  if (!reading) return '';

  const paragraphs = reading.parts.map(([title, text, ref]) =>
    `<h4>${escapeHTML(title)}</h4><p>${escapeHTML(text)}</p>${sourceLink(ref)}`
  ).join('');
  const photo = reading.photo ? photoFigure(reading.photo) : '';
  return readingFold(reading.title, paragraphs + photo);
}
function renderHall(item) {
  const section=$('#hall-panel');
  const text=item.body.map(p=>'<p>'+p+'</p>').join('');
  const tools=item.equipment ? '<div class="artefacts" aria-label="Образцы техники">'+equipment.map((e,i)=>'<button type="button" data-equipment="'+i+'">'+e.tab+'</button>').join('')+'</div><div class="tech-note" id="tech-note" aria-live="polite"></div>' : '';
  section.classList.toggle('has-photo',Boolean(item.photo));
  section.innerHTML='<div class="hall-text"><h3>'+item.title+'</h3>'+text+(item.table?breadTable:'')+tools+(item.equipment?'':sourceLink(item.ref))+(item.extra?'　'+sourceLink(item.extra,'Дополнительный источник ↗'):'')+hallReading(item)+'</div>'+photoFigure(item.photo,'hall-photo');
  if (!item.equipment) return;
  const buttons=$$('[data-equipment]');
  let selectedEquipment=-1;
  function pick(i) {
    if(i===selectedEquipment)return;
    const initial=selectedEquipment<0;selectedEquipment=i;
    const e=equipment[i];
    buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)));
    smoothSwap($('#tech-note'),()=>{$('#tech-note').innerHTML='<strong>'+e.name+'</strong><p>'+e.info+'</p>'+sourceLink(e.ref);},initial);
    let slot=section.querySelector('.equipment-photo');
    if(!slot){slot=document.createElement('div');slot.className='equipment-photo';section.append(slot);}
    section.classList.add('has-photo');
    smoothSwap(slot,()=>{slot.innerHTML=photoFigure(e.photo,'hall-photo');},initial);
  }
  buttons.forEach((b,i)=>b.addEventListener('click',()=>pick(i)));
  pick(0);
}
installTabs($('#hall-tabs'),$('#hall-panel'),halls,renderHall);
function contribution(i){const [title,text,ref]=contributions[i];return '<section class="contribution"><h4>'+escapeHTML(title)+'</h4><p>'+escapeHTML(text)+'</p>'+sourceLink(ref)+'</section>';}
$('#people-grid').innerHTML=people.map((person,i)=>'<article class="person">'+photoFigure(person.photo,'person-photo')+'<div><span class="index">'+person.role+'</span><div class="person-heading"><h3>'+person.name+'</h3><button type="button" class="bio-button" data-biography="'+i+'" aria-haspopup="dialog">'+(i===3?'История':'Биография')+'</button></div><p>'+person.body+'</p>'+sourceLink(person.ref)+'</div></article>').join('');
document.addEventListener('click',event=>{
  const trigger=event.target.closest('[data-biography]');if(!trigger)return;
  const i=Number(trigger.dataset.biography),bio=biographies[i];
  openExhibit(bio.name,'<div class="bio-content">'+photoImage(archivalPhotos[people[i].photo],'eager')+'<div><span class="index">'+bio.years+'</span>'+bio.paragraphs.map(p=>'<p>'+p+'</p>').join('')+sourceLink('bio'+i)+(bio.extra?'<p>'+sourceLink('bioExtra'+i,'Дополнительный источник')+'</p>':'')+contribution(i)+'</div></div>',trigger);
});

function drawBibliography(){
 const seen=new Set();
 $('#bibliography').innerHTML=Object.entries(REFERENCES).filter(([,r])=>{const url=r[1].replace(/\/$/,'');if(seen.has(url))return false;seen.add(url);return true;}).map(([key,[label]])=>'<li>'+escapeHTML(label)+' '+sourceLink(key)+'</li>').join('');
 $('#photo-bibliography').innerHTML='<details><summary>Фотографии и документы — сведения о происхождении</summary><ol class="bibliography">'+Object.entries(archivalPhotos).map(([key,p])=>'<li>'+escapeHTML(p.title)+'. '+escapeHTML(p.provenance||p.credit)+' <button type="button" class="source source-button" data-photo-source="'+key+'" aria-haspopup="dialog">Подробнее</button></li>').join('')+'</ol></details>';
}
const lightbox=$('#lightbox');
let openedBy=null;
function openExhibit(title,html,trigger) {
  openedBy=trigger;
  $('#dialog-title').textContent=title;
  $('#dialog-body').innerHTML=html;
  lightbox.showModal();
  lightbox.scrollTop=0;
  reveal(lightbox);
}
document.addEventListener('click',event=>{
  const trigger=event.target.closest('button[data-photo]');
  if(!trigger) return;
  const photo=archivalPhotos[trigger.dataset.photo];
  openExhibit('Архивная фотография','<figure class="archive-photo photo-detail">'+photoImage(photo,'eager')+photoCaption(photo)+'</figure>',trigger);
});
let closingDialog=false;
async function closeExhibit(){
  if(closingDialog || !lightbox.open)return;
  closingDialog=true;
  if(!reduced.matches && lightbox.animate){
    lightbox.getAnimations().forEach(a=>a.cancel());
    await lightbox.animate([{opacity:1},{opacity:0}],{duration:140,easing:'ease-in'}).finished.catch(()=>{});
  }
  lightbox.close();closingDialog=false;
}
lightbox.querySelector('form').addEventListener('submit',event=>{event.preventDefault();closeExhibit();});
lightbox.addEventListener('cancel',event=>{event.preventDefault();closeExhibit();});
lightbox.addEventListener('close',()=>{if(openedBy?.isConnected) openedBy.focus();});
lightbox.addEventListener('click',event=>{
  if(event.target!==lightbox) return;
  const {left,right,top,bottom}=lightbox.getBoundingClientRect();
  if(event.clientX<left || event.clientX>right || event.clientY<top || event.clientY>bottom) closeExhibit();
});
function documentReading(item){const [title,observe,limit]=documentReadings[item.ref];return '<section class="document-reading"><h4>'+escapeHTML(title)+'</h4><p>'+escapeHTML(observe)+'</p><h4>О чём говорит источник</h4><p>'+escapeHTML(limit)+'</p></section>';}
function openDocument(item,trigger) {
  const photo=archivalPhotos[item.photo];
  openExhibit(item.title,'<div class="scan-view"><div class="scan-viewport" id="scan-viewport" tabindex="0" aria-label="Скан документа"><img id="scan-image" src="'+photo.src+'" width="'+photo.width+'" height="'+photo.height+'" alt="'+escapeHTML(photo.title)+'"></div><button type="button" class="scan-zoom" id="scan-zoom" aria-pressed="false">Приблизить</button></div><div class="doc-details"><span class="micro">'+item.date+'</span><h3>'+item.title+'</h3><p>'+item.note+'</p><p class="scan-credit">'+escapeHTML(photo.credit)+'</p>'+sourceLink(item.ref,'Архивная публикация ↗')+documentReading(item)+'</div>',trigger);
  $('#scan-zoom').addEventListener('click',event=>{
    const viewport=$('#scan-viewport'),zoom=event.currentTarget.getAttribute('aria-pressed')!=='true';
    event.currentTarget.setAttribute('aria-pressed',String(zoom));
    event.currentTarget.textContent=zoom?'Обычный размер':'Приблизить';
    viewport.classList.toggle('is-zoom',zoom);
    if(!zoom) viewport.scrollTo({top:0,left:0,behavior:reduced.matches?'instant':'smooth'});
  });
}
const archiveGrid=$('#archive-grid');
archiveGrid.innerHTML='';
archive.forEach(item=>{
  const b=document.createElement('button');
  b.type='button';b.className='archive-card';
  b.innerHTML=photoImage(archivalPhotos[item.photo],'lazy')+'<small>'+item.date+'</small><strong>'+item.title+'</strong><span>Рассмотреть оригинал ↗</span>';
  b.addEventListener('click',()=>openDocument(item,b));
  archiveGrid.append(b);
});
archiveGrid.insertAdjacentHTML('afterend','<section class="diary-records" aria-labelledby="diary-title"><h3 id="diary-title">Из дневников москвичей</h3><div class="diary-grid"><article><h4>Николай Сырейщиков</h4><p class="micro">15 октября 1941</p><blockquote>«Всякое освещение в Москве было погашено; но уличное движение не остановилось».</blockquote><p>Запись о светомаскировке и жизни города.</p>'+sourceLink('diaries','Публикация дневника ↗')+'</article><article><h4>Пётр Миллер</h4><p class="micro">14 октября 1941</p><blockquote>«Разрушения есть: пока видел и слышал в районе П. К. и О.»</blockquote><p>П. К. и О. — Парк культуры и отдыха. Автор отделяет то, что видел сам, от сообщений знакомых.</p>'+sourceLink('diaries','Публикация дневника ↗')+'</article></div></section>');

const AudioEngine=window.AudioContext || window.webkitAudioContext;
let soundEnabled=false, audio=null, master=null, analyser=null, wind=null, beatTimer=0, mode='off';
const soundButton=$('#sound');
function audioSetup() {
  if(audio || !AudioEngine) return;
  audio=new AudioEngine();
  master=audio.createGain(); master.gain.value=0.65;
  analyser=audio.createAnalyser();analyser.fftSize=256;analyser.smoothingTimeConstant=.78;
  master.connect(analyser);analyser.connect(audio.destination);
}
function noise(seconds,type,gain) {
  const length=Math.max(1,Math.floor(audio.sampleRate*seconds));
  const buffer=audio.createBuffer(1,length,audio.sampleRate),samples=buffer.getChannelData(0);
  let smoothed=0;
  for(let i=0;i<length;i++){
    const n=Math.random()*2-1;smoothed=(smoothed+n*.043)/1.043;
    samples[i]=type==='wind'?smoothed*3.5:n*.65+smoothed*.35;
  }
  const item=audio.createBufferSource();item.buffer=buffer;
  const filter=audio.createBiquadFilter();
  filter.type=type==='wind'?'lowpass':'bandpass';
  filter.frequency.value=type==='wind'?235:1250;filter.Q.value=.36;
  const level=audio.createGain();level.gain.value=gain;
  item.connect(filter).connect(level).connect(master);
  return {item,level};
}
function changeWind(needed) {
  if(!audio) return;
  if(!needed && wind){
    wind.level.gain.setTargetAtTime(.0001,audio.currentTime,.1);
    wind.item.stop(audio.currentTime+.42);wind=null;
  } else if(needed && !wind) {
    wind=noise(4.2,'wind',.0001);
    wind.item.loop=true;wind.item.start();
    wind.level.gain.setTargetAtTime(.053,audio.currentTime,.34);
  }
}
function tone(when,frequency,level,decay,type='sine'){
  if(!audio || !soundEnabled) return;
  const osc=audio.createOscillator(),gain=audio.createGain();
  osc.type=type;osc.frequency.setValueAtTime(frequency,when);
  osc.frequency.exponentialRampToValueAtTime(frequency*.73,when+decay);
  gain.gain.setValueAtTime(.0001,when);gain.gain.exponentialRampToValueAtTime(level,when+.003);
  gain.gain.exponentialRampToValueAtTime(.0001,when+decay);
  osc.connect(gain).connect(master);osc.start(when);osc.stop(when+decay+.01);
}
function tuningNoise(){
  if(!audio || !soundEnabled) return;
  const {item,level}=noise(.18,'radio',.038);const now=audio.currentTime;
  level.gain.exponentialRampToValueAtTime(.0001,now+.175);item.start(now);
}
function stopMetronome(){
  if(beatTimer){clearInterval(beatTimer);beatTimer=0;}
}
function startMetronome(){
  stopMetronome();
  if(!audio || !soundEnabled) return;
  let at=audio.currentTime+.035,beat=0;
  function schedule(){
    while(at<audio.currentTime+.13){
      if(at>=audio.currentTime-.01) {
        const when=Math.max(at,audio.currentTime);
        tone(when,beat%2?680:990,.112,.055,'triangle');
        tone(when,beat%2?285:380,.043,.037);
      }
      beat++;at+=1;
    }
  }
  schedule();beatTimer=setInterval(schedule,55);
}
function applySound(enabled) {
  if(enabled) audioSetup();
  soundEnabled=enabled;
  soundButton.setAttribute('aria-pressed',String(enabled));
  soundButton.querySelector('span').textContent=enabled?'Звук вкл.':'Звук выкл.';
  if(audio) {
    if(enabled) audio.resume().catch(()=>{});
    master.gain.setTargetAtTime(enabled ? .65 : 0,audio.currentTime,.028);
    changeWind(enabled && mode==='off' && !radioQuiet);
  }
  if(!enabled) {
    stopMetronome();stopSpeech();
    if(mode!=='off') setMode('off');
  }
}
soundButton.addEventListener('click',()=>{radioQuiet=false;applySound(!soundEnabled);});

document.addEventListener('click',event=>{
  if(!soundEnabled || !audio || mode!=='off' || !event.target.closest('[role="tab"], .pin, .archive-card, #poster-prev, #poster-next')) return;
  tone(audio.currentTime,430,.028,.07,'triangle');
});
const tuner=$('#broadcast'),radioStatus=$('#radio-status');
const radioKnob=$('#radio-knob'),radioGrille=$('#radio-grille'),radioCabinet=$('#radio-cabinet');
let speech=null, radioQuiet=false;
const spectrum=new Uint8Array(128);
tuner.innerHTML=broadcasts.map((b,i)=>'<option value="'+i+'">'+b.date+'</option>').join('');
function chosenBroadcast(){return broadcasts[Number(tuner.value)];}
function drawBroadcast(){
  const b=chosenBroadcast();
  const index=Number(tuner.value);
  radioKnob.style.setProperty('--dial-angle',(-110+index*110)+'deg');
  radioKnob.setAttribute('aria-valuenow',String(index+1));
  radioKnob.setAttribute('aria-valuetext',b.date);
  $('#knob-date').textContent=b.date;
  smoothSwap($('#radio-text'),()=>{$('#radio-text').innerHTML='<span class="index">'+b.label+' · '+b.date+'</span>'+(b.summary?'<div id="radio-quote" class="broadcast-summary">'+escapeHTML(b.quote)+'</div>':'<blockquote id="radio-quote">«'+escapeHTML(b.quote)+'»</blockquote>')+'<p>'+b.context+'</p>'+sourceLink(b.ref,'Публикация сводки ↗');},!$('#radio-text').children.length);
}
function stopSpeech(){
  const previous=speech;speech=null;
  if(previous){previous.pause();previous.currentTime=0;}
}
function speakBroadcast(){
  const recording=new Audio(broadcastRecordings[Number(tuner.value)]);
  recording.volume=.85;
  function finished(label){
    if(speech!==recording)return;
    speech=null;radioStatus.textContent=label;
  }
  recording.onended=()=>finished('Чтение завершено');
  recording.onerror=()=>finished('Не удалось воспроизвести запись. Текст сводки доступен выше.');
  speech=recording;
  radioStatus.textContent='Подготовка записи…';
  recording.play().then(()=>{if(speech===recording)radioStatus.textContent='Идёт чтение сводки';}).catch(()=>finished('Нажмите «Слушать сводку», чтобы начать воспроизведение.'));
}
function setMode(next){
  stopMetronome();stopSpeech();drawBroadcast();
  mode=next;radioQuiet=mode==='off';
  $$('#radio-controls button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
  if(mode==='off'){
    changeWind(false);radioStatus.textContent='Выключено';wakeRadio();return;
  }
  applySound(true);changeWind(false);tuningNoise();
  if(mode==='beat'){
    startMetronome();radioStatus.textContent=audio?'Метроном · 60 уд/мин':'Звук недоступен в этом браузере';
  } else speakBroadcast();
  wakeRadio();
}
$$('#radio-controls button').forEach(button=>button.addEventListener('click',()=>setMode(button.dataset.mode)));
$('#radio-play').addEventListener('click',()=>setMode('speech'));
tuner.addEventListener('change',()=>{
  if(mode==='speech') setMode('speech');
  else {drawBroadcast();tuningNoise();wakeRadio();}
});
function tuneTo(index){
  const next=String(clamp(index,0,broadcasts.length-1));
  if(tuner.value===next) return;
  tuner.value=next;
  tuner.dispatchEvent(new Event('change'));
}
let tuningDrag=null;
radioKnob.addEventListener('pointerdown',event=>{
  if(!event.isPrimary || event.button!==0) return;
  radioKnob.focus({preventScroll:true});
  radioKnob.setPointerCapture(event.pointerId);
  tuningDrag={id:event.pointerId,x:event.clientX,y:event.clientY,value:Number(tuner.value),moved:false};
});
radioKnob.addEventListener('pointermove',event=>{
  if(tuningDrag?.id!==event.pointerId) return;
  const dx=event.clientX-tuningDrag.x,dy=tuningDrag.y-event.clientY;
  const delta=Math.abs(dx)>=Math.abs(dy)?dx:dy;
  if(Math.abs(delta)>5) tuningDrag.moved=true;
  tuneTo(tuningDrag.value+Math.sign(delta)*Math.floor((Math.abs(delta)+18)/36));
});
radioKnob.addEventListener('pointerup',event=>{
  if(tuningDrag?.id!==event.pointerId) return;
  if(!tuningDrag.moved) tuneTo((tuningDrag.value+1)%broadcasts.length);
  tuningDrag=null;
});
radioKnob.addEventListener('lostpointercapture',()=>{tuningDrag=null;});
radioKnob.addEventListener('keydown',event=>{
  const index=Number(tuner.value);
  const keys={ArrowRight:index+1,ArrowUp:index+1,ArrowLeft:index-1,ArrowDown:index-1,Home:0,End:broadcasts.length-1};
  if(!(event.key in keys)) return;
  event.preventDefault();tuneTo(keys[event.key]);
});
const radioRest=radioCabinet.parentElement;
radioRest.addEventListener('pointermove',event=>{
  if(event.pointerType!=='mouse' || reduced.matches || tuningDrag) return;
  const r=radioRest.getBoundingClientRect();
  radioCabinet.style.setProperty('--radio-x',(4-(event.clientY-r.top-r.height/2)/r.height*6)+'deg');
  radioCabinet.style.setProperty('--radio-y',(-6+(event.clientX-r.left-r.width/2)/r.width*8)+'deg');
});
radioRest.addEventListener('pointerleave',()=>{
  radioCabinet.style.removeProperty('--radio-x');radioCabinet.style.removeProperty('--radio-y');
});
drawBroadcast();
const wakeRadio=surface($('#radio-dial'),(ctx,w,h,now)=>{
  ctx.fillStyle='#161914';ctx.fillRect(0,0,w,h);
  const spacing=w/34,baseline=h*.81;
  for(let i=0;i<35;i++){
    stroke(ctx,[[i*spacing,0],[i*spacing,h]],'#b8a3652c',1);
    stroke(ctx,[[i*spacing,baseline],[i*spacing,baseline+(i%5===0?11:5)]],'#bda56e',1);
  }
  for(let i=1;i<6;i++) stroke(ctx,[[0,i*h/6],[w,i*h/6]],'#ab9d6522',1);
  if(analyser && soundEnabled) analyser.getByteFrequencyData(spectrum);
  else spectrum.fill(0);
  const t=reduced.matches?0:now/1000;
  const peak=spectrum.subarray(0,35).reduce((highest,value)=>Math.max(highest,value),0)/255;
  radioGrille.style.setProperty('--radio-signal',speech ? .64+Math.sin(t*7)*.21 : peak);
  for(let i=0;i<35;i++){
    const idle=mode==='speech'&&speech?7+3*Math.sin(t*8+i*.73):0;
    const amplitude=2+Math.max(idle,spectrum[i]/255*h*.72);
    ctx.fillStyle='rgba(214,173,96,'+(.42+(i%7)*.063)+')';
    ctx.fillRect(i*spacing+1,baseline-amplitude,Math.max(1,spacing-3),amplitude);
  }
  const marker=w*(.2+Number(tuner.value)*.3);
  stroke(ctx,[[marker,h*.12],[marker,h*.83]],'#d49164',1);
  ctx.fillStyle='#e1c78c';ctx.fillRect(marker-3,h*.12,6,2);
});

const filmVideo=$('#film-video');
filmVideo.poster=archivalPhotos.filmPoster.src;
$('#film-links').innerHTML=sourceLink('filmHomefront', 'Источник: Росархив / РГАКФД') +
  '<br>' + sourceLink('filmMosfilm', 'О фильме на сайте «Мосфильма»');
filmVideo.addEventListener('error',()=>{
  $('#film-status').textContent='Не удалось открыть видео. Архивная публикация доступна по ссылке на источник.';
});
filmVideo.addEventListener('loadedmetadata',()=>{$('#film-status').textContent='';});
document.addEventListener('visibilitychange',()=>{if(document.hidden) filmVideo.pause();});
new IntersectionObserver(([entry])=>{if(!entry.isIntersecting) filmVideo.pause();}).observe(filmVideo);

const detailTransitions=new WeakMap();
document.addEventListener('click',event=>{
  const summary=event.target.closest('summary');if(!summary || reduced.matches)return;
  const details=summary.parentElement;if(details.tagName!=='DETAILS')return;
  event.preventDefault();
  const previous=detailTransitions.get(details),opening=previous?!previous.opening:!details.open;
  const start=details.getBoundingClientRect().height;previous?.animation.cancel();
  details.open=true;details.style.overflow='clip';
  const end=opening?details.getBoundingClientRect().height:summary.getBoundingClientRect().height;
  const animation=details.animate([{height:start+'px'},{height:end+'px'}],{duration:220,easing:'ease-in-out'});
  const state={opening,animation};detailTransitions.set(details,state);
  animation.finished.then(()=>{if(detailTransitions.get(details)!==state)return;details.open=opening;details.style.removeProperty('overflow');detailTransitions.delete(details);scheduleNavigation();}).catch(()=>{});
});

drawBibliography();
scheduleNavigation();

const sourceDialog=$('#source-dialog');
document.addEventListener('click',event=>{
 const trigger=event.target.closest('[data-source],[data-photo-source]');if(!trigger)return;
 let title,citation,url,note;
 if(trigger.hasAttribute('data-photo-source')){
  const key=trigger.dataset.photoSource,p=archivalPhotos[key];if(!p)return;
  title=p.title;citation=p.provenance||p.credit;url=p.source||photoPublications[key];
  note=url?('Сведения относятся к изображению. Источники исторического рассказа указаны отдельно.'+(['firewood','evacuation','street','patrol','meeting','december','balloon','trench','posters','machineShop','factory','ppsh','milk','mpvo'].includes(key)?' Ссылка ведёт на публикацию или подборку, содержащую снимок.':'')):'В подписи указано происхождение снимка. Точная ссылка на его отдельную каталожную запись пока не установлена.';
 }else{
  const key=trigger.dataset.source,r=REFERENCES[key];if(!r)return;
  title='Об источнике';citation=r[0];url=r[1];note=sourceNotes[key]||'';
 }
 $('#source-title').textContent=title;
 $('#source-body').innerHTML='<p>'+escapeHTML(citation)+'</p>'+(note?'<p>'+escapeHTML(note)+'</p>':'')+(url?'<a class="source" href="'+escapeHTML(url)+'" target="_blank" rel="noopener noreferrer">Открыть публикацию ↗</a>':'');
 sourceDialog.showModal();sourceDialog.scrollTop=0;reveal(sourceDialog);
});
sourceDialog.addEventListener('click',event=>{if(event.target===sourceDialog){const r=sourceDialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)sourceDialog.close();}});

$('#season-grid').innerHTML=seasons.map(([title,text,ref])=>readingFold(title,'<p>'+escapeHTML(text)+'</p>'+sourceLink(ref))).join('');
$('#poster-reading-source').innerHTML=sourceLink('tass','О мастерской и технике плаката');
$('#synthesis-industry-source').innerHTML=sourceLink('zil');
$('#synthesis-care-source').innerHTML=sourceLink('aprilArchive');
$('#synthesis-diary-source').innerHTML=sourceLink('diaries')+' '+sourceLink('diaryTwo','Ноябрьские записи');
