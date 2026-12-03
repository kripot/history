function cityRoof(ctx,x,y,w,h,layer,seed) {
  const colors = [
    ['#3a444a','#49545a','#687578','#39444b'],
    ['#263039','#39434b','#809096','#313941'],
    ['#171f27','#28323b','#899296','#242930']
  ][layer];
  const ridge = y - h * .28;
  const offset = w * .28;
  polygon(ctx,[[x,y],[x+w,y],[x+w,y+h],[x,y+h]],colors[0]);
  polygon(ctx,[[x+w,y],[x+w+offset,y-offset*.54],[x+w+offset,y+h-offset*.54],[x+w,y+h]],colors[3]);
  polygon(ctx,[[x-3,y+1],[x+w+2,y+1],[x+w+offset,ridge],[x+offset,ridge]],colors[2]);
  polygon(ctx,[[x-3,y+4],[x+w,y+4],[x+w+offset,ridge+2],[x+offset,ridge+2]],colors[1]);
  if (seed > .39) {
    ctx.fillStyle = colors[0]; ctx.fillRect(x+w*.73,ridge-h*.18,w*.075,h*.23);
    ctx.fillStyle = colors[2]; ctx.fillRect(x+w*.72,ridge-h*.18,w*.1,2);
  }
  const cols = Math.max(2,Math.floor(w/17));
  for (let row=0;row<2;row++) for (let i=0;i<cols;i++) {
    const wx=x+(i+.55)*w/(cols+.2), wy=y+h*(.22+row*.35), ww=w/(cols*2.5);
    ctx.fillStyle = (i*13+row*7+Math.floor(seed*131))%13===0 ? '#b39169' : '#10151bb8';
    ctx.fillRect(wx,wy,ww,h*.12);
    stroke(ctx,[[wx,wy+h*.12],[wx+ww,wy+h*.12]],'#9ca5a72b',1);
  }
}
function cityTower(ctx,x,y,w,h) {
  polygon(ctx,[[x-w*.45,y],[x+w*.45,y],[x+w*.45,y-h*.57],[x-w*.45,y-h*.57]],'#283038');
  polygon(ctx,[[x-w*.47,y-h*.56],[x,y-h],[x+w*.47,y-h*.56]],'#19242b');
  polygon(ctx,[[x,y-h],[x+w*.47,y-h*.56],[x+w*.16,y-h*.56]],'#697a7e');
  ctx.fillStyle='#8b9b9c';ctx.fillRect(x-w*.52,y-h*.55,w*1.04,2);
  ctx.fillStyle='#100f14';ctx.fillRect(x-w*.13,y-h*.51,w*.26,h*.19);
  ctx.beginPath();ctx.arc(x,y-h*.31,w*.16,0,Math.PI*2);ctx.strokeStyle='#ad946a';ctx.lineWidth=1.4;ctx.stroke();
  stroke(ctx,[[x,y-h*.31],[x,y-h*.36],[x+w*.06,y-h*.31]],'#c5a059',1);
  stroke(ctx,[[x,y-h],[x,y-h*1.071]],'#86969d',1.2);
  const star = Array.from({length:10},(_,i) => {
    const a=-Math.PI/2+i*Math.PI/5, r=w*(i%2 ? .05 : .122);
    return [x+Math.cos(a)*r,y-h*1.075+Math.sin(a)*r];
  });
  polygon(ctx,star,'#8f493e');
}
function streetObstacle(ctx,x,y,s) {
  ctx.save();ctx.translate(x,y);ctx.scale(s,s);
  stroke(ctx,[[-34,11],[40,11]],'#080b1088',6);
  for (const [x1,y1,x2,y2] of [[-32,3,31,-17],[-28,-27,22,15],[6,-36,-5,15]]) {
    stroke(ctx,[[x1,y1],[x2,y2]],'#10151b',7);
    stroke(ctx,[[x1,y1-3],[x2,y2-3]],'#829094',1.6);
  }
  ctx.restore();
}

const mapViewport=$('#map-viewport');
const flatMapCanvas=$('#map-flat');
const terrainCanvas=$('#map-3d');
const mapImage=new Image();
const mapCamera={tilted:true,zoom:1,panX:0,panY:0};
const mapZoomMax=4.5;
const terrainExaggeration=8;
const heightOrigin=155;
let terrainRenderer=null,mapFrame=0,mapDrag=null;
const mapAnchors=[];

function terrainHeight(metres) {
  return (metres-heightOrigin)*terrainExaggeration/historicalMap.widthMetres;
}
function mapCoordinates(place) {
  const {west,east,north,south}=historicalMap;
  return [(place.lon-west)/(east-west),(north-place.lat)/(north-south)];
}
function sampleTerrain(u,v) {
  const {columns,rows,heights}=historicalMap;
  const x=u*(columns-1),y=v*(rows-1);
  const c=Math.min(columns-2,Math.floor(x)),r=Math.min(rows-2,Math.floor(y));
  const i=r*columns+c;
  const fx=x-c,fy=y-r;
  const [a,b,d,e]=[heights[i],heights[i+1],heights[i+columns],heights[i+columns+1]];
  return fx+fy<=1 ? a+(b-a)*fx+(d-a)*fy : e+(d-e)*(1-fx)+(b-e)*(1-fy);
}

