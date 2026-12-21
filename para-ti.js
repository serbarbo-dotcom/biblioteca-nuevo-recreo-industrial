export function createSuggestions({$,element,cover,detail,opinionLink,normalizar,repararTexto,authorKey,rows,hasRegistration,isSaved,toggleSaved}){
const signals=[
 ['misterio',/misterio|enigm|secretos?|intriga|suspense|thriller|acertijo/],
 ['investigación criminal',/crimen|asesin|detective|homicidio|policiac|policial|inspector/],
 ['amor',/enamora|romantic|amante|matrimonio|amor(es)?\b|sentimental|noviazgo/],
 ['aventuras',/aventura|pirata|expedicion|tesoro|naufrag|navegant/],
 ['guerra',/guerra|batalla|ejercito|soldad|militar|nazis?|belic/],
 ['historia',/historica|medieval|edad media|monarca|emperador|reinado|siglo [xvi]+\b/],
 ['fantasía',/hechizo|magia|fantasia|fantastic|dragon|magico|sobrenatural/],
 ['terror',/terror|horror|pesadilla|vampir|fantasma/],
 ['ciencia ficción',/ciencia ficcion|espacial|galaxia|extraterrestr|robot|distop/],
 ['espionaje',/espia|espionaje|servicios secretos|agente secreto|conspiracion/],
 ['viajes',/viaje|viajer|viajar|travesia/],
 ['familia',/herencia|saga familiar|familia|hermanos|hermanas/],
 ['literatura',/escritor|biblioteca|libreria|manuscrito|literatura/],
 ['humor',/humor|comedia|satira|comico/],
 ['poesía',/poesia|poemas|versos|poeta/],
 ['biografía',/biografia|autobiografia|memorias/]
];
const stop=new Set('nunca siempre libro libros novela novelas autor autora autores bestseller mejores lectores lector relatos relato escribe escrito escrita historias historia nuevo nueva mundo primera primer segundo segunda edicion coleccion sobre entre cuando donde desde hasta durante despues mientras antes tiempo anos joven hombre mujer todos todas tambien parte tiene tienen habia puede puede hacer quiere ademas mejor mismo misma cada mucho otros otras algunos vida gran grandes encuentra protagonista embargo ciudad descubre pasado futuro lugar quien aunque final camino cosas cierta padre madre ahora aquel aquella nadie todo poder vuelve realidad veces unico unica manera obra hace casa serie parece siendo españa espana fernando novela asi there their through which about after story never first where these novel mundo debe ellos ellas forma apenas alguna tanto largo propia propias quedara vuelve conocer menos entonces hace solo sigue fuera tal vez hacia jamas siempre varios vivir logra otra estaba porque nueva'.split(' '));
function vectorize(books){
 const df=new Map();
 for(const b of books){
  const title=normalizar(b.titulo),summary=normalizar(b.resumen).slice(0,1250);
  const words=new Map();
  for(const [s,n] of [[title,3],[summary,1]])for(const t of s.split(' ')){
   if(t.length<5||stop.has(t)||/\d/.test(t))continue;
   words.set(t,(words.get(t)||0)+n);
  }
  for(const w of words.keys())df.set(w,(df.get(w)||0)+1);
  b.words=words;
  b.topics=signals.filter(([k,r])=>r.test(title+' '+summary)).map(x=>x[0]);
 }
 for(const b of books){
  const f=new Map();
  if(b.author.length>3&&!/^(anonimo|varios|varios autores|autores varios|desconocido|sin autor)$/.test(b.author))f.set('a:'+b.author,1.3);
  if(b.genero&&!/^(novela|otros|narrativa|ficcion|sin clasificar|general)$/i.test(b.genero))f.set('g:'+b.genero,1);
  for(const k of b.topics)f.set('t:'+k,1.1/Math.sqrt(b.topics.length));
  const terms=[...b.words].filter(([w])=>df.get(w)>=2&&df.get(w)<100).map(([w,n])=>[w,(1+Math.log(n))*Math.log(books.length/df.get(w))]).sort((a,b)=>b[1]-a[1]).slice(0,24);
  const length=Math.hypot(...terms.map(x=>x[1]))||1;
  for(const [w,n] of terms)f.set('w:'+w,n/length);
  delete b.words;
  b.f=f;
 }
}
function rank(books,notes){
 const rated=books.filter(b=>notes.has(b.id)),seen=new Set(rated.map(b=>b.key));
 const training=rated.filter(b=>notes.get(b.id)!==3),weights=new Map();
 const score=b=>{let s=0;for(const [k,v] of b.f)s+=v*(weights.get(k)||0);return s};
 // Ridge regression by coordinate descent in the dual.
 const alpha=training.map(()=>0),den=training.map(b=>1+[...b.f.values()].reduce((s,v)=>s+v*v,0));
 for(let pass=0;pass<14;pass++){
  training.forEach((b,i)=>{
   const step=(notes.get(b.id)-3-score(b)-alpha[i])/den[i];alpha[i]+=step;
   for(const [k,v] of b.f)weights.set(k,(weights.get(k)||0)+step*v);
  });
 }
 const positive=training.filter(b=>notes.get(b.id)>3);
 const examples=new Map();
 for(const x of positive)for(const k of x.f.keys())examples.set(k,x);
 const output=[],more=[],counts=new Map();
 const order=books.filter(b=>b.eligible&&!seen.has(b.key)).map(b=>[b,score(b)]).filter(x=>x[1]>.005).sort((a,b)=>b[1]-a[1]||a[0].titulo.localeCompare(b[0].titulo,'es'));
 for(const [b,s] of order){
  if(seen.has(b.key))continue;
  let best=0,reason='';
  for(const [k,v] of b.f){
   const strength=v*(weights.get(k)||0);
   if(strength<=best)continue;
   const ex=examples.get(k);if(!ex)continue;
   best=strength;
   const label=k.slice(2);
   reason=({a:'Del mismo autor que',t:'Comparte el tema «'+label+'» con',w:'Coincide en «'+label+'» con',g:'Del mismo género que'})[k[0]]+' «'+ex.titulo+'».';
  }
  if(!reason)continue;
  seen.add(b.key);
  let count=counts.get(b.author)||0;counts.set(b.author,count+1);
  (count<2?output:more).push({b,reason,s});
  if(output.length>=12)break;
 }
 return output.concat(more).slice(0,12);
}

const storageKey='nri-notas-privadas-v1';
const panel=$('para-panel'),items=$('para-items'),tools=$('para-tools'),title=$('para-title'),info=$('para-info');
let temporary=false, source=null, books=[], byId=new Map(), indexed=false, view='home', current=null;
function readNotes(){
 try{
  const raw=JSON.parse(localStorage.getItem(storageKey)||'[]');
  return new Map(raw.filter(x=>Array.isArray(x)&&typeof x[0]==='string'&&Number.isInteger(x[1])&&x[1]>=1&&x[1]<=5));
 }catch{temporary=true;return new Map()}
}
let notes=readNotes();
const active=()=>!panel.hidden;
function storageText(){
 return temporary?'Las notas solo se conservarán durante esta sesión.':'Notas privadas en este navegador. No se publican ni se sincronizan con tu cuenta.';
}
function setNote(id,score){
 if(!temporary)notes=readNotes();
 if(score)notes.set(id,score);else notes.delete(id);
 try{localStorage.setItem(storageKey,JSON.stringify([...notes]));temporary=false}catch{temporary=true}
}
function select(open){
 view='home';
 panel.hidden=!open;$('rresults').hidden=open;$('rrandom').hidden=open;
 if(!open)items.replaceChildren();
}
function btn(label,action,cl='box'){
 const b=element('button',cl,label);b.type='button';b.onclick=action;return b;
}
function stars(id,name,onRate){
 const row=element('div','starRow');row.setAttribute('role','group');row.setAttribute('aria-label','Tu nota privada para '+name);
 for(let i=1;i<=5;i++){
  const on=(notes.get(id)||0)>=i;
  const star=btn(on?'★':'☆',()=>{setNote(id,i);onRate(i)},on?'lit':'');
  star.setAttribute('aria-label',i+(i===1?' estrella':' estrellas')+' para '+name);
  star.setAttribute('aria-pressed',String(notes.get(id)===i));row.append(star);
 }
 return row;
}
function jump(){panel.scrollIntoView({block:'start'})}
function show(next){view=next;render();jump()}
function attach(modal,id,d){
 const block=element('section','personal'),status=element('p','sub');
 status.setAttribute('role','status');
 function paint(){
  const score=notes.get(id);
  const group=stars(id,d.titulo,i=>{
   paint();block.querySelectorAll('.starRow button')[i-1].focus({preventScroll:true});
   if(active())render();
  });
  const controls=element('div','controls');
  if(score)controls.append(btn('Quitar nota',()=>{setNote(id,0);paint();if(active())render()}));
  controls.append(btn(score?'Ver recomendaciones':'Ir a Para ti',()=>{
   modal.close();$('para-nav').click();jump();
  },score?'solid':'box'));
  status.textContent=temporary?storageText():'Solo para recomendarte lecturas en este navegador. No se publica.';
  block.replaceChildren(element('strong','',score?'Tu nota privada · '+score+'/5':'Tu nota privada'),group,status,controls);
 }
 current={block,paint};paint();modal.append(block);
}
const preferred=['la sombra del viento','el codigo davinci','orgullo y prejuicio','la isla del tesoro','el amor en los tiempos del colera','los santos inocentes','la catedral del mar','los pilares de la tierra'];
// Display corrections only. The original catalogue and its document IDs stay untouched.
const displayTitles=new Map([
 'La sombra del viento','El juego del ángel','El laberinto de los espíritus',
 'El prisionero del cielo','La catedral del mar','Persuasión','Orgullo y prejuicio',
 'El código Da Vinci','El símbolo perdido','La conspiración','La isla del tesoro',
 'El amor en los tiempos del cólera','Los santos inocentes','Los pilares de la tierra'
].map(t=>[normalizar(t).replaceAll(' ',''),t]));
const displayAuthors=new Map([
 'Carlos Ruiz Zafón','Dan Brown','Miguel Delibes','Jane Austen','Ildefonso Falcones',
 'Miguel de Cervantes','Gabriel García Márquez','Ken Follett','Robert Louis Stevenson'
].map(a=>[authorKey(a),a]));
displayAuthors.set(authorKey('Follet Ken'),'Ken Follett');
displayAuthors.set(authorKey('Stevenson R.l.'),'Robert Louis Stevenson');
function updateBooks(){
 const data=rows();if(source===data)return;
 indexed=false;
 books=data.map(({id,data:d})=>{
  const name=repararTexto(String(d.autor||'')).trim(),raw=repararTexto(String(d.titulo||'')).trim();
  const key=normalizar(raw).replaceAll(' ','');
  const titulo=displayTitles.get(key)||raw, autor=displayAuthors.get(authorKey(name))||name;
  return {id,d,titulo,autor,author:authorKey(autor),resumen:String(d.resumen||''),genero:String(d.genero||'').trim(),key,eligible:hasRegistration(d)};
 });
 byId=new Map(books.map(b=>[b.id,b]));source=data;
}
function jacket(b,i){
 return cover({...b.d,titulo:b.titulo,autor:b.autor},i);
}
function pick(b,i){
 const card=element('article','pick'),left=btn('',()=>detail(b.d),'coverBtn'),right=element('div'),label=btn('',()=>detail(b.d),'text');
 left.setAttribute('aria-label','Ficha de '+b.titulo);left.append(jacket(b,[2,0,1,4,5,3][i%6]));
 label.append(element('span','reg','N.º '+(b.d.ubicacion||'—')),element('span','title',b.titulo),element('span','author',b.autor));
 right.append(label,stars(b.id,b.titulo,score=>{
  if(view!=='notes'){show('home');return}
  const el=items.children[i];
  el.replaceWith(pick(b,i));
  $('para-storage').textContent=storageText();
  items.children[i]?.querySelectorAll('.starRow button')[score-1]?.focus({preventScroll:true});
 }));
 right.append(opinionLink(b.d));card.append(left,right);return card;
}
function recommendation({b,reason},i){
 const card=element('article','libro'),open=btn('',()=>detail(b.d),'book'),caption=element('span','caption');
 caption.append(element('span','reg','Registro '+b.d.ubicacion),element('span','title',b.titulo),element('span','author',b.autor),element('span','why',reason));
 open.append(jacket(b,i),caption);
 const controls=element('div','quick');
 const save=btn('',()=>{
  if(!toggleSaved(b.id))info.textContent='Este navegador no permite guardar la lista.';
 },'draw');
 save.dataset.paraSave=b.id;
 controls.append(btn('Ver ficha',()=>detail(b.d),'draw'),save);card.append(open,opinionLink(b.d),controls);return card;
}
function syncSaved(){
 for(const button of items.querySelectorAll('[data-para-save]')){
  const saved=isSaved(button.dataset.paraSave);
  button.textContent=saved?'✓ En mi lista':'+ Mi lista';button.setAttribute('aria-pressed',String(saved));
 }
}
function render(){
 updateBooks();tools.replaceChildren();items.replaceChildren();
 $('para-storage').textContent=storageText();
 const rated=[...notes.keys()].reverse().map(id=>byId.get(id)).filter(Boolean);
 items.className='shortlist';
 if(!books.length){title.textContent='Para ti';info.textContent='Esperando el catálogo. Si no se carga, vuelve a Catálogo y pulsa Actualizar catálogo.';return}
 if(rated.length)tools.append(btn(view==='notes'?'← Para ti':'Mis notas ('+rated.length+')',()=>show(view==='notes'?'home':'notes')));
 if(!rated.length)view='home';
 if(view==='notes'&&rated.length){
  title.textContent='Mis notas';info.textContent='Toca las estrellas para cambiar tu nota o abre la ficha para quitarla.';
  function batch(start){
   const end=Math.min(start+24,rated.length);
   for(let i=start;i<end;i++)items.append(pick(rated[i],i));
   if(end<rated.length){
    const more=btn('Ver más notas',()=>{more.remove();batch(end)});items.append(more);
   }
  }
  batch(0);return;
 }
 if(view==='home'&&rated.some(b=>notes.get(b.id)>3)){
  if(!indexed){vectorize(books);indexed=true}
  const recs=rank(books,notes);
  if(recs.length){
   items.className='shelf';title.textContent='Recomendados para ti';
   info.textContent='Según tus notas privadas. Abre una ficha para puntuar otro libro.';
   tools.append(btn('Puntuar más',()=>show('more'),'solid'));
   recs.forEach((rec,i)=>items.append(recommendation(rec,i)));syncSaved();return;
  }
 }
 if(view==='more')tools.append(btn('Ver sugerencias',()=>show('home')));
 title.textContent=rated.length?'Puntúa otro libro':'¿Qué libros has leído?';
 info.textContent=rated.length&&view==='home'?'Aún no hay coincidencias claras. Dale 4 o 5 estrellas a un libro que te guste.':'Toca las estrellas de un libro que conozcas para recibir sugerencias privadas.';
 const avoid=new Set(rated.map(b=>b.key));
 const first=preferred.map(s=>books.find(b=>b.key===s.replaceAll(' ',''))).filter(Boolean);
 for(const b of [...first,...books.filter(x=>x.resumen),...books]){
  if(!b.eligible||avoid.has(b.key))continue;
  avoid.add(b.key);items.append(pick(b,items.childElementCount));if(items.childElementCount===6)break;
 }
 if(rated.length)tools.append(btn('Buscar otro libro',()=>{$('rall').click();$('buscar').focus();$('buscar').scrollIntoView({block:'center'})},'draw'));
}
window.addEventListener('storage',e=>{
 if(e.key!==storageKey&&e.key!==null)return;
 notes=readNotes();if(active())render();
 if(current?.block.isConnected)current.paint();
});
return {active,select,attach,render,syncSaved};

}