function createTerrainRenderer() {
  const gl=terrainCanvas.getContext('webgl',{alpha:true,antialias:true});
  if(!gl) return null;
  const vertexSource=[
    'attribute vec4 point;',
    'uniform vec2 viewport, center;',
    'uniform float ratio, scale, tiltCos, tiltSin, perspective;',
    'varying vec2 uv;',
    'varying float shade;',
    'void main() {',
    '  float y=(0.5-point.y)*ratio;',
    '  float depth=y*tiltSin-point.z*tiltCos;',
    '  float w=1.0+depth*perspective;',
    '  vec2 position=vec2(point.x-0.5, y*tiltCos+point.z*tiltSin);',
    '  gl_Position=vec4((center*w+position*scale)*2.0/viewport, depth*0.55, w);',
    '  uv=point.xy;',
    '  shade=point.w;',
    '}'
  ].join('\n');
  const fragmentSource=[
    'precision mediump float;',
    'uniform sampler2D plan;',
    'varying vec2 uv;',
    'varying float shade;',
    'void main() {',
    '  vec3 color=texture2D(plan,uv).rgb;',
    '  vec3 edge=mix(vec3(0.13,0.12,0.10),color,0.22);',
    '  gl_FragColor=vec4(shade < 0.0 ? edge : color*shade,1.0);',
    '}'
  ].join('\n');
  function compile(type,source) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const program=gl.createProgram();
  gl.attachShader(program,compile(gl.VERTEX_SHADER,vertexSource));
  gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragmentSource));
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);

  const {columns,rows,heights,ratio,widthMetres,heightMetres}=historicalMap;
  const vertices=[],indices=[];
  const point=(column,row)=>heights[row*columns+column];
  for(let row=0;row<rows;row++) {
    for(let column=0;column<columns;column++) {
      const dx=(point(Math.min(columns-1,column+1),row)-point(Math.max(0,column-1),row))/(2*widthMetres/(columns-1));
      const dy=(point(column,Math.min(rows-1,row+1))-point(column,Math.max(0,row-1)))/(2*heightMetres/(rows-1));
      const shade=clamp(.99+(-dx*.85+dy*.57)*2.3,.80,1.10);
      vertices.push(column/(columns-1),row/(rows-1),terrainHeight(point(column,row)),shade);
      if(column===columns-1 || row===rows-1) continue;
      const i=row*columns+column;
      indices.push(i,i+columns,i+1,i+1,i+columns,i+columns+1);
    }
  }
  const bottom=Math.min(...heights);
  const base=terrainHeight(bottom)-.015;
  function addEdge(length,columnAt,rowAt) {
    const start=vertices.length/4;
    for(let i=0;i<length;i++) {
      const column=columnAt(i),row=rowAt(i);
      const u=column/(columns-1),v=row/(rows-1);
      vertices.push(u,v,terrainHeight(point(column,row)),-1,u,v,base,-1);
      if(i===length-1) continue;
      const j=start+i*2;
      indices.push(j,j+1,j+2,j+2,j+1,j+3);
    }
  }
  addEdge(columns,i=>i,()=>0);
  addEdge(columns,i=>i,()=>rows-1);
  addEdge(rows,()=>0,i=>i);
  addEdge(rows,()=>columns-1,i=>i);

  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW);
  const attribute=gl.getAttribLocation(program,'point');
  gl.enableVertexAttribArray(attribute);
  gl.vertexAttribPointer(attribute,4,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  if(mapImage.naturalWidth<=gl.getParameter(gl.MAX_TEXTURE_SIZE) && mapImage.naturalHeight<=gl.getParameter(gl.MAX_TEXTURE_SIZE)) {
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,mapImage);
  } else {
    const texture=document.createElement('canvas');
    const scale=gl.getParameter(gl.MAX_TEXTURE_SIZE)/Math.max(mapImage.naturalWidth,mapImage.naturalHeight);
    texture.width=Math.floor(mapImage.naturalWidth*scale);texture.height=Math.floor(mapImage.naturalHeight*scale);
    texture.getContext('2d').drawImage(mapImage,0,0,texture.width,texture.height);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,texture);
  }
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.enable(gl.DEPTH_TEST);
  if(gl.getError()!==gl.NO_ERROR) return null;

  const uniform=Object.fromEntries(['viewport','center','ratio','scale','tiltCos','tiltSin','perspective']
    .map(name=>[name,gl.getUniformLocation(program,name)]));
  gl.uniform1f(uniform.ratio,ratio);
  return (view)=>{
    gl.viewport(0,0,terrainCanvas.width,terrainCanvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(uniform.viewport,view.width,view.height);
    gl.uniform2f(uniform.center,view.x-view.width/2,view.height/2-view.y);
    gl.uniform1f(uniform.scale,view.scale);
    gl.uniform1f(uniform.tiltCos,view.cos);
    gl.uniform1f(uniform.tiltSin,view.sin);
    gl.uniform1f(uniform.perspective,view.perspective);
    gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
  };
}

function mapView(width,height,relief) {
  const angle=mapCamera.tilted ? Math.PI/4.5 : 0;
  const cos=Math.cos(angle),sin=Math.sin(angle);
  const perspective=relief ? .35 : 0;
  const ratio=historicalMap.ratio;
  const margin=width<480 ? 15 : 30;
  const horizontal=(width-margin*2)*(1-.55*ratio*sin*perspective);
  const vertical=(height-95)/(ratio*cos+.13*sin);
  const scale=Math.min(horizontal,vertical)*mapCamera.zoom;
  return {width,height,scale,cos,sin,perspective,relief,
    x:width*.5+mapCamera.panX,y:height*.5-5+mapCamera.panY};
}
function projectMapPoint(view,u,v,height) {
  const y=(.5-v)*historicalMap.ratio;
  const z=view.relief ? terrainHeight(height) : 0;
  const w=1+(y*view.sin-z*view.cos)*view.perspective;
  return [view.x+(u-.5)*view.scale/w,view.y-(y*view.cos+z*view.sin)*view.scale/w];
}
function sizeMapCanvas(canvas,view) {
  const scale=Math.min(devicePixelRatio,2);
  const width=Math.round(view.width*scale),height=Math.round(view.height*scale);
  if(canvas.width!==width || canvas.height!==height) {
    canvas.width=width;canvas.height=height;
  }
}
function drawFlatPlan(view) {
  const canvas=flatMapCanvas;
  const ctx=canvas.getContext('2d');
  ctx.setTransform(canvas.width/view.width,0,0,canvas.height/view.height,0,0);
  ctx.clearRect(0,0,view.width,view.height);
  const width=view.scale,height=width*historicalMap.ratio*view.cos;
  const left=view.x-width/2,top=view.y-height/2;
  if(view.sin) {
    ctx.fillStyle='#594d3a';
    ctx.fillRect(left,top,width,height+view.sin*11);
  }
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(mapImage,left,top,width,height);
}
function positionHistoricalPins(view) {
  for(const anchor of mapAnchors) {
    const [x,y]=projectMapPoint(view,anchor.u,anchor.v,anchor.height);
    const fx=x+anchor.offsetX,fy=y+anchor.offsetY;
    anchor.element.style.left=x+'px';
    anchor.element.style.top=y+'px';
    anchor.element.hidden=fx<18 || fx>view.width-18 || fy<38 || fy>view.height-55;
  }
}
function renderHistoricalMap() {
  mapFrame=0;
  const width=mapViewport.clientWidth,height=mapViewport.clientHeight;
  if(!mapImage.naturalWidth || !width || !height) return;
  const relief=Boolean(mapCamera.tilted && terrainRenderer);
  const view=mapView(width,height,relief);
  const canvas=relief ? terrainCanvas : flatMapCanvas;
  sizeMapCanvas(canvas,view);
  if(relief) terrainRenderer(view);
  else drawFlatPlan(view);
  terrainCanvas.hidden=!relief;flatMapCanvas.hidden=relief;
  mapViewport.dataset.renderer=relief ? 'webgl' : 'canvas';
  positionHistoricalPins(view);
}
function queueHistoricalMap() {
  if(!mapFrame) mapFrame=requestAnimationFrame(renderHistoricalMap);
}
function activateTerrain() {
  try {
    terrainRenderer=createTerrainRenderer();
  } catch {
    terrainRenderer=null;
  }
  queueHistoricalMap();
}

function setMapZoom(zoom) {
  const previous=mapCamera.zoom;
  const next=clamp(zoom,1,mapZoomMax);
  animateCamera(mapCamera,{zoom:next,panX:next===1?0:mapCamera.panX*next/previous,panY:next===1?0:mapCamera.panY*next/previous},updateMapControls);
}
function updateMapControls() {
  mapViewport.toggleAttribute('data-zoomed',mapCamera.zoom>1);
  $('#map-mode-3d').setAttribute('aria-pressed',String(mapCamera.tilted));
  $('#map-mode-flat').setAttribute('aria-pressed',String(!mapCamera.tilted));
  $('#map-zoom-out').disabled=mapCamera.zoom===1;
  $('#map-zoom-in').disabled=mapCamera.zoom===mapZoomMax;
  queueHistoricalMap();
}
function panHistoricalMap(x,y) {
  if(mapCamera.zoom===1) return;
  const extent=(mapCamera.zoom-1)*.38;
  mapCamera.panX=clamp(x,-mapViewport.clientWidth*extent,mapViewport.clientWidth*extent);
  mapCamera.panY=clamp(y,-mapViewport.clientHeight*extent,mapViewport.clientHeight*extent);
  queueHistoricalMap();
}
function setMapTilt(tilted) {
  smoothSwap(mapViewport,()=>{mapCamera.tilted=tilted;updateMapControls();renderHistoricalMap();});
}

$('#map-mode-3d').addEventListener('click',()=>setMapTilt(true));
$('#map-mode-flat').addEventListener('click',()=>setMapTilt(false));
$('#map-zoom-in').addEventListener('click',()=>setMapZoom(mapCamera.zoom*1.35));
$('#map-zoom-out').addEventListener('click',()=>setMapZoom(mapCamera.zoom/1.35));
$('#map-reset').addEventListener('click',()=>setMapZoom(1));
mapViewport.addEventListener('keydown',event=>{
  if(event.target!==mapViewport) return;
  const arrows={ArrowLeft:[32,0],ArrowRight:[-32,0],ArrowUp:[0,32],ArrowDown:[0,-32]};
  const direction=arrows[event.key];
  if(direction && mapCamera.zoom>1) panHistoricalMap(mapCamera.panX+direction[0],mapCamera.panY+direction[1]);
  else if(event.key==='+' || event.key==='=') setMapZoom(mapCamera.zoom*1.35);
  else if(event.key==='-' || event.key==='−') setMapZoom(mapCamera.zoom/1.35);
  else if(event.key==='Home') setMapZoom(1);
  else return;
  event.preventDefault();
});
mapViewport.addEventListener('wheel',event=>{
  if(!event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  setMapZoom(mapCamera.zoom*(event.deltaY<0 ? 1.16 : 1/1.16));
},{passive:false});
mapViewport.addEventListener('pointerdown',event=>{
  if(mapCamera.zoom===1 || event.button!==0 || !event.isPrimary || event.target.closest('button')) return;
  stopCameraMotion(mapCamera);
  mapDrag={id:event.pointerId,x:event.clientX,y:event.clientY,panX:mapCamera.panX,panY:mapCamera.panY};
  mapViewport.setPointerCapture(event.pointerId);
});
mapViewport.addEventListener('pointermove',event=>{
  if(mapDrag?.id!==event.pointerId) return;
  panHistoricalMap(mapDrag.panX+event.clientX-mapDrag.x,mapDrag.panY+event.clientY-mapDrag.y);
});
mapViewport.addEventListener('lostpointercapture',()=>{mapDrag=null;});
terrainCanvas.addEventListener('webglcontextlost',event=>{
  event.preventDefault();
  terrainRenderer=null;
  queueHistoricalMap();
});
terrainCanvas.addEventListener('webglcontextrestored',activateTerrain);
new ResizeObserver(queueHistoricalMap).observe(mapViewport);

function selectPlace(index,trigger) {
  $$('#pins button, #map-list button').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.place)===index)));
  const place=mapPlaces[index];
  if(place) openDiorama(place,trigger);
}
mapPlaces.forEach((place,index)=>{
  for(const [target,label] of [['#pins',String(index+1).padStart(2,'0')],['#map-list',place.short]]) {
    const button=document.createElement('button');
    button.type='button';
    button.dataset.place=index;
    button.textContent=label;
    button.title=place.name;
    button.setAttribute('aria-label',place.name);
    button.setAttribute('aria-pressed','false');
    button.setAttribute('aria-controls','map-diorama');
    button.addEventListener('click',()=>selectPlace(index,button));
    if(target==='#map-list') {
      $(target).append(button);
      continue;
    }
    const [u,v]=mapCoordinates(place);
    const [offsetX,offsetY]=place.markerOffset || [0,0];
    const element=document.createElement('div');
    element.className='map-anchor';
    element.hidden=true;
    button.className='pin';
    button.style.left=offsetX+'px';
    button.style.top=offsetY+'px';
    if(offsetX || offsetY) {
      element.classList.add('map-anchor-offset');
      element.style.setProperty('--leader-length',Math.hypot(offsetX,offsetY)+'px');
      element.style.setProperty('--leader-angle',Math.atan2(offsetY,offsetX)+'rad');
    }
    element.append(button);
    $(target).append(element);
    mapAnchors.push({element,u,v,height:sampleTerrain(u,v),offsetX,offsetY});
  }
});
mapImage.addEventListener('load',activateTerrain,{once:true});
mapImage.src=historicalMap.image;
updateMapControls();

let threeRuntime=null;
async function loadEnhancements() {
  if (!navigator.onLine || !window.WebGL2RenderingContext) return;
  try {
    const T=await import('https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js');
    threeRuntime=T;
    if (dioramaView) mountDioramaWebGL();
  } catch {
    // The Canvas scenes remain active when the optional CDN is unreachable.
  }
}
loadEnhancements();

function railwayScene(landmark,at,description,reference){
  return {
    focus:1.65,reference,
    modes:['Перрон и эшелон'],
    intro:['Перрон показан в момент погрузки. На заднем плане — характерный архитектурный элемент вокзала.'],
    points:[[
      {label:landmark,at,text:description},
      {label:'Багаж',at:[-2.1,1.03,-.2],text:'Люди брали с собой вещи, которые могли унести. Оборудование, архивы и музейные предметы готовили к вывозу отдельно.'},
      {label:'Вагоны',at:[.75,1.76,1.6],text:'Железная дорога перевозила жителей, работников учреждений и имущество. Вагоны использовали и для других перевозок военного времени.'}
    ]]
  };
}
const dioramaInfo={
  metro:{
    focus:1.58,
    modes:['Укрытие','Заседание 6 ноября'],
    intro:[
      'Разрез показывает улицу над станцией и подземный зал, который открывали для жителей во время воздушных тревог.',
      '6 ноября 1941 года в подземном зале состоялось торжественное заседание Моссовета. В модели выделены места для участников и площадка президиума.'
    ],
    points:[
      [
        {label:'Улица',at:[-3.5,3.55,-1.6],text:'Над платформой продолжалась городская жизнь. Верхний уровень показан условно, без масштаба глубины.'},
        {label:'Платформа',at:[.8,.77,.35],text:'Вместо обычного ожидания поезда здесь размещались люди, спустившиеся в укрытие.'},
        {label:'Зал станции',at:[2.76,1.85,-.65],text:'Стальные арки и колонны формируют открытый центральный зал «Маяковской».'}
      ],
      [
        {label:'Улица',at:[-3.5,3.55,-1.6],text:'Глубокое заложение позволяло использовать зал во время воздушных тревог.'},
        {label:'Места участников',at:[-.65,1.10,.1],text:'Ряды в модели показывают, как пассажирский зал мог принять участников заседания.'},
        {label:'Президиум',at:[3.35,1.52,0],text:'Заседание посвятили 24-й годовщине Октябрьской революции.'}
      ]
    ]
  },
  factory:{
    modes:['Производство','Подготовка к вывозу'],
    intro:[
      'Разрез заводского цеха показывает станки, рабочие места и погрузочные ворота. ЗИС продолжал выполнять оборонные заказы, пока часть предприятия вывозили.',
      'При эвакуации станки разбирали, готовили к перевозке и затем устанавливали заново на тыловых площадках.'
    ],
    points:[
      [
        {label:'Станки',at:[-.55,1.25,.5],text:'Станочный парк позволял выпускать детали и выполнять разные оборонные заказы.'},
        {label:'Подъёмная балка',at:[1,2.89,-.4],text:'Тяжёлые детали перемещали внутри цеха грузоподъёмным оборудованием.'},
        {label:'Ворота',at:[4.16,1.25,.89],text:'Через погрузочную зону сырьё, детали и готовая продукция попадали на транспорт.'}
      ],
      [
        {label:'Упакованное оборудование',at:[-.55,1.05,.5],text:'Части оборудования и оснастку готовили к погрузке и отправке в тыл.'},
        {label:'Подъёмная балка',at:[1,2.89,-.4],text:'Подготовка крупных станков к перевозке требовала работы монтажников и грузчиков.'},
        {label:'Погрузка',at:[4.16,1.25,.89],text:'Станки и специалисты ЗИСа отправлялись на несколько площадок, среди них Ульяновск и Миасс.'}
      ]
    ]
  },
  steel:{
    focus:1.45,
    modes:['Металлургический цех'],
    intro:['В разрезе видны печи, площадка для заготовок и мостовой кран. Цех показан схематически.'],
    points:[[
      {label:'Печи',at:[-2.65,1.48,-.4],text:'Мартеновские цеха выплавляли сталь. Нагретый металл на схеме отмечен тёплым цветом.'},
      {label:'Подъёмный кран',at:[.8,2.53,-.75],text:'Оборудование позволяло перемещать тяжёлые материалы по цеху.'},
      {label:'Заготовки',at:[3,.68,1.3],text:'Заготовки из выплавленного металла поступали на дальнейшую обработку.'}
    ]]
  },
  hospital:{
    focus:1.35,
    modes:['Корпуса и палата'],
    intro:['Диорама показывает павильонную планировку больницы и палату в разрезе.'],
    points:[[
      {label:'Больничный корпус',at:[-2.65,2.47,-1.34],text:'Больница была устроена как комплекс отдельных корпусов. В годы войны здесь лечили раненых военнослужащих.'},
      {label:'Приём раненых',at:[-1.82,.95,1.12],text:'Часть раненых доставляли в Москву санитарными эшелонами. В больнице продолжали уход и лечение.'},
      {label:'Палата',at:[2.5,1.23,.62],text:'В палатах за пациентами ухаживали медсёстры и санитарки. Интерьер на схеме условный.'}
    ]]
  },
  street:{
    modes:['Улица в октябре 1941 года'],
    intro:['Схема фрагмента улицы с заграждениями, по мотивам фотографии Большой Дорогомиловской осенью 1941 года.'],
    points:[[
      {label:'Улица',at:[-2.5,1.64,-1.48],text:'Историческая фотография показывает заграждения рядом с жилой застройкой осенью 1941 года.'},
      {label:'Баррикада',at:[.6,.98,.29],text:'Городские заграждения меняли облик улиц. На диораме их размещение условно.'},
      {label:'Противотанковые ежи',at:[2.65,.75,1.46],text:'На фотографиях Москвы 1941 года легко узнать характерные силуэты стальных ежей.'}
    ]]
  },
  kazan:railwayScene('Ярусная башня',[3.02,3.67,-1.96],'Силуэт вокзала А. В. Щусева узнаваем по высокой ярусной башне. Перрон в модели показан условно.','kazan'),
  yaroslav:railwayScene('Шатёр над входом',[-1.17,3.18,-1.86],'В облике Ярославского вокзала Ф. О. Шехтеля выделяется высокий шатёр над входом. Перрон в модели показан условно.','yaroslav')
};
const cubeFaces=[[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[0,1,5,4],[3,7,6,2]];
const corners=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
const minus=(a,b)=>a.map((v,i)=>v-b[i]);
const cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u];
const unit=v=>{const length=Math.hypot(...v);return v.map(x=>x/length);};
function buildDioramaModel(kind,mode) {
  const blocks=[],facets=[];
  function box(x,y,z,w,h,d,color){
    blocks.push({color,vertices:corners.map(([u,v,t])=>[x+u*w*.5,y+v*h*.5,z+t*d*.5])});
  }
  function beam(a,b,size,color){
    const axis=unit(minus(b,a));
    const side=unit(cross(axis,Math.abs(axis[1])>.88?[1,0,0]:[0,1,0]));
    const up=cross(axis,side);
    blocks.push({color,vertices:corners.map(([u,v,t])=>a.map((value,i)=>(u<0?value:b[i])+(side[i]*v+up[i]*t)*size/2))});
  }
  function gabledRoof(x,y,z,w,h,d,color){
    const lf=[x-w/2,y,z+d/2],rf=[x+w/2,y,z+d/2],front=[x,y+h,z+d/2];
    const lb=[x-w/2,y,z-d/2],rb=[x+w/2,y,z-d/2],back=[x,y+h,z-d/2];
    for(const points of [[lf,rf,front],[rb,lb,back],[lf,front,back,lb],[rb,back,front,rf]]) facets.push({points,color});
  }
  function person(x,y,z,tone,scale=1){
    box(x,y+.42*scale,z,.23*scale,.31*scale,.17*scale,tone);
    box(x,y+.64*scale,z,.13*scale,.14*scale,.14*scale,'#b59c77');
    box(x,y+.73*scale,z,.155*scale,.055*scale,.15*scale,'#3b4548');
    box(x-.05*scale,y+.135*scale,z,.081*scale,.26*scale,.093*scale,'#383537');
    box(x+.05*scale,y+.135*scale,z,.081*scale,.26*scale,.093*scale,'#383537');
  }
  function crate(x,y,z,w=.53){
    box(x,y+w*.35,z,w,w*.7,w*.7,'#987344');
    for (const s of [-1,1]) box(x+s*w*.31,y+w*.36,z,w*.11,w*.73,w*.73,'#b18d56');
  }
  function track(z,span){
    for(const offset of [-.28,.28]) box(0,.074,z+offset,span,.055,.051,'#85878a');
    for(let x=-span/2+.16;x<span/2;x+=.43) box(x,.022,z,.15,.042,.87,'#4d3e32');
  }
  function carriage(x,z,width,color,shape){
    const roof=shape==='metro'?'#607375':'#383d3e';
    const sill=shape==='metro'?'#a49570':'#b9a66d';
    box(x,.38,z,width,.21,.84,'#302e2e');
    box(x,.88,z,width,.82,.92,color);
    box(x,.55,z,width+.025,.085,.965,sill);
    box(x,1.335,z,width+.08,.16,.94,roof);
    box(x,1.44,z,width-.09,.065,.65,roof);
    for(const offset of [-width*.33,width*.33])
      for(const side of [-1,1]) box(x+offset,.21,z+side*.37,.235,.33,.16,'#282827');
    for(let a=x-width/2+.3;a<x+width/2-.15;a+=.51){
      box(a,1.01,z,.34,.32,.94,'#baad82');
      box(a,1.01,z,.27,.245,.955,'#43494a');
      box(a,1.01,z,.026,.26,.96,'#aaa789');
    }
  }
  box(0,-.32,0,10.2,.61,5.35,kind==='metro'?'#57483d':'#505452');
  box(0,-.01,0,10.22,.065,5.38,kind==='metro'?'#92846e':'#81827a');
  if(kind==='metro'){
    track(1.69,9.7);track(-1.59,9.7);
    box(0,.235,.05,9.75,.42,2.22,'#a09c91');
    for(const z of [-.99,1.1]) box(0,.456,z,9.68,.026,.095,'#c0ad82');
    box(0,1.26,-2.51,9.91,2.6,.22,'#62564a');
    box(0,2.62,-2.32,9.98,.22,.7,'#645448');
    box(0,2.89,-1.9,10,.42,1.29,'#867560');
    box(0,3.145,-1.89,10.03,.1,1.25,'#949c95');
    for(let x=-4.1;x<4.4;x+=2.05){
      const width=1.55;
      box(x,3.56,-2.21,width,.74,.52,'#635b55');
      box(x,3.969,-2.22,width+.16,.12,.68,'#b9b7aa');
      for(const dx of [-.45,0,.45]) box(x+dx,3.61,-1.943,.24,.27,.026,'#363e42');
    }
    for(let x=-4.37;x<=4.4;x+=1.25){
      for(const z of [-.82,.81]){
        box(x,.55,z,.128,.19,.19,'#874e45');
        box(x,1.06,z,.095,1.18,.13,'#b8bdaf');
        box(x,1.66,z,.135,.11,.18,'#c8c4af');
      }
      const arch=[[-.82,1.62],[-.64,2.06],[-.29,2.28],[.29,2.28],[.63,2.06],[.82,1.62]];
      for(let j=1;j<arch.length;j++) beam([x,arch[j-1][1],arch[j-1][0]],[x,arch[j][1],arch[j][0]],.098,'#bfc3b7');
      box(x,2.18,.0,.24,.054,.34,'#e4cc95');
    }
    if(mode===0){
      carriage(-2.45,1.68,3.76,'#566d65','metro');
      for(let i=0;i<6;i++){
        box(-2.13+i*.78,.505,.26,.56,.07,.29,i%2?'#7d7767':'#586365');
        box(-2.34+i*.78,.56,.26,.15,.05,.22,'#a8a48c');
      }
      person(-3.46,.453,-.27,'#755343');person(2.72,.453,-.25,'#4d6c69');person(3.37,.453,.50,'#776044',.72);
    }else{
      box(3.48,.6,.07,1.47,.31,1.54,'#796049');
      box(3.48,1.03,.03,.86,.103,1.25,'#a0654b');
      for(const z of [-.43,0,.43]) person(3.56,.73,z,'#6c654e',.83);
      for(let i=0;i<7;i++) for(const z of [-.3,.08,.46]){
        box(-3.13+i*.66,.59,z,.27,.25,.254,'#816347');
        person(-3.16+i*.66,.48,z,'#526467',.72);
      }
    }
  }else if(kind==='factory'){
    box(0,1.53,-2.44,10.0,3.05,.24,'#786559');
    box(-4.92,1.55,-1.22,.21,3.09,2.51,'#76665b');
    box(0,3.11,-2.08,10,.12,.89,'#555b5a');
    box(0,2.76,-.4,9.55,.2,.18,'#997751');
    box(1,2.63,-.4,.38,.18,.38,'#655a4b');
    beam([1,2.55,-.4],[1,1.41,-.4],.035,'#b5a77c');
    for(let x=-4.35;x<4.95;x+=1.77){
      box(x,1.54,-2.25,.16,3.04,.22,'#535657');
      box(x+.63,2.14,-2.287,.84,.8,.083,'#b39e74');
      box(x+.63,2.12,-2.236,.71,.65,.037,'#4d5e60');
      box(x+.63,2.13,-2.201,.045,.68,.035,'#bbad8b');
      box(x+.63,2.13,-2.201,.73,.045,.035,'#bbad8b');
    }
    for(const z of [.1,1.64]) box(4.62,.93,z,.21,1.86,.19,'#777069');
    box(4.62,1.86,.88,.22,.15,1.64,'#777069');
    for (let x=-4.06;x<4.7;x+=.37) box(x,.033,1.84,.18,.016,.05,'#bf9b61');
    for(let i=0;i<4;i++){
      const x=-3.12+i*1.58,z=(i%2)*1.14-.55;
      if(mode && i!==0){crate(x,.10,z,.8);crate(x+.25,.68,z,.46);continue;}
      box(x,.36,z,1.11,.54,.57,'#4d6361');
      box(x,.699,z,1.15,.14,.64,'#738883');
      box(x-.34,.905,z,.4,.325,.46,'#364b4b');
      box(x+.30,.82,z,.23,.18,.31,'#6e8077');
      box(x-.12,.882,z,.46,.10,.094,'#a79b82');
    }
    person(-2.8,.05,.45,'#6f5a4b');person(2.15,.05,1.28,'#5b6c65');
    crate(3.43,.1,.7,.61);crate(4.05,.1,1.14,.53);
  }else if(kind==='steel'){
    box(0,1.44,-2.49,10,2.89,.21,'#78594d');
    box(0,2.91,-2.16,9.97,.18,.85,'#515b5d');
    for(const x of [-3.85,-1.6,.65,2.9]){
      box(x,1.5,-2.36,.14,3.0,.35,'#635b55');
      box(x+.6,2.39,-2.35,.75,.4,.08,'#a0896a');
      box(x+.6,2.39,-2.29,.61,.27,.07,'#4d5556');
    }
    for(const x of [-3.14,-1.09]){
      box(x,.46,-.66,1.68,.85,1.23,'#6e4c43');
      box(x,.96,-.72,1.71,.20,1.23,'#77645a');
      box(x,.61,-.018,1.01,.53,.10,'#413838');
      box(x,.56,.046,.74,.31,.045,'#b56946');
      box(x,.53,.076,.5,.14,.025,'#de9e55');
      box(x,1.31,-.87,.4,.62,.43,'#584941');
      box(x,1.61,-.87,.53,.11,.51,'#80675a');
    }
    for(const x of [-4.32,4.37]) box(x,1.23,-.82,.23,2.46,.28,'#504f49');
    box(0,2.43,-.82,9.04,.22,.29,'#a88754');
    box(.79,2.31,-.82,.55,.18,.45,'#6e5c42');
    beam([.8,2.23,-.8],[.8,1.16,-.8],.045,'#8f8170');
    box(.8,.97,-.8,.52,.31,.49,'#574638');
    box(.8,1.13,-.8,.59,.065,.56,'#b3885f');
    box(2.95,.21,1.25,2.85,.33,1.26,'#6d6255');
    for(let column=0;column<5;column++) for(let row=0;row<2;row++){
      box(1.98+column*.48,.48+row*.17,1.23,.36,.15,.89,row%2?'#9fa09a':'#6e7673');
    }
    person(-2.57,.035,1.11,'#60554b');person(1.08,.035,1.45,'#63584b');
  }else if(kind==='hospital'){
    box(0,.075,1.41,9.75,.12,1.83,'#aa9c86');
    box(-2.64,.96,-.95,3.9,1.84,2.43,'#ab8a72');
    box(-2.64,.37,.296,3.9,.22,.13,'#86735e');
    gabledRoof(-2.64,1.85,-.96,4.27,.85,2.72,'#5f7069');
    for(const x of [-4.06,-3.31,-1.94,-1.19]){
      box(x,1.11,.295,.49,.74,.05,'#c8b7a0');
      box(x,1.11,.326,.37,.61,.05,'#55696b');
      box(x,1.11,.357,.044,.61,.023,'#a7b1a6');
    }
    box(-2.64,.68,.36,.66,1.19,.12,'#747364');
    box(-2.64,1.37,.464,.83,.17,.52,'#646f66');
    box(2.18,.11,-.4,4.96,.18,3.46,'#b7a691');
    box(2.18,1.03,-2.13,4.96,1.85,.19,'#aaa597');
    box(4.57,1,-1.0,.19,1.79,2.12,'#b4a895');
    for(const x of [.91,2.11,3.32]){
      box(x,1.19,-2.01,.7,.77,.055,'#d3cbb5');
      box(x,1.19,-1.98,.58,.64,.041,'#718b8b');
      box(x,1.19,-1.952,.045,.61,.039,'#bdbfb0');
    }
    for(const x of [.65,1.94,3.25]){
      box(x,.43,.52,.73,.14,1.59,'#a1a594');
      box(x,.55,.46,.69,.13,1.50,'#cfccaf');
      box(x,.647,-.03,.54,.065,.39,'#e5dbc3');
      for(const z of [-.11,1.14]) box(x,.39,z,.72,.45,.061,'#79867d');
      box(x,.38,.89,.63,.14,.69,'#8e9b87');
    }
    box(4.06,.55,-.53,.41,.71,.49,'#987e61');
    person(-1.84,.13,1.4,'#9d9b85');person(4.05,.18,.8,'#b8b6a5');
  }else if(kind==='street'){
    box(0,.031,.94,10.11,.065,3.23,'#6b7273');
    box(0,.127,-.87,10.12,.22,.53,'#a39d8b');
    box(0,.127,2.38,10.12,.22,.42,'#949383');
    for(const [x,h,c] of [[-3.43,2.5,'#7e6c63'],[-.35,2.83,'#8a7d70'],[2.93,2.34,'#786d61']]){
      box(x,h/2,-1.88,2.8,h,1.36,c);
      gabledRoof(x,h,-1.9,3.01,.53,1.53,'#53626a');
      for(const dx of [-.88,0,.88]) for(const y of [.71,1.73]){
        box(x+dx,y,-1.17,.37,.53,.075,'#a89b82');
        box(x+dx,y,-1.116,.27,.43,.052,'#454b50');
      }
    }
    for(let i=0;i<6;i++){
      const x=-2.18+i*.46,z=.25+(i%2)*.11;
      box(x,.19,z,.53,.31,.46,'#8a7963');
      box(x+.17,.4,z,.49,.17,.44,'#988970');
    }
    for(const [x,z] of [[.57,1.56],[2.38,1.22],[3.63,.44]]){
      beam([x-.41,.08,z-.3],[x+.4,.79,z+.26],.10,'#454c4d');
      beam([x-.39,.78,z+.1],[x+.36,.06,z-.34],.10,'#535858');
      beam([x,.42,z-.57],[x+.1,.39,z+.51],.105,'#626963');
    }
  }else{
    const kazan=kind==='kazan';
    track(1.59,9.7);
    box(.0,.24,-.67,9.72,.42,2.25,'#aaa18c');
    box(0,.47,.45,9.72,.055,.1,'#c7b07c');
    const colors=kazan?['#796055','#79473e','#795750']:['#6f7463','#566b60','#746b50'];
    box(0,1.35,-2.19,9.63,2.54,.55,colors[0]);
    box(0,2.66,-2.23,9.8,.20,.78,'#65706d');
    box(0,2.76,-2.3,9.62,.11,.56,'#aeb0a0');
    if(kazan){
      for(const [y,w,h] of [[2.89,1.44,.7],[3.35,1.16,.24],[3.63,.92,.33],[3.9,.69,.25],[4.11,.47,.15]]){
        box(3.02,y,-1.99,w,h,w*.68,'#916756');
        box(3.02,y+h*.5-.023,-1.99,w+.09,.054,w*.72,'#c8ac8c');
      }
      gabledRoof(3.02,4.2,-1.99,.55,.44,.42,'#616f68');
    }else{
      box(-1.16,1.49,-1.8,2.52,2.89,1.03,'#8b907c');
      box(-1.16,2.78,-1.19,2.67,.15,.15,'#6e8472');
      gabledRoof(-1.16,2.88,-1.8,2.85,1.17,1.31,'#547b71');
      gabledRoof(-1.16,3.08,-1.07,1.86,.72,.27,'#749585');
      box(-1.16,1.27,-1.25,1.04,1.81,.106,'#4c5e57');
      for(const x of [-2.15,-.16]) box(x,1.77,-1.23,.14,1.83,.11,'#c7bca0');
    }
    for(let x=-4.35;x<4.85;x+=1.19){
      box(x,1.14,-1.89,.59,1.19,.055,'#484c48');
      box(x,1.85,-1.849,.62,.19,.058,'#b0a187');
    }
    for(const x of [-3.75,-1.3,1.3,3.75]) {
      box(x,1.23,-.87,.104,1.52,.105,'#797768');
      box(x,1.96,-.52,.32,.14,1.04,'#817c6b');
    }
    box(0,2.08,-.88,9.72,.11,1.27,'#6d7773');
    for(let x=-4.45;x<4.7;x+=.44) box(x,1.99,-.22,.075,.12,.10,'#b3a584');
    carriage(-2.45,1.59,3.8,colors[1],'rail');carriage(1.9,1.59,4.38,colors[2],'rail');
    box(-.47,.32,1.59,.32,.12,.19,'#44413d');
    for(const [x,z,w] of [[-2.58,-.21,.65],[-1.94,.12,.40],[-1.62,-.32,.46],[2.65,-.27,.62]]) crate(x,.47,z,w);
    for(const [x,z,c] of [[-3.44,-.31,'#735e51'],[-1.14,.02,'#667771'],[1.06,-.05,'#7d7057'],[2.09,-.42,'#8a6852'],[3.6,-.06,'#546567']]) person(x,.47,z,c);
  }
  const boxFacets=blocks.flatMap(({vertices,color})=>cubeFaces.map(indices=>({points:indices.map(i=>vertices[i]),color})));
  return [...boxFacets,...facets].map(({points,color})=>({points,color,normal:unit(cross(minus(points[1],points[0]),minus(points[2],points[0])))}));
}

const dioramaCanvas=document.createElement('canvas'),dioramaGL=document.createElement('canvas');
const mapExperience=$('#map-experience'),mapOverview=$('#map-overview'),mapDiorama=$('#map-diorama');
const dioramaStage=$('#diorama-stage'),mapOverviewInfo=$('#map-overview-info'),mapDioramaInfo=$('#map-diorama-info');
dioramaCanvas.className='diorama-flat';dioramaGL.className='diorama-gl';dioramaGL.hidden=true;
for(const canvas of [dioramaCanvas,dioramaGL]) canvas.setAttribute('aria-hidden','true');
let dioramaView=null,dioramaRenderer=null,dioramaWorld=null,dioramaCamera=null,dioramaMesh=null,dioramaFrame=0,dioramaDrag=null;
const initialDioramaView=()=>({yaw:.51,pitch:.46,zoom:1});
new ResizeObserver(queueDiorama).observe(dioramaStage);
dioramaStage.prepend(dioramaCanvas,dioramaGL);
attachDioramaOrbit(dioramaStage);
function queueDiorama(){
  if(dioramaView && !dioramaFrame) dioramaFrame=requestAnimationFrame(renderDiorama);
}
function reloadDioramaMesh(){
  if(!dioramaRenderer || !dioramaView) return;
  const T=threeRuntime,coords=[],colors=[],indices=[],tint=new T.Color();
  for(const {points,color} of dioramaView.faces) {
    const start=coords.length/3;
    tint.set(color);
    for(const p of points){
      coords.push(...p);
      colors.push(tint.r,tint.g,tint.b);
    }
    for(let i=1;i<points.length-1;i++) indices.push(start,start+i,start+i+1);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(coords,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setIndex(indices);geo.computeVertexNormals();
  if(dioramaMesh){
    dioramaWorld.remove(dioramaMesh);dioramaMesh.geometry.dispose();
  }
  const material=dioramaMesh?.material || new T.MeshStandardMaterial({vertexColors:true,roughness:.91});
  dioramaMesh=new T.Mesh(geo,material);dioramaWorld.add(dioramaMesh);
}
function mountDioramaWebGL(){
  const T=threeRuntime;
  if(!T || !dioramaView || dioramaGL.dataset.lost) return;
  if(!dioramaRenderer){
    const context=dioramaGL.getContext('webgl2',{antialias:true,alpha:true});
    if(!context) return;
    try{dioramaRenderer=new T.WebGLRenderer({canvas:dioramaGL,context,antialias:true,alpha:true});}
    catch{return;}
    dioramaRenderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
    dioramaWorld=new T.Scene();
    dioramaWorld.add(new T.HemisphereLight(0xcbd8d4,0x6c5041,1.8));
    const sun=new T.DirectionalLight(0xffe2b3,2.05);sun.position.set(-7,10,7);dioramaWorld.add(sun);
    dioramaCamera=new T.OrthographicCamera(-1,1,1,-1,.1,80);
  }
  reloadDioramaMesh();queueDiorama();
}
dioramaGL.addEventListener('webglcontextlost',event=>{
  event.preventDefault();dioramaGL.dataset.lost='true';
  dioramaGL.hidden=true;dioramaCanvas.hidden=false;queueDiorama();
},{capture:true});
function renderDiorama(){
  dioramaFrame=0;
  if(!dioramaView) return;
  const {clientWidth:w,clientHeight:h}=dioramaStage;
  if(!w || !h) return;
  const {yaw,pitch,zoom,faces,place}=dioramaView;
  const cy=Math.cos(yaw),sy=Math.sin(yaw),ce=Math.cos(pitch),se=Math.sin(pitch);
  const focus=dioramaInfo[place.scene].focus ?? 1.02,scale=Math.min(w/12.85,h/9.2)*zoom;
  const axis=[sy*ce,se,cy*ce];
  function project([x,y,z]){
    const horizontal=cy*x-sy*z,depth=sy*x+cy*z;
    return [w*.5+horizontal*scale,h*.5-(ce*(y-focus)-se*depth)*scale,ce*depth+se*(y-focus)];
  }
  if(dioramaRenderer && !dioramaGL.dataset.lost) {
    dioramaGL.hidden=false;
    const size=dioramaRenderer.getSize(new threeRuntime.Vector2());
    if(size.x!==w || size.y!==h) dioramaRenderer.setSize(w,h,false);
    dioramaCamera.left=-w/(2*scale);dioramaCamera.right=w/(2*scale);
    dioramaCamera.top=h/(2*scale);dioramaCamera.bottom=-h/(2*scale);
    dioramaCamera.position.set(axis[0]*19,focus+axis[1]*19,axis[2]*19);
    dioramaCamera.lookAt(0,focus,0);dioramaCamera.updateProjectionMatrix();
    dioramaRenderer.render(dioramaWorld,dioramaCamera);
    dioramaCanvas.hidden=true;
  } else {
    const ratio=Math.min(devicePixelRatio,1.55),pw=Math.round(w*ratio),ph=Math.round(h*ratio);
    if(dioramaCanvas.width!==pw || dioramaCanvas.height!==ph){dioramaCanvas.width=pw;dioramaCanvas.height=ph;}
    const ctx=dioramaCanvas.getContext('2d');
    ctx.setTransform(pw/w,0,0,ph/h,0,0);
    ctx.clearRect(0,0,w,h);
    const visible=faces.filter(({normal})=>normal.reduce((sum,n,i)=>sum+n*axis[i],0)>.001).map(face=>{
      const points=face.points.map(project),depth=points.reduce((sum,p)=>sum+p[2],0)/points.length;
      return {...face,points,depth};
    }).sort((a,b)=>a.depth-b.depth);
    for(const {points,color,normal} of visible){
      const depthLight=normal[1]>.25?.13:normal[2]>.5?.037:-.16;
      polygon(ctx,points,color);
      polygon(ctx,points,depthLight>0?'rgba(255,230,178,'+depthLight+')':'rgba(15,18,27,'+Math.abs(depthLight)+')');
    }
  }
  const points=dioramaInfo[place.scene].points[dioramaView.mode];
  $$('#diorama-stage .diorama-pin').forEach((pin,i)=>{
    const [x,y]=project(points[i].at);
    pin.style.left=x+'px';pin.style.top=y+'px';
    pin.hidden=x<19 || x>w-19 || y<18 || y>h-19;
  });
}
function adjustDiorama(action){
  if(!dioramaView) return;
  const view=dioramaView;
  const target={yaw:view.yaw,pitch:view.pitch,zoom:view.zoom,...cameraTransitions.get(view)?.target};
  if(action==='reset') Object.assign(target,initialDioramaView());
  if(action==='left') target.yaw-=Math.PI/9;
  if(action==='right') target.yaw+=Math.PI/9;
  if(action==='up') target.pitch=clamp(target.pitch+.1,.2,1.04);
  if(action==='down') target.pitch=clamp(target.pitch-.1,.2,1.04);
  if(action==='closer') target.zoom=clamp(target.zoom+.18,.75,1.55);
  if(action==='farther') target.zoom=clamp(target.zoom-.18,.75,1.55);
  $('[data-scene-action=closer]').disabled=target.zoom>=1.55;
  $('[data-scene-action=farther]').disabled=target.zoom<=.75;
  animateCamera(view,target,queueDiorama);
}
function pickDioramaPoint(index){
  const view=dioramaView,point=dioramaInfo[view.place.scene].points[view.mode][index];
  mapExperience.querySelectorAll('[data-scene-point]').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.scenePoint)===index)));
  smoothSwap($('#diorama-detail'),()=>{$('#diorama-detail').innerHTML='<strong>'+point.label+'</strong><p>'+point.text+'</p>';},!$('#diorama-detail').children.length);
}
function setDioramaMode(index){
  const view=dioramaView,info=dioramaInfo[view.place.scene],points=info.points[index];
  view.mode=index;view.faces=buildDioramaModel(view.place.scene,index);
  mapDioramaInfo.querySelectorAll('[data-scene-mode]').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.sceneMode)===index)));
  $('#diorama-intro').textContent=info.intro[index];
  $('#diorama-stage-points').innerHTML=points.map((p,i)=>'<button type="button" tabindex="-1" aria-label="'+p.label+'" aria-pressed="false" class="diorama-pin" data-scene-point="'+i+'">'+(i+1)+'</button>').join('');
  $('#diorama-points').innerHTML=points.map((p,i)=>'<button type="button" aria-pressed="false" data-scene-point="'+i+'">'+(i+1)+' · '+p.label+'</button>').join('');
  pickDioramaPoint(0);reloadDioramaMesh();queueDiorama();
  reveal(mapDiorama);reveal($('#diorama-intro'));
}
function attachDioramaOrbit(stage){
  stage.addEventListener('pointerdown',event=>{
    if(dioramaView)stopCameraMotion(dioramaView);
    if(!dioramaView || !event.isPrimary || event.button!==0 || event.target.closest('button')) return;
    stage.setPointerCapture(event.pointerId);stage.focus({preventScroll:true});
    dioramaDrag={id:event.pointerId,x:event.clientX,y:event.clientY,yaw:dioramaView.yaw,pitch:dioramaView.pitch};
  });
  stage.addEventListener('pointermove',event=>{
    if(dioramaDrag?.id!==event.pointerId) return;
    dioramaView.yaw=dioramaDrag.yaw+(event.clientX-dioramaDrag.x)*.012;
    dioramaView.pitch=clamp(dioramaDrag.pitch+(event.clientY-dioramaDrag.y)*.008,.2,1.04);
    queueDiorama();
  });
  stage.addEventListener('lostpointercapture',()=>{dioramaDrag=null;});
  stage.addEventListener('keydown',event=>{
    const keys={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down','+':'closer','=':'closer','-':'farther',Home:'reset'};
    if(!keys[event.key]) return;
    event.preventDefault();adjustDiorama(keys[event.key]);
  });
}
function openDiorama(place,trigger){
  const info=dioramaInfo[place.scene];
  const modes=info.modes.length>1 ? '<div class="diorama-modes" aria-label="Состояние диорамы">'+info.modes.map((mode,i)=>'<button type="button" data-scene-mode="'+i+'" aria-pressed="false">'+mode+'</button>').join('')+'</div>' : '';
  const architecture=info.reference ? sourceLink(info.reference,'Архитектура вокзала ↗') : '';
  mapDioramaInfo.innerHTML=
    '<span class="index">'+place.area+'</span><h3 id="diorama-title">'+place.name+'</h3>'+
    modes+'<p id="diorama-intro"></p><div class="diorama-points" id="diorama-points" aria-label="Детали сцены"></div>'+
    '<div class="diorama-detail" id="diorama-detail" aria-live="polite"></div>'+
    '<details><summary>История места</summary><p>'+place.text+'</p></details>'+
    '<div class="diorama-sources">'+sourceLink(place.source)+architecture+'</div>';
  dioramaView={place,trigger,...initialDioramaView(),mode:0,faces:[]};
  setDioramaMode(0);
  adjustDiorama('reset');
  if(!dioramaRenderer) mountDioramaWebGL();
  mapDiorama.inert=false;mapOverview.inert=true;
  mapOverviewInfo.hidden=true;mapDioramaInfo.hidden=false;reveal(mapDioramaInfo);
  $('#map-aside').scrollTop=0;
  mapExperience.dataset.view='detail';
  focusMapControl($('#diorama-back'));
  scheduleNavigation();
}
function focusMapControl(control){
  const {top,bottom}=control.getBoundingClientRect();
  control.focus({preventScroll:true});
  if(top<$('.mast').getBoundingClientRect().bottom+12 || bottom>innerHeight-12) {
    control.scrollIntoView({block:'center',behavior:reduced.matches?'instant':'smooth'});
  }
}
function closeDiorama(){
  if(!dioramaView) return;
  stopCameraMotion(dioramaView);
  const {trigger,place}=dioramaView;
  dioramaView=null;dioramaDrag=null;
  cancelAnimationFrame(dioramaFrame);dioramaFrame=0;
  mapExperience.dataset.view='overview';
  mapDiorama.inert=true;mapOverview.inert=false;
  mapDioramaInfo.hidden=true;mapOverviewInfo.hidden=false;reveal(mapOverviewInfo);
  $('#map-aside').scrollTop=0;
  selectPlace(-1);
  if(trigger?.isConnected && !trigger.closest('[hidden]')) focusMapControl(trigger);
  else focusMapControl($('#map-list [data-place="'+mapPlaces.indexOf(place)+'"]'));
  scheduleNavigation();
}
mapExperience.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button || !dioramaView) return;
  if(button.id==='diorama-back') return closeDiorama();
  if(button.dataset.sceneAction) adjustDiorama(button.dataset.sceneAction);
  if(button.dataset.sceneMode!==undefined) setDioramaMode(Number(button.dataset.sceneMode));
  if(button.dataset.scenePoint!==undefined) pickDioramaPoint(Number(button.dataset.scenePoint));
});
mapExperience.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();closeDiorama();}
});
