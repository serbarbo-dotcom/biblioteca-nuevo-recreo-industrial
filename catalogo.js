const firebaseConfig={apiKey:'AIzaSyCRK5vXMta1EuXGC_vP0RU-tkoVzXKuKxk',authDomain:'biblioteca-recreo-industrial.firebaseapp.com',projectId:'biblioteca-recreo-industrial',storageBucket:'biblioteca-recreo-industrial.firebasestorage.app',messagingSenderId:'86528204885',appId:'1:86528204885:web:2312437f4b9f5be0d0b4dc',measurementId:'G-DQHJG5EFGY'};
const ADMIN_UID='Oa6t2E7kF8ejFMbX7di6yQ2uFgF3';
// Los lectores pueden consultar el catálogo sin esperar al inicio de sesión.
let auth,db,provider,booksRef,intentadosRef,noticiasRef;
let signInWithPopup,signInWithRedirect,signOut,getDocs,collection,onSnapshot,addDoc,
    updateDoc,deleteDoc,doc,writeBatch,getDoc,setDoc,query,orderBy,limit,serverTimestamp,runTransaction;
let connection='loading';
function showConnectionState(){
 const status=$('v3-admin-status');
 if(connection==='ready')return;
 status.textContent=connection==='loading'?'Conectando con el servicio de acceso…':'El inicio de sesión no está disponible. Recarga la página para volver a intentarlo.';
 if(!$('tab-noticias').hidden)$('noticias-estado').textContent=connection==='loading'?'Conectando con la biblioteca…':'No se han podido consultar las noticias de la biblioteca.';
}
async function startFirebase(){
 const [core,accounts,store]=await Promise.all([
  import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'),
  import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js'),
  import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js')
 ]);
 const app=core.initializeApp(firebaseConfig);
 auth=accounts.getAuth(app);
 provider=new accounts.GoogleAuthProvider();
 ({signInWithPopup,signInWithRedirect,signOut}=accounts);
 ({getDocs,collection,onSnapshot,addDoc,updateDoc,deleteDoc,doc,writeBatch,getDoc,setDoc,query,orderBy,limit,serverTimestamp,runTransaction}=store);
 try{
  db=store.initializeFirestore(app,{localCache:store.persistentLocalCache({tabManager:store.persistentMultipleTabManager()})});
 }catch{db=store.getFirestore(app)}
 booksRef=collection(db,'libros');
 intentadosRef=doc(db,'config','busquedas');
 noticiasRef=collection(db,'noticias');
 accounts.getRedirectResult(auth).catch(e=>mensaje('Error de acceso: '+e.message));
 accounts.onAuthStateChanged(auth,user=>{
  if(connection!=='ready'){
   connection='ready';
   $('login').disabled=false;
  }
  handleAccount(user);
  if(!$('tab-noticias').hidden)activar_noticias(true);
  document.dispatchEvent(new Event('nri-access'));
 },serviceUnavailable);
}
function serviceUnavailable(){
 connection='unavailable';
 $('login').disabled=true;
 showConnectionState();
 document.dispatchEvent(new Event('nri-access'));
}
const $=id=>document.getElementById(id);
let libros=[],isAdmin=false,pendientes=[],paginaActual=1,ordenActual='registro',ordenAsc=false,cambiosRegistro=[];
const mensaje=(s='')=>$('mensaje').textContent=s;
function repararTexto(valor){if(typeof valor!=='string'||!/[ÃÂð][\x80-\xbf¡-ÿ]/.test(valor))return valor;try{const bytes=Uint8Array.from([...valor].map(c=>c.charCodeAt(0)));if([...valor].some(c=>c.charCodeAt(0)>255))return valor;return new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{return valor}}
const normalizar=s=>String(repararTexto(String(s??''))).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
const normalizarClave=x=>normalizar(x).replace(/\s/g,'');
const texto=x=>String(x??'').trim();
function numerosRegistro(v){
 const s=texto(repararTexto(String(v??''))).replace(/(\d)\.(?=\d{3}\b)/g,'$1');
 const ns=(s.match(/\d+/g)||[]).map(Number);
 if(ns.length===2&&/\d\s*(?:-|A)\s*\d/i.test(s)&&ns[1]-ns[0]>1&&ns[1]-ns[0]<50)return Array.from({length:ns[1]-ns[0]+1},(_,i)=>ns[0]+i);
 return ns
}
function extraerNumeroRegistro(v){return numerosRegistro(v)[0]??null}
function tieneRegistro(data){return extraerNumeroRegistro(data.ubicacion)!==null}
function fechaNovedad(d){const t=d.altaCatalogo;return Number.isFinite(t)?t:(t?.toMillis?.()||0)}function esNovedad(d){const t=fechaNovedad(d);return t>0&&Date.now()-t<30*86400000}function visibles(){return libros}
function sinRegistro(){return libros.filter(x=>!tieneRegistro(x.data))}
function ordenarCatalogo(){const dir=ordenAsc?1:-1;libros.sort((a,b)=>{if(ordenActual==='registro'){if(!ordenAsc){const ta=esNovedad(a.data)?fechaNovedad(a.data):!tieneRegistro(a.data)?1:0,tb=esNovedad(b.data)?fechaNovedad(b.data):!tieneRegistro(b.data)?1:0;if(ta!==tb)return tb-ta;}const na=extraerNumeroRegistro(a.data.ubicacion),nb=extraerNumeroRegistro(b.data.ubicacion);if(na===null&&nb!==null)return 1;if(nb===null&&na!==null)return -1;if(na!==null&&nb!==null&&na!==nb)return (na-nb)*dir;const ra=texto(a.data.ubicacion),rb=texto(b.data.ubicacion);const c=ra.localeCompare(rb,'es',{numeric:true,sensitivity:'base'});if(c)return c*dir}if(ordenActual==='autor'){const c=texto(repararTexto(a.data.autor)).localeCompare(texto(repararTexto(b.data.autor)),'es',{sensitivity:'base'});if(c)return c*dir}const c=texto(repararTexto(a.data.titulo)).localeCompare(texto(repararTexto(b.data.titulo)),'es',{numeric:true,sensitivity:'base'});return c*(ordenActual==='titulo'?dir:1)})}
function coincideBusqueda(data,consulta){
 const normalize=value=>normalizar(String(value).replace(/(\d)\.(?=\d{3}\b)/g,'$1'));
 const q=normalize(consulta);
 if(!q)return true;
 if(/^\d+$/.test(q))return numerosRegistro(data.ubicacion).includes(Number(q))||normalize(data.titulo).split(' ').includes(q);
 const contenido=normalize([data.titulo,data.autor,data.genero,data.ubicacion].join(' '));
 return q.split(' ').every(p=>contenido.includes(p)||(!/^\d+$/.test(p)&&p.length>=5&&contenido.split(' ').some(w=>distanciaBusqueda(p,w)<=1)))
}
function distanciaBusqueda(a,b){if(Math.abs(a.length-b.length)>1)return 2;let row=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){let next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));row=next}return row[b.length]}
function filtrados(){return visibles().filter(x=>(!v3OnlySaved||v3SavedBooks.has(x.id))&&coincideBusqueda(x.data,$('buscar').value)&&(!$('v2-genero').value||String(x.data.genero||'').trim()===$('v2-genero').value))}

function estadoEjemplar(d){if(["prestado","disponible","desconocido"].includes(d.estadoEjemplar))return d.estadoEjemplar;if(d.disponible===false)return "prestado";if(d.disponible===true)return "disponible";return "desconocido"}
function etiquetaEstado(d){const e=document.createElement("span"),v=estadoEjemplar(d);e.className="estado-libro estado-"+v;e.textContent=v==="prestado"?"● Prestado":v==="disponible"?"● Disponible":"● Sin confirmar";return e}


function v3Image(d){if(typeof d.portada!=='string'||!/^https:\/\//i.test(d.portada))return null;const img=document.createElement('img');img.src=d.portada;img.alt='Portada de '+repararTexto(d.titulo||'');img.loading='lazy';img.referrerPolicy='no-referrer';img.onerror=()=>img.remove();return img}
const v3RatingsCache=new Map(),v3RatingsJobs=new Map(),v3RatingsTargets=new WeakMap();
let v3RatingsBusy=0;
function v3RatingBadge(id){
 const box=document.createElement('span');box.className='v3-card-rating';box.textContent='Cargando valoración…';
 v3RatingsTargets.set(box,id);
 if(v3RatingsObserver)v3RatingsObserver.observe(box);else v3QueueRating(box);
 return box;
}
function v3PaintRating(box,summary){
 box.replaceChildren();
 if(!summary){box.textContent='Valoraciones no disponibles';return}
 if(!summary.total){box.textContent='Sin valoraciones';return}
 const {total,media}=summary,percent=media*20;
 const stars=document.createElement('span');stars.className='v3-rating-stars';stars.setAttribute('aria-hidden','true');
 stars.textContent='★★★★★';
 const filled=document.createElement('span');filled.textContent='★★★★★';filled.style.width=percent+'%';stars.append(filled);
 const amount=document.createElement('span');amount.textContent=media.toLocaleString('es-ES',{minimumFractionDigits:1,maximumFractionDigits:1})+'/5 · '+total+(total===1?' valoración':' valoraciones');
 box.append(stars,amount);
}
function v3QueueRating(box){
 if(!box.isConnected){queueMicrotask(()=>{if(box.isConnected)v3QueueRating(box)});return}
 const id=v3RatingsTargets.get(box),cached=v3RatingsCache.get(id);
 if(cached&&cached.until>Date.now()){v3PaintRating(box,cached.data);return}
 if(!v3RatingsJobs.has(id))v3RatingsJobs.set(id,{boxes:new Set(),running:false});
 v3RatingsJobs.get(id).boxes.add(box);v3RunRatings();
}
async function readPublicJSON(url,timeoutMs){
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),timeoutMs);
 try{
  const response=await fetch(url,{credentials:'omit',cache:'no-cache',signal:controller.signal});
  if(!response.ok)throw Error('HTTP '+response.status);
  return await response.json();
 }finally{clearTimeout(timer)}
}
async function v3ReadPublishedReviews(id,withComments=false){
 const project=encodeURIComponent(firebaseConfig.projectId),book=encodeURIComponent(id);
 const url=new URL(`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/libros/${book}/valoraciones`);
 url.searchParams.set('pageSize','200');
 for(const field of ['estrellas','estado',...(withComments?['comentario','fecha']:[])])url.searchParams.append('mask.fieldPaths',field);
 const rows=[];let token;
 do{
  if(token)url.searchParams.set('pageToken',token);
  const page=await readPublicJSON(url,10000);
  for(const item of page.documents??[]){
   const fields=item.fields,estrellas=Number(fields?.estrellas?.integerValue);
   if(fields?.estado?.stringValue!=='aprobada'||!Number.isInteger(estrellas)||estrellas<1||estrellas>5)continue;
   rows.push({id:item.name?.split('/').pop(),estrellas,comentario:withComments?(fields.comentario?.stringValue||''):'',fecha:withComments?(Date.parse(fields.fecha?.timestampValue)||0):0});
  }
  token=page.nextPageToken;
 }while(token);
 return withComments?rows.sort((a,b)=>b.fecha-a.fecha):rows;
}
async function v3ReadRatingSummary(id){
 const rows=await v3ReadPublishedReviews(id);
 return {total:rows.length,media:rows.length?rows.reduce((s,r)=>s+r.estrellas,0)/rows.length:null};
}
function v3RunRatings(){
 for(const [id,job] of v3RatingsJobs){
  if(v3RatingsBusy>=4)break;
  if(job.running)continue;
  if(![...job.boxes].some(b=>b.isConnected)){v3RatingsJobs.delete(id);continue}
  job.running=true;v3RatingsBusy++;
  v3ReadRatingSummary(id).then(data=>{
   if(v3RatingsCache.size>=500)v3RatingsCache.delete(v3RatingsCache.keys().next().value);
   v3RatingsCache.set(id,{data,until:Date.now()+120000});
   for(const box of job.boxes)if(box.isConnected)v3PaintRating(box,data);
  }).catch(()=>{for(const box of job.boxes)if(box.isConnected)v3PaintRating(box,null)}).finally(()=>{
   v3RatingsJobs.delete(id);v3RatingsBusy--;v3RunRatings();
  });
 }
}
const v3RatingsObserver=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
 for(const entry of entries)if(entry.isIntersecting){v3RatingsObserver.unobserve(entry.target);v3QueueRating(entry.target)}
},{rootMargin:'120px'}):null;
function v3ClearRatingBadges(root){
 if(v3RatingsObserver)for(const box of root.querySelectorAll('.v3-card-rating'))v3RatingsObserver.unobserve(box);
}

const v3AuthorCache=new Map();let v3DetailVersion=0;
function v3AuthorKey(a){return normalizar(limpiarAutor(a)).split(' ').filter(Boolean).sort().join(' ')}
async function v3AuthorInfo(author){
 const key=v3AuthorKey(author);if(!key)return null;if(v3AuthorCache.has(key))return v3AuthorCache.get(key);
 const result=await pedirJSON('https://openlibrary.org/search/authors.json?q='+encodeURIComponent(limpiarAutor(author)));
 const match=(result?.docs||[]).find(x=>[x.name,...(x.alternate_names||[])].some(n=>v3AuthorKey(n)===key));
 if(!match||!/^OL\d+A$/.test(match.key||''))return null;
 const base='https://openlibrary.org/authors/'+match.key;
 const q=new URLSearchParams({q:'author_key:'+match.key+' language:spa',lang:'es',limit:'100',fields:'key,title,first_publish_year,editions,editions.key,editions.title,editions.language,editions.cover_i',sort:'old'});
 const [profile,works]=await Promise.allSettled([pedirJSON(base+'.json'),pedirJSON('https://openlibrary.org/search.json?'+q)]);
 const p=profile.status==='fulfilled'?profile.value:null,w=works.status==='fulfilled'?works.value:null;
 const books=(w?.docs||[]).flatMap(x=>{const e=(x.editions?.docs||[]).find(e=>e.language?.includes('spa'));if(!e?.title)return [];return [{title:e.title,year:x.first_publish_year||null,cover:e.cover_i?'https://covers.openlibrary.org/b/id/'+e.cover_i+'-M.jpg?default=false':/^\/books\/OL\d+M$/.test(e.key||'')?'https://covers.openlibrary.org/b/olid/'+e.key.split('/').pop()+'-M.jpg?default=false':'',original:x.title}]});
 const info={birth:p?.birth_date||match.birth_date||'',books,url:base,total:w?.numFound??w?.num_found??books.length};if(w)v3AuthorCache.set(key,info);return info
}

function v3BibKey(t){return normalizar(limpiarTitulo(String(t||'').split(/\s+\/\s+/)[0])).replace(/^(el|la|los|las|un|una)\s+/,'').replace(/\bakelarre\b/g,'aquelarre')}
const v3VerifiedNovels= new Map([['ibon martin', [['El valle sin nombre',2013],['El faro del silencio',2014],['La fábrica de las sombras',2015],['El último akelarre',2016],['La jaula de sal',2017],['La danza de los tulipanes',2019],['La hora de las gaviotas',2021],['El ladrón de rostros',2023],['Alma negra',2025],['Bajamar',2026]]]]);
async function v3EnrichBibliography(author,info,local){
 const rows=info?.books||[];const map=new Map();for(const b of rows){const k=v3BibKey(b.title);if(!map.has(k))map.set(k,{...b,title:b.title.split(/\s+\/\s+/)[0]})}
 const verified=v3VerifiedNovels.get(v3AuthorKey(author))||[];
 for(const [title,year] of verified){const k=v3BibKey(title);map.set(k,{...map.get(k),title,year})}
 for(const b of local){const k=v3BibKey(b.titulo);if(!map.has(k))map.set(k,{title:b.titulo,year:null,cover:b.portada})}
 const missing=[...map.values()].filter(x=>!x.year||!x.cover).slice(0,30);
 for(let i=0;i<missing.length;i+=3){await Promise.allSettled(missing.slice(i,i+3).map(async b=>{const q='intitle:'+b.title+' inauthor:'+limpiarAutor(author);const d=await pedirJSON('https://www.googleapis.com/books/v1/volumes?langRestrict=es&maxResults=20&q='+encodeURIComponent(q));const matches=(d?.items||[]).map(x=>x.volumeInfo||{}).filter(v=>v.language==='es'&&v3BibKey(v.title)===v3BibKey(b.title)&&puntuacionLibro(b.title,author,v.title,v.authors,'')>=88);const years=matches.map(v=>Number(String(v.publishedDate||'').slice(0,4))).filter(y=>y>=1000&&y<=new Date().getFullYear());if(!b.year&&years.length)b.year=Math.min(...years);if(!b.cover){const v=matches.find(x=>x.imageLinks?.thumbnail);if(v)b.cover=urlSegura(v.imageLinks.thumbnail)}}))}
 return {...info,books:[...map.values()],verified:verified.length>0}
}

const v3BioCache=new Map();
async function v3Biography(author,target,version){
 const name=limpiarAutor(author),key=v3AuthorKey(author);if(!key){target.textContent='Autor no identificado.';return}
 async function lookup(){
 const base='https://es.wikipedia.org/w/api.php?';
 const params={action:'query',format:'json',formatversion:'2',origin:'*',redirects:'1',prop:'extracts|pageimages|pageprops|pageterms|info',wbptterms:'description',exintro:'1',explaintext:'1',exlimit:'max',pithumbsize:'180',inprop:'url'};
 const valid=p=>!p.missing&&p.pageprops?.disambiguation===undefined&&v3AuthorKey(p.title.replace(/\s*\([^)]*\)$/,''))===key&&p.extract&&/(escritor|escritora|novelista|poeta|autor|autora|literatur|periodista|ensayista|dramaturg)/i.test((p.terms?.description||[]).join(' ')+' '+p.extract);
 for(const query of [{titles:name},{generator:'search',gsrsearch:name+' escritor',gsrnamespace:'0',gsrlimit:'5'}]){
 try{const data=await pedirJSON(base+new URLSearchParams({...params,...query}));const p=(data?.query?.pages||[]).find(valid);if(p)return {bio:p.extract,photo:p.thumbnail?.source,url:p.fullurl||'https://es.wikipedia.org/?curid='+p.pageid,source:'Wikipedia en español · CC BY-SA'}}catch{}
 }
 try{const d=await pedirJSON('https://openlibrary.org/search/authors.json?q='+encodeURIComponent(name));const a=(d?.docs||[]).find(x=>v3AuthorKey(x.name)===key);if(a&&/^OL\d+A$/.test(a.key)){const url='https://openlibrary.org/authors/'+a.key;const p=await pedirJSON(url+'.json');const bio=typeof p?.bio==='string'?p.bio:p?.bio?.value;if(bio)return {bio,url,source:'Open Library · texto original'}}}catch{}
 return null
 }
 const info=v3BioCache.get(key)||await lookup();if(info)v3BioCache.set(key,info);if(version!==v3DetailVersion)return;
 target.replaceChildren();if(info){if(info.photo){const img=document.createElement('img');img.src=info.photo;img.alt='Imagen del autor según la fuente';img.className='v3-author-photo';img.referrerPolicy='no-referrer';target.append(img)}const p=document.createElement('p');p.textContent=info.bio;target.append(p);const a=document.createElement('a');a.href=info.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=info.source;target.append(a)}else{const p=document.createElement('p');p.textContent='No se encontró una biografía fiable en las fuentes automáticas.';target.append(p)}
 const link=document.createElement('a');link.href='https://www.google.com/search?q='+encodeURIComponent(name+' escritor biografía editorial');link.target='_blank';link.rel='noopener noreferrer';link.textContent='Consultar más información del autor';const wrap=document.createElement('p');wrap.append(link);target.append(wrap)
}
function v3AuthorSections(modal,d){
 const version=++v3DetailVersion,key=v3AuthorKey(d.autor),section=document.createElement('section');section.className='v3-author-section';modal.append(section);
 const heading=t=>{const h=document.createElement('h3');h.textContent=t;section.append(h)};
 const para=t=>{const p=document.createElement('p');p.textContent=t;section.append(p);return p};
 heading('Datos del autor');const birth=para('Consultando fecha de nacimiento…');const biography=document.createElement('div');biography.className='v3-biography';biography.textContent='Buscando trayectoria literaria…';section.append(biography);v3Biography(d.autor,biography,version);
 heading('Cronología de libros publicados');const status=para('Buscando ediciones en español…');
 const list=document.createElement('div');list.className='v3-bibliography';section.append(list);
 const local=key?visibles().filter(x=>String(x.data.ubicacion??'').trim()&&v3AuthorKey(x.data.autor)===key).map(x=>x.data):[];
 function draw(info){if(version!==v3DetailVersion)return;birth.textContent='Fecha de nacimiento: '+(info?.birth||'No disponible');
 const rows=(info?.books||[]).map(b=>({...b,local:local.find(x=>v3BibKey(x.titulo)===v3BibKey(b.title))}));
 for(const b of local)if(!rows.some(x=>x.local===b||v3BibKey(x.title)===v3BibKey(b.titulo)))rows.push({title:b.titulo,year:null,cover:b.portada,local:b});
 const seen=new Set();rows.sort((a,b)=>(a.year||99999)-(b.year||99999)||a.title.localeCompare(b.title,'es'));list.replaceChildren();
 for(const b of rows){const k=v3BibKey(b.title);if(seen.has(k))continue;seen.add(k);const row=document.createElement(b.local?'button':'div');if(b.local){row.type='button';row.onclick=()=>v3Detail(b.local)}row.className='v3-bib-row';const year=document.createElement('strong');year.textContent=b.year||'Sin fecha';const cover=document.createElement('div');cover.className='v3-bib-cover';cover.textContent='📚';const img=v3Image({titulo:b.title,portada:b.local?.portada||b.cover});if(img){img.onload=()=>{cover.textContent='';cover.append(img)};if(img.complete&&img.naturalWidth>1)img.onload()}const label=document.createElement('span');label.textContent=repararTexto(b.title);if(b.local){const tag=document.createElement('small');tag.textContent='En nuestra biblioteca · Código: '+b.local.ubicacion;label.append(tag)}row.append(year,cover,label);list.append(row)}
 status.textContent=rows.length?'Año de primera publicación cuando está documentado; en otros casos, año de la edición más antigua localizada. Fuentes: Open Library y Google Books.':'No se encontraron obras verificables en español.';
 if(info?.url){const a=document.createElement('a');a.href=info.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Fuente: Open Library · Bibliografía parcial (hasta 100 resultados)';section.append(a)}if(info?.verified){const a=document.createElement('a');a.href='https://www.tusiguientepagina.com/autores/ibon-martin';a.target='_blank';a.rel='noopener noreferrer';a.textContent=' · Cronología contrastada de Ibon Martín';section.append(a)}
 }
 if(!key){draw(null);return}v3AuthorInfo(d.autor).catch(()=>null).then(async info=>{const enriched=await v3EnrichBibliography(d.autor,info,local);draw(enriched)}).catch(()=>draw(null))
}


function v3Valoraciones(modal,d){
 const id=libros.find(x=>x.data===d)?.id;if(!id)return;
 const sec=document.createElement('section');sec.className='chat-box';sec.style.cssText='margin:20px 0;padding:16px;border:1px solid #b59a50;border-radius:12px';modal.append(sec);
 const published=document.createElement('div'),form=document.createElement('div');
 const add=(tag,t,parent=form)=>{const e=document.createElement(tag);e.textContent=t;parent.append(e);return e};
 const btn=(t,fn,parent=form)=>{const b=add('button',t,parent);b.type='button';b.onclick=fn;return b};
 sec.id='opiniones-libro';sec.tabIndex=-1;
 add('h3','Opiniones de los lectores',sec);
 add('p',repararTexto(d.titulo||'Sin título'),sec).className='review-title';
 sec.append(published,form);
 published.setAttribute('role','status');
 let generation=0;
 async function readReviews(){
  const g=++generation;
  published.textContent='Consultando opiniones…';
  try{
   const rows=await v3ReadPublishedReviews(id,true);
   if(g!==generation||!sec.isConnected)return;
   published.replaceChildren();
   const avg=rows.length?rows.reduce((a,x)=>a+x.estrellas,0)/rows.length:0;
   add('h4',rows.length?'★ '+avg.toFixed(1).replace('.',',')+'/5 · '+rows.length+(rows.length===1?' valoración':' valoraciones'):'Todavía no hay valoraciones',published);
   for(const review of rows){const item=add('article','',published);item.style.cssText='border-top:1px solid #b59a50;padding:12px 0';add('strong','★'.repeat(review.estrellas)+'☆'.repeat(5-review.estrellas),item);if(review.comentario)add('p',review.comentario,item).style.whiteSpace='pre-wrap';if(isAdmin&&review.id&&!review.id.includes('/'))btn('Retirar valoración',async()=>{if(confirm('¿Retirar esta valoración pública?'))try{await deleteDoc(doc(db,'libros',id,'valoraciones',review.id));await readReviews()}catch(e){add('p','No se pudo retirar.',item)}},item)}
  }catch{
   if(g!==generation||!sec.isConnected)return;
   published.textContent='No se pudieron cargar las opiniones publicadas. ';
   btn('Reintentar',readReviews,published);
  }
 }
 async function draw(){
  form.replaceChildren();
  const g=++formVersion;
  const user=auth?.currentUser;
  add('h4','Envía tu valoración',form);
  add('p','Tu opinión será revisada por el administrador antes de publicarse.',form);
  if(connection!=='ready'){
   add('p',connection==='loading'?'Conectando con el servicio de acceso…':'Para enviar una opinión hace falta conexión con el servicio de acceso. Recarga la página para reintentar.',form);
   return;
  }
  if(!user){btn('Entrar con Google',async()=>{try{await signInWithPopup(auth,provider);await draw()}catch(e){if(e.code==='auth/popup-blocked'||e.code==='auth/operation-not-supported-in-this-environment')await signInWithRedirect(auth,provider);else add('p','No se pudo iniciar sesión.')}});return}
  btn('Cerrar sesión',async()=>{await signOut(auth);await draw()});
  if(!user.emailVerified){add('p','Verifica tu correo para enviar opiniones.');return}
  let rating=0;const stars=add('div','');stars.className='review-stars';const buttons=[];
  const paint=()=>buttons.forEach((b,i)=>{b.textContent=i<rating?'★':'☆';b.setAttribute('aria-pressed',String(i+1===rating));b.classList.toggle('filled',i<rating)});
  for(let i=1;i<=5;i++){const b=btn('☆',()=>{rating=i;paint()},stars);b.setAttribute('aria-label',i+' estrellas');buttons.push(b)}paint();
  const comment=add('textarea','');comment.maxLength=240;comment.rows=3;comment.placeholder='Tu opinión, en un máximo de tres líneas';comment.setAttribute('aria-label','Comentario sobre el libro');comment.style.width='100%';
  const count=add('small','0/240 caracteres');comment.oninput=()=>{comment.value=comment.value.replace(/\r/g,'').split('\n').slice(0,3).join('\n');count.textContent=comment.value.length+'/240 caracteres'};
  const msg=add('p','');msg.setAttribute('role','status');
  const ref=doc(db,'valoraciones_pendientes',id+'_'+user.uid);
  const save=btn('Enviar para revisión',async()=>{if(!rating){msg.textContent='Selecciona de una a cinco estrellas.';return}save.disabled=true;try{await setDoc(ref,{estrellas:rating,comentario:comment.value.trim(),fecha:serverTimestamp(),libroId:id,estado:'pendiente'});msg.textContent='Enviado. Pendiente de aprobación del administrador.'}catch(e){msg.textContent='No se pudo enviar. Comprueba tu conexión y permisos.'}finally{save.disabled=false}});
  try{const own=await getDoc(ref);if(own.exists()&&g===formVersion){rating=own.data().estrellas;comment.value=own.data().comentario;paint();count.textContent=comment.value.length+'/240 caracteres';msg.textContent='Ya tienes una valoración pendiente de revisión.'}}catch(e){}
 }
 let formVersion=0;
 readReviews();
 draw();
 const update=()=>{
  if(!sec.isConnected||!modal.open)return;
  draw();
  if(isAdmin)readReviews();
 };
 if(modal.reviewUpdate)document.removeEventListener('nri-access',modal.reviewUpdate);
 modal.reviewUpdate=update;
 document.addEventListener('nri-access',update);
}
function instalarModeracionValoraciones(){
 const admin=document.getElementById('admin');if(!admin)return;
 const panel=document.createElement('section');panel.className='chat-box';panel.style.margin='16px 0';admin.prepend(panel);
 const add=(tag,t,parent=panel)=>{const e=document.createElement(tag);e.textContent=t;parent.append(e);return e};
 add('h3','Moderación de valoraciones');const load=add('button','Ver opiniones pendientes');load.type='button';const results=add('div','');
 async function refresh(){
  results.replaceChildren();if(!isAdmin)return;
  try{const snap=await getDocs(collection(db,'valoraciones_pendientes'));if(!isAdmin)return;
   add('p',snap.size+' opiniones pendientes',results);
   for(const pending of snap.docs){const p=pending.data();const item=add('article','',results);item.style.cssText='border-top:1px solid #b59a50;padding:12px 0';
    add('strong',repararTexto(libros.find(x=>x.id===p.libroId)?.data.titulo||p.libroId),item);
    add('p','★'.repeat(Math.max(0,Math.min(5,p.estrellas||0)))+' · '+p.estrellas+'/5',item);add('p',p.comentario||'Sin comentario',item).style.whiteSpace='pre-wrap';
    const status=add('p','',item);
    for(const approve of [true,false]){const button=add('button',approve?'Aprobar y publicar':'Rechazar',item);button.type='button';button.onclick=async()=>{if(!confirm(approve?'¿Publicar esta opinión?':'¿Rechazar esta opinión?'))return;button.disabled=true;try{
      await runTransaction(db,async tx=>{const current=await tx.get(pending.ref);if(!current.exists()||current.data().fecha?.toMillis?.()!==p.fecha?.toMillis?.())throw Error('La opinión ha cambiado; recarga la lista.');
       if(approve){const uid=pending.id.slice(p.libroId.length+1);tx.set(doc(db,'libros',p.libroId,'valoraciones',uid),{...current.data(),estado:'aprobada'})}tx.delete(pending.ref)});if(approve){v3RatingsCache.delete(p.libroId);render()}await refresh()
     }catch(e){status.textContent='No se pudo completar: '+e.message;button.disabled=false}}}
   }
  }catch(e){add('p','No se pudo consultar la cola de moderación.',results)}
 }
 load.onclick=refresh;
}
instalarModeracionValoraciones();
const v3SavedKey='nri-mi-lista-v1';
let v3OnlySaved=false, paraTi=null;
function v3ReadSaved(){
 try{
  const rows=JSON.parse(localStorage.getItem(v3SavedKey)||'[]');
  return new Set(Array.isArray(rows)?rows.filter(id=>typeof id==='string'):[]);
 }catch{return new Set()}
}
let v3SavedBooks=v3ReadSaved();
function v3SaveBook(id,save){
 const current=v3ReadSaved();
 if(save)current.add(id);else current.delete(id);
 try{localStorage.setItem(v3SavedKey,JSON.stringify([...current]));v3SavedBooks=current;return true}catch{return false}
}
function v3PaintSavedControl(){
 paraTi?.syncSaved();
 $('rnumber').textContent=v3SavedBooks.size?String(v3SavedBooks.size):'';
 for(const mark of document.querySelectorAll('[data-saved-id]'))mark.hidden=!v3SavedBooks.has(mark.dataset.savedId);


}
function v3AddSaveButton(modal,d){
 const id=libros.find(b=>b.data===d)?.id;if(!id)return;
 const wrap=document.createElement('div');wrap.className='v3-personal-actions';
 const button=document.createElement('button');button.type='button';button.className='secondary';
 const status=document.createElement('span');status.setAttribute('role','status');
 const draw=()=>{const saved=v3SavedBooks.has(id);button.textContent=saved?'✓ Guardado en Mi lista':'＋ Quiero leerlo';button.setAttribute('aria-pressed',String(saved));};
 button.onclick=()=>{
  const shouldSave=!v3SavedBooks.has(id);
  if(!v3SaveBook(id,shouldSave)){status.textContent='Este navegador no permite guardar la lista.';return}
  status.textContent=shouldSave?'Guardado en este navegador.':'Quitado de Mi lista.';
  draw();v3PaintSavedControl();if(v3OnlySaved)render();
 };
 draw();wrap.append(button,status);modal.append(wrap);
 paraTi?.attach(modal,id,d);
}
const v3SimilarStopWords=new Set('novela narrativa ficcion libro historia historias historia vida grande mundo mejor despues cuando sobre donde entre siempre edicion volumen parte primera segunda nada todo cada otros todos nuevo misma desde hasta puede mucha nunca mucho tiene hecho joven anos estas estos segun aquel aquel familia autores escrita autor obra joven libro manana relatos unos unas ante bajo hacia porque protagonista premio lector aquello quien'.split(' '));
function v3MatchTokens(value){
 return new Set(normalizar(value).split(' ').filter(w=>w.length>=4&&!/^\d+$/.test(w)&&!v3SimilarStopWords.has(w)));
}
function v3SimilarBooks(d,catalog){
 const genre=normalizar(d.genero),genreWords=v3MatchTokens(d.genero);
 const subjects=v3MatchTokens(String(d.titulo||'')+' '+String(d.resumen||'').slice(0,800));
 const author=normalizar(d.autor),title=normalizar(d.titulo);
 const generic=new Set(['otros','general','sin genero','sin clasificar','no clasificado','narrativa','ficcion','novela']);
 const seen=new Set(),ranked=[];
 for(const item of catalog){
  const b=item.data,otherTitle=normalizar(b.titulo);
  if(b===d||!otherTitle||otherTitle===title||!String(b.ubicacion??'').trim())continue;
  const otherGenre=normalizar(b.genero),otherAuthor=normalizar(b.autor);
  const sameGenre=genre&&genre===otherGenre&&!generic.has(genre);
  const genreOverlap=[...v3MatchTokens(b.genero)].filter(w=>genreWords.has(w)).length;
  const themes=[...v3MatchTokens(String(b.titulo||'')+' '+String(b.resumen||'').slice(0,800))].filter(w=>subjects.has(w)).length;
  if(!sameGenre&&!genreOverlap&&themes<2)continue;
  const score=(sameGenre?24:0)+Math.min(genreOverlap,3)*5+Math.min(themes,10)*3+(author&&author!==otherAuthor?4:0);
  ranked.push({data:b,score,title:otherTitle});
 }
 ranked.sort((a,b)=>b.score-a.score||a.title.localeCompare(b.title,'es'));
 return ranked.filter(x=>{if(seen.has(x.title))return false;seen.add(x.title);return true}).slice(0,3).map(x=>x.data);
}
function v3AddSimilar(modal,d){
 const matches=v3SimilarBooks(d,visibles());if(!matches.length)return;
 const sec=document.createElement('section');sec.className='v3-author-section v3-similar';
 const h=document.createElement('h3');h.textContent='Si te gustó este libro…';sec.append(h);
 const group=document.createElement('div');group.className='v3-author-books';
 for(const item of matches){
  const b=document.createElement('button');b.type='button';b.className='v3-author-book';
  const image=v3Image(item);if(image)b.append(image);
  const label=document.createElement('span'),title=document.createElement('strong'),meta=document.createElement('small');
  title.textContent=repararTexto(item.titulo)||'Sin título';
  meta.textContent=[repararTexto(item.autor||''),repararTexto(item.genero||'')].filter(Boolean).join(' · ');
  label.append(title,meta);b.append(label);b.onclick=()=>v3Detail(item);group.append(b);
 }
 sec.append(group);modal.append(sec);
}

window.addEventListener('storage',event=>{
 if(event.key!==v3SavedKey&&event.key!==null)return;
 v3SavedBooks=v3ReadSaved();v3PaintSavedControl();if(v3OnlySaved)render();
});
function openOpinions(modal){
 const target=modal.querySelector('#opiniones-libro');
 if(!target)return;
 target.focus({preventScroll:true});
 modal.scrollTop+=target.getBoundingClientRect().top-modal.querySelector('.detail-top').getBoundingClientRect().bottom-8;
}
function opinionLink(d){
 const button=element('button','opinion-link','Opiniones');
 button.type='button';
 button.setAttribute('aria-label','Opiniones sobre '+repararTexto(d.titulo||'este libro'));
 button.onclick=()=>v3Detail(d,true);
 return button;
}
function v3Detail(d,opinions=false){let modal=document.getElementById('v3-detail');if(!modal){modal=document.createElement('dialog');modal.id='v3-detail';modal.className='v3-dialog';document.body.append(modal)}modal.replaceChildren();const close=document.createElement('button');close.className='v3-close';close.textContent='← Volver a los resultados';close.onclick=()=>modal.close();const full=document.createElement('button');full.type='button';full.className='secondary';full.textContent='Ver catálogo completo';full.onclick=volverCatalogo;const tools=element('div','detail-top');const opinionsButton=element('button','opinions-top','Opiniones');
 opinionsButton.type='button';opinionsButton.onclick=()=>openOpinions(modal);
 tools.append(close,opinionsButton,full);modal.append(tools);modal.append(cubierta(d,(extraerNumeroRegistro(d.ubicacion)||0)%7),element('p','reg','N.º de registro '+(d.ubicacion||'—')));const h=document.createElement('h2');h.textContent=repararTexto(d.titulo||'Sin título');h.id='v3-detail-title';modal.setAttribute('aria-labelledby',h.id);modal.append(h);v3AddSaveButton(modal,d);const genre=document.createElement('p');genre.className='v3-genre-detail';genre.textContent='Género: '+(String(repararTexto(d.genero||'')).trim()||'Sin clasificar');if(String(d.genero||'').trim())modal.append(genre);for(const t of ['Autor: '+repararTexto(d.autor||'—'),limpiarDescripcion(d.resumen||'')||'Sin descripción disponible.']){const p=document.createElement('p');p.textContent=t;modal.append(p)}v3Valoraciones(modal,d);v3AuthorSections(modal,d);v3AddSimilar(modal,d);if(!modal.open)modal.showModal();modal.scrollTop=0;close.focus({preventScroll:true});if(opinions)openOpinions(modal)}
const cloth=['#78233c','#1d4b46','#203965','#984628','#42314f','#28516a','#69542a'];
function element(tag,cls='',str=''){
 const e=document.createElement(tag);e.className=cls;e.textContent=str;return e
}
function cubierta(data,index){
 const frame=element('span','cubierta');
 frame.setAttribute('aria-hidden','true');
 const design=element('span','binding');
 const title=repararTexto(data.titulo||'Sin título'),author=repararTexto(data.autor||'');
 design.style.setProperty('--cloth',cloth[index%cloth.length]);
 design.append(element('span','press','N R I'),
  element('b',title.length>36?'tiny':title.length>20?'long':'',title),
  element('span','motif',['✦','❧','☾','❦','✧','☼','✥'][index%7]),
  element('span','credit',author.length>30?'Biblioteca':author));
 frame.append(design);
 const img=v3Image(data);
 if(img){
  img.className='cover';img.alt='';
  img.onload=()=>{if(img.naturalWidth<5){img.remove();return}design.hidden=true;img.classList.add('ready')};
  frame.append(img)
 }
 return frame
}
function tarjeta({id,data},i){
 const card=element('article','libro'),button=element('button','book');
 button.type='button';button.onclick=()=>v3Detail(data);
 const info=element('span','caption');
 info.append(element('span','reg','Registro '+(repararTexto(String(data.ubicacion??''))||'—')),
   element('span','title',repararTexto(data.titulo)||'Sin título'),
   element('span','author',repararTexto(data.autor)||'—'));
 if(esNovedad(data))info.append(element('span','novedad-v2','Novedad'));
 info.append(v3RatingBadge(id));
 button.append(cubierta(data,i),info);
 const mark=element('span','mark');mark.dataset.savedId=id;mark.hidden=!v3SavedBooks.has(id);
 mark.setAttribute('aria-label','En mi lista');button.append(mark);card.append(button,opinionLink(data));
 if(isAdmin){
  const actions=element('div','actions'),edit=element('button','','Editar'),del=element('button','danger','Eliminar');
  edit.onclick=()=>editar(id,data);
  del.onclick=async()=>{
    if(!confirm('¿Eliminar definitivamente "'+(data.titulo||'este libro')+'"?'))return;
    try{await deleteDoc(doc(db,'libros',id));mensaje()}catch(e){mensaje('No se pudo eliminar: '+e.message)}
  };
  actions.append(edit,del);card.append(actions)
 }
 return card
}
let modoFilas=false, ultimoSugerido=null;
function prepararFiltros(){
 const selector=$('v2-genero'),anterior=selector.value;
 const generos=[...new Set(visibles().map(x=>String(x.data.genero||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es'));
 selector.replaceChildren(new Option('Todos los géneros',''),...generos.map(g=>new Option(g,g)));
 selector.hidden=generos.length===0;
 selector.value=generos.includes(anterior)?anterior:'';
 $('v2-stats').textContent=libros.length+' libros · '+visibles().length+' visibles · '+libros.filter(x=>!x.data.portada).length+' sin portada · '+libros.filter(x=>!x.data.resumen).length+' sin resumen'
}
function render(){
 v3PaintSavedControl();
 if(paraTi?.active()){
  paraTi.render();
  return;
 }
 const q=$('buscar').value.trim(),buscando=!!(q||$('v2-genero').value);
 const filtered=filtrados(),total=filtered.length;
 $('volver-catalogo').hidden=!v3OnlySaved&&!buscando;
 $('rheading').textContent=v3OnlySaved?'Mi lista':buscando?'Resultados':'Catálogo';
 if(libros.length||isAdmin||publicCatalog){
  $('estado').textContent=total.toLocaleString('es-ES',{useGrouping:true})+(total===1?' libro':' libros')+(q?' · «'+q+'»':'');
 }
 $('rempty').hidden=!!total||!libros.length;
 $('rempty').textContent=v3OnlySaved&&!v3SavedBooks.size?'Todavía no tienes libros en tu lista. Abre una ficha y pulsa «Quiero leerlo».':'No hay coincidencias. Prueba con un apellido o con el número de registro completo.';
 $('rrandom').disabled=!total;
 const pageSize=Number($('por-pagina').value),pages=Math.ceil(total/pageSize);
 paginaActual=Math.max(1,Math.min(pages,paginaActual));
 const start=(paginaActual-1)*pageSize,grid=$('libros');
 $('rview').textContent=modoFilas?'Ver portadas':'Ver en filas';
 grid.classList.toggle('list',modoFilas);
 v3ClearRatingBadges(grid);
 grid.replaceChildren(...filtered.slice(start,start+pageSize).map((book,i)=>tarjeta(book,start+i)));
 const pager=$('paginacion-inferior');
 pager.hidden=pages<=1;
 const prev=element('button','box','← Anterior'),next=element('button','box','Siguiente →');
 prev.disabled=paginaActual===1;next.disabled=paginaActual>=pages;
 prev.onclick=()=>irPagina(paginaActual-1);next.onclick=()=>irPagina(paginaActual+1);
 pager.replaceChildren(prev,element('span','',paginaActual+' / '+pages),next)
}
function leaveSuggestions(){
 if(!paraTi?.active())return;
 paraTi.select(false);
 $('para-nav').setAttribute('aria-pressed','false');
 $('rall').setAttribute('aria-pressed','true');
}
function irPagina(n){
 paginaActual=n;render();$('rresults').scrollIntoView({block:'start'})
}
$('rform').onsubmit=e=>{e.preventDefault();leaveSuggestions();irPagina(1)};
$('rview').onclick=()=>{modoFilas=!modoFilas;render()};
$('rorder').onchange=()=>{
 const order=$('rorder').value;
 ordenActual=order.startsWith('author')?'autor':order.startsWith('title')?'titulo':'registro';
 ordenAsc=['asc','title','author'].includes(order);
 ordenarCatalogo();paginaActual=1;render()
};
for(const id of ['por-pagina','buscar','v2-genero']){
 $(id).addEventListener(id==='buscar'?'input':'change',()=>{leaveSuggestions();paginaActual=1;render()})
}
$('rrandom').onclick=()=>{
 const rows=filtrados();if(!rows.length)return;
 const others=rows.filter(b=>b.id!==ultimoSugerido);
 const summaries=others.filter(b=>String(b.data.resumen||'').trim());
 const pool=summaries.length?summaries:others.length?others:rows;
 const selected=pool[Math.floor(Math.random()*pool.length)];
 ultimoSugerido=selected.id;v3Detail(selected.data)
};
function volverCatalogo(){
 const modal=$('v3-detail');if(modal?.open)modal.close();
 $('rall').click();$('buscar').scrollIntoView({block:'center'})
}
$('volver-catalogo').onclick=volverCatalogo;

function actualizarSinRegistro(){const n=sinRegistro().length;$('sin-registro-estado').textContent=`${n} libro(s) sin número de registro, pendientes de asignar (las nuevas importaciones son visibles).`;const panel=$('sin-registro-lista');if(!panel.hidden){panel.replaceChildren();for(const item of sinRegistro()){const p=document.createElement('p');const b=document.createElement('button');b.className='secondary';b.textContent='Editar';b.onclick=()=>editar(item.id,item.data);p.append(document.createTextNode(`${repararTexto(item.data.titulo)||'Sin título'} — ${repararTexto(item.data.autor)||'Sin autor'} `),b);panel.append(p)}}}
$('ver-sin-registro').onclick=()=>{const panel=$('sin-registro-lista');panel.hidden=!panel.hidden;actualizarSinRegistro()};
const catalogCacheKey='nri-catalog-cache-v1';
const publicCatalogKey='nri-public-catalog-v1';
let catalogStop=null,publicCatalog=null,publicLoad=null,publicPollAt=0,adminRowsReady=false;
function aplicarCatalogo(rows){libros=rows;ordenarCatalogo();prepararFiltros();render();actualizarSinRegistro()}
function publicRow(x){
 const d=x?.data,id=x?.id;
 if(typeof id!=='string'||!id||id.includes('/')||id.length>1500||!d||typeof d.titulo!=='string'||!d.titulo.trim())return null;
 const fields={};
 for(const k of ['titulo','autor','genero','ubicacion','resumen'])fields[k]=k==='ubicacion'?String(d[k]??''):typeof d[k]==='string'?d[k]:'';
 fields.portada=typeof d.portada==='string'&&/^https:\/\//i.test(d.portada)?d.portada:'';
 return {id,data:fields};
}
function publicCatalogPayload(rows,time=new Date()){
 const publicRows=rows.map(publicRow).filter(Boolean);
 if(!publicRows.length)throw Error('No hay libros válidos para exportar.');
 return {version:1,fecha:time.toISOString(),rows:publicRows};
}
function validatePublicCatalog(value){
 if(value?.version!==1||typeof value.fecha!=='string'||!Number.isFinite(Date.parse(value.fecha))||!Array.isArray(value.rows)||!value.rows.length||value.rows.length>20000)throw Error('La copia del catálogo no es válida.');
 const rows=value.rows.map(publicRow),ids=new Set(rows.map(x=>x?.id));
 if(rows.some(x=>!x)||ids.size!==rows.length)throw Error('La copia contiene libros incorrectos o repetidos.');
 return {version:1,fecha:value.fecha,rows};
}
function publicCatalogStatus(cached=false){
 const x=publicCatalog;if(!x)return;
 $('nri-cache-status').textContent=(cached?'Copia guardada del ':'Catálogo publicado el ')+new Date(x.fecha).toLocaleString('es-ES');
}
function applyPublicCatalog(cached=false){
 if(isAdmin||!publicCatalog)return;
 aplicarCatalogo(publicCatalog.rows.slice());publicCatalogStatus(cached);
}
async function loadPublicCatalog(){
 if(isAdmin)return;
 if(publicLoad)return publicLoad;
 const request=(async()=>{
  try{
   const doc=validatePublicCatalog(await readPublicJSON('./catalogo.json',25000));
   publicPollAt=Date.now();publicCatalog=doc;
   try{localStorage.setItem(publicCatalogKey,JSON.stringify(doc))}catch{}
   if(!isAdmin)applyPublicCatalog(!navigator.onLine);
  }catch{
   if(isAdmin)return;
   if(publicCatalog)applyPublicCatalog(true);
   else {
    const status=paraTi?.active() ? $('para-info') : $('estado');
    status.textContent='No se pudo descargar el catálogo. ';
    const retry=element('button','box','Reintentar');
    retry.onclick=()=>{status.textContent='Cargando los libros…';loadPublicCatalog()};
    status.append(retry);
   }
  }
 })();
 publicLoad=request;
 try{await request}finally{if(publicLoad===request)publicLoad=null}
}
try{publicCatalog=validatePublicCatalog(JSON.parse(localStorage.getItem(publicCatalogKey)||'null'));applyPublicCatalog(true)}catch{}
loadPublicCatalog();
function conectarCatalogo(){
 if(!isAdmin||catalogStop)return;
 catalogStop=onSnapshot(booksRef,{includeMetadataChanges:true},snap=>{
  if(!isAdmin)return;
  const rows=snap.docs.map(d=>({id:d.id,data:d.data()}));
  aplicarCatalogo(rows);
  adminRowsReady=!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites;
  $('nri-public-export').disabled=!adminRowsReady||!rows.length;
  if(adminRowsReady)try{localStorage.setItem(catalogCacheKey,JSON.stringify({rows,time:Date.now()}));mostrarCache()}catch{}
 },e=>{
  catalogStop=null;adminRowsReady=false;$('nri-public-export').disabled=true;
  $('nri-cache-status').textContent='No se pudo actualizar el catálogo de administración.';
  mensaje('Firebase: '+(e.code==='resource-exhausted'?'Límite gratuito alcanzado. Inténtalo más tarde.':e.message));
 });
}
function changeCatalogRole(previous){
 if(isAdmin){
  if(!previous){aplicarCatalogo([]);$('nri-cache-status').textContent='Conectando con el catálogo de administración…'}
  conectarCatalogo();return;
 }
 if(catalogStop){catalogStop();catalogStop=null}
 adminRowsReady=false;$('nri-public-export').disabled=true;
 if(previous){if(publicCatalog)applyPublicCatalog(true);else aplicarCatalogo([])}
 if(!publicCatalog||Date.now()-publicPollAt>300000)loadPublicCatalog();
}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)return;
 if(isAdmin){if(!catalogStop)conectarCatalogo();return}
 if(Date.now()-publicPollAt>300000)loadPublicCatalog();
});
function mostrarCache(){if(!isAdmin){publicCatalogStatus(!navigator.onLine);return}try{const x=JSON.parse(localStorage.getItem(catalogCacheKey)||'null');if(x?.time)$('nri-cache-status').textContent='Última actualización: '+new Date(x.time).toLocaleString('es-ES')}catch{}}
$('nri-refresh').onclick=()=>{
 if(!navigator.onLine){$('nri-cache-status').textContent='Sin conexión. Se conserva el catálogo guardado.';return}
 if(isAdmin){if(catalogStop){catalogStop();catalogStop=null}adminRowsReady=false;$('nri-public-export').disabled=true;conectarCatalogo();return}
 loadPublicCatalog();
};
$('nri-public-export').onclick=()=>{
 if(!isAdmin||!adminRowsReady)return;
 try{
  const snapshot=publicCatalogPayload(libros);
  const objectUrl=URL.createObjectURL(new Blob([JSON.stringify(snapshot)],{type:'application/json'}));
  const link=document.createElement('a');link.href=objectUrl;link.download='catalogo.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);
  $('v2-export-status').textContent=snapshot.rows.length+' fichas públicas exportadas. El catálogo no cambia hasta publicar el archivo.';
 }catch(e){$('v2-export-status').textContent=e.message}
};
if('serviceWorker' in navigator)navigator.serviceWorker.register('./biblioteca-sw.js').catch(()=>{});
$('nri-offline').onclick=async()=>{const b=$('nri-offline'),s=$('nri-cache-status');if(!('caches' in window)||!navigator.onLine){s.textContent='Necesitas conexión y un navegador compatible.';return}if(!libros.length){s.textContent='Espera a que se cargue el catálogo.';return}b.disabled=true;try{if(navigator.storage?.persist)await navigator.storage.persist().catch(()=>false);const cache=await caches.open('nri-images-v1');const urls=[...new Set(libros.map(x=>urlSegura(x.data.portada)).filter(Boolean))];let done=0,ok=0;for(let i=0;i<urls.length;i+=5){await Promise.allSettled(urls.slice(i,i+5).map(async url=>{try{const req=new Request(url,{mode:'no-cors',credentials:'omit'});if(!await cache.match(req)){const res=await fetch(req,{signal:AbortSignal.timeout(15000)});if(!res.ok&&res.type!=='opaque')throw Error();await cache.put(req,res)}ok++}catch{}finally{done++;s.textContent='Portadas guardadas: '+ok+' / '+urls.length+' · Procesadas: '+done}}))}s.textContent='Descarga terminada: '+ok+' de '+urls.length+' portadas almacenadas o recibidas. Las respuestas externas opacas no pueden verificarse.'}catch(e){s.textContent='Descarga interrumpida: '+e.message}finally{b.disabled=false}};
mostrarCache();

let genreProposals=[];
function clasificarCategoria(c){const s=normalizar(c);if(!s)return '';if(/\b(thriller|suspense|suspenso|psychological thriller)\b/.test(s))return 'Thriller';if(/\b(crime|detective|mystery|policiac|noir|novela negra)\b/.test(s))return 'Novela negra y misterio';if(/\b(historical fiction|historical novel|novela historica|fiction historical)\b/.test(s))return 'Novela histórica';if(/\b(science fiction|ciencia ficcion|sci fi)\b/.test(s))return 'Ciencia ficción';if(/\b(fantasy|fantasia)\b/.test(s))return 'Fantasía';if(/\b(horror|terror)\b/.test(s))return 'Terror';if(/\b(romance|romantica|love stories)\b/.test(s))return 'Novela romántica';if(/\b(biograph|biograf|memoir|autobiograf)\b/.test(s))return 'Biografía';if(/\b(poetry|poesia)\b/.test(s))return 'Poesía';if(/\b(history|historia)\b/.test(s))return 'Historia';if(/\b(juvenile|young adult|juvenil)\b/.test(s))return 'Literatura juvenil';if(/\b(children|infantil)\b/.test(s))return 'Literatura infantil';if(/\b(essays|ensayo)\b/.test(s))return 'Ensayo';if(/\b(self help|autoayuda)\b/.test(s))return 'Autoayuda';if(/\b(travel|viajes)\b/.test(s))return 'Viajes';if(/\b(comics|graphic novels|comic)\b/.test(s))return 'Cómic';if(/\b(fiction|novela|literature|literatura)\b/.test(s))return 'Novela';return ''}
async function sugerirGenero(d){const t=limpiarTitulo(d.titulo),a=limpiarAutor(d.autor);if(!t||!a)return null;let matches=[];try{const g=await pedirJSON('https://www.googleapis.com/books/v1/volumes?q='+encodeURIComponent('intitle:'+t+' inauthor:'+a)+'&maxResults=8');for(const v of g?.items||[]){const x=v.volumeInfo||{},score=puntuacionLibro(t,a,x.title,x.authors,d.isbn,(x.industryIdentifiers||[]).map(y=>y.identifier));if(score>=88)for(const cat of x.categories||[]){const genero=clasificarCategoria(cat);if(genero)matches.push({genero,score,source:'Google Books'})}}}catch{}if(!matches.length){try{const o=await pedirJSON('https://openlibrary.org/search.json?title='+encodeURIComponent(t)+'&author='+encodeURIComponent(a)+'&limit=5&fields=title,author_name,subject,isbn');for(const x of o?.docs||[]){const score=puntuacionLibro(t,a,x.title,x.author_name,d.isbn,x.isbn||[]);if(score>=88)for(const sub of (x.subject||[]).slice(0,35)){const genero=clasificarCategoria(sub);if(genero)matches.push({genero,score,source:'Open Library'})}}}catch{}}matches.sort((x,y)=>y.score-x.score);return matches[0]||null}
$('genero-analizar').onclick=async()=>{if(!isAdmin)return;const btn=$('genero-analizar'),status=$('genero-progreso'),panel=$('genero-cambios');btn.disabled=true;$('genero-guardar').disabled=true;$('genero-todos').disabled=true;genreProposals=[];panel.replaceChildren();const pending=libros.filter(x=>!String(x.data.genero||'').trim());let done=0;try{for(const x of pending){if(!isAdmin)break;const suggestion=await sugerirGenero(x.data);done++;if(suggestion){const row=document.createElement('div'),check=document.createElement('input'),label=document.createElement('span'),field=document.createElement('input');check.type='checkbox';check.checked=true;field.value=suggestion.genero;field.setAttribute('aria-label','Género propuesto');label.textContent=(x.data.titulo||'Sin título')+' — '+(x.data.autor||'')+' ('+suggestion.source+') → ';row.append(check,label,field);panel.append(row);genreProposals.push({id:x.id,check,field})}status.textContent='Analizados '+done+' de '+pending.length+' · '+genreProposals.length+' propuestas';if(done%5===0)await new Promise(resolve=>setTimeout(resolve,400))}}catch(e){status.textContent='Análisis interrumpido: '+e.message}finally{btn.disabled=false;$('genero-todos').disabled=!genreProposals.length;$('genero-guardar').disabled=!genreProposals.length}};
$('genero-todos').onclick=()=>{if(isAdmin)for(const x of genreProposals)x.check.checked=true};
$('genero-guardar').onclick=async()=>{if(!isAdmin)return;const chosen=genreProposals.filter(x=>x.check.checked&&x.field.value.trim());if(!chosen.length){$('genero-progreso').textContent='Selecciona los géneros a guardar.';return}const btn=$('genero-guardar');btn.disabled=true;let done=0;try{for(let i=0;i<chosen.length;i+=200){const batch=writeBatch(db),part=chosen.slice(i,i+200);for(const x of part)batch.update(doc(db,'libros',x.id),{genero:x.field.value.trim()});await batch.commit();const changes=new Map(part.map(x=>[x.id,x.field.value.trim()]));for(const x of libros)if(changes.has(x.id))x.data={...x.data,genero:changes.get(x.id)};done+=part.length;ordenarCatalogo();render();try{localStorage.setItem(catalogCacheKey,JSON.stringify({rows:libros,time:Date.now()}));mostrarCache()}catch{}$('genero-progreso').textContent='Guardados '+done+' de '+chosen.length}genreProposals=[];$('genero-cambios').replaceChildren();$('genero-progreso').textContent='Géneros actualizados en Firebase: '+done}catch(e){$('genero-progreso').textContent='Guardados '+done+'. Error: '+e.message}finally{btn.disabled=false}};

let authorChanges=[];
const nriAuthorBackupKind='nri-respaldo-autores-v1';
let nriAuthorDownloaded='';
function nriAuthorSelection(changes){
 return changes.filter(x=>x.check.checked&&x.field.value.trim()&&x.field.value.trim()!==x.old)
  .flatMap(x=>x.ids.map(id=>({id,old:x.old,autor:x.field.value.trim()})))
  .sort((a,b)=>a.id.localeCompare(b.id));
}
function nriAuthorBackupFile(updates,date=new Date()){
 return {formato:nriAuthorBackupKind,fecha:date.toISOString(),cambios:updates.map(x=>({id:x.id,antes:x.old,despues:x.autor}))};
}
function nriAuthorPreviewRestore(rows,backup){
 const cleanText=(x,max)=>typeof x==='string'&&x.trim().length>0&&x.length<=max;
 if(backup?.formato!==nriAuthorBackupKind||!Array.isArray(backup.cambios)||!backup.cambios.length||backup.cambios.length>20000)throw Error('Elige un respaldo de autores de esta biblioteca.');
 const changes=new Map();
 for(const x of backup.cambios){
  if(!cleanText(x?.id,1500)||x.id.includes('/')||!cleanText(x.antes,2000)||!cleanText(x.despues,2000)||x.antes===x.despues||changes.has(x.id))throw Error('La copia contiene datos incorrectos o repetidos.');
  changes.set(x.id,x);
 }
 const result={restaurables:0,yaOriginales:0,requierenRevision:0,noEncontrados:changes.size};
 const copy=rows.map(row=>{
  const x=changes.get(row.id);if(!x)return row;
  result.noEncontrados--;
  if(row.data.autor===x.despues){result.restaurables++;return {...row,data:{...row.data,autor:x.antes}}}
  if(row.data.autor===x.antes)result.yaOriginales++;else result.requierenRevision++;
  return row;
 });
 return {copy,result};
}
function nriAuthorBackupControls(){
 const updates=nriAuthorSelection(authorChanges);
 $('autor-descargar-copia').disabled=!isAdmin||!updates.length;
 $('autor-aplicar').disabled=!isAdmin||!updates.length||JSON.stringify(updates)!==nriAuthorDownloaded;
}
$('autor-descargar-copia').onclick=()=>{
 if(!isAdmin)return;
 const updates=nriAuthorSelection(authorChanges);if(!updates.length)return;
 const backup=nriAuthorBackupFile(updates);
 const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;link.download='respaldo-autores-nri-'+backup.fecha.replace(/[:.]/g,'-')+'.json';
 document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
 nriAuthorDownloaded=JSON.stringify(updates);nriAuthorBackupControls();
 $('autor-progreso').textContent='Se ha solicitado la descarga. Comprueba que tienes el archivo antes de guardar.';
};
$('autor-verificar-copia').onchange=async e=>{
 const file=e.target.files?.[0],status=$('autor-copia-estado');if(!isAdmin||!file)return;
 try{
  if(file.size>5000000)throw Error('El archivo seleccionado es demasiado grande.');
  const backup=JSON.parse(await file.text());
  if(!isAdmin)return;
  const {result:r}=nriAuthorPreviewRestore(libros,backup);
  status.textContent=`Sin modificar libros: ${r.restaurables} se podrían restaurar, ${r.yaOriginales} ya tienen el nombre original, ${r.requierenRevision} requieren revisión y ${r.noEncontrados} no se encontraron.`;
 }catch(err){status.textContent=err instanceof SyntaxError?'El archivo no contiene un JSON válido.':err.message}
 finally{e.target.value=''}
};

function propuestaAutor(raw){let s=String(repararTexto(raw)||'').normalize('NFC').trim().replace(/\s+/g,' ');if(!s)return '';if(s.split(',').length===2&&!/\d|;|&/.test(s)){const [a,b]=s.split(',').map(x=>x.trim());if(a&&b)s=b+' '+a}if(s===s.toUpperCase()||s===s.toLowerCase())s=s.toLocaleLowerCase('es').replace(/(^|[\s-])(\p{L})/gu,(_,p,l)=>p+l.toLocaleUpperCase('es'));s=s.replace(/\b(De|Del|La|Las|Los|Y)\b/g,(x,i)=>i?x.toLowerCase():x);const known={'arturo perez reverte':'Arturo Pérez-Reverte','arturo perez-reverte':'Arturo Pérez-Reverte','ibon martin':'Ibon Martín','gabriel garcia marquez':'Gabriel García Márquez','carlos ruiz zafon':'Carlos Ruiz Zafón','ildefonso falcones':'Ildefonso Falcones','stephen king':'Stephen King'};return known[normalizar(s)]||s}
$('autor-revisar').onclick=()=>{if(!isAdmin)return;nriAuthorDownloaded='';authorChanges=[];const groups=new Map();for(const x of libros){const old=String(x.data.autor||'');if(!old.trim())continue;if(!groups.has(old))groups.set(old,[]);groups.get(old).push(x.id)}const panel=$('autor-cambios');panel.replaceChildren();for(const [old,ids] of groups){const next=propuestaAutor(old);if(!next||next===old)continue;const row=document.createElement('div'),check=document.createElement('input'),field=document.createElement('input'),label=document.createElement('span');check.type='checkbox';field.value=next;check.onchange=nriAuthorBackupControls;field.oninput=nriAuthorBackupControls;field.setAttribute('aria-label','Nombre corregido');label.textContent=old+' → ('+ids.length+' libros) ';row.append(check,label,field);panel.append(row);authorChanges.push({old,ids,check,field})}$('autor-progreso').textContent=authorChanges.length+' variantes con propuestas. Marca solo las correcciones verificadas.';nriAuthorBackupControls()};
$('autor-todos').onclick=()=>{if(isAdmin){for(const x of authorChanges)x.check.checked=true;nriAuthorBackupControls()}};$('autor-ninguno').onclick=()=>{if(isAdmin){for(const x of authorChanges)x.check.checked=false;nriAuthorBackupControls()}};$('autor-aplicar').onclick=async()=>{if(!isAdmin)return;const updates=nriAuthorSelection(authorChanges);const status=$('autor-progreso');if(!updates.length){status.textContent='Selecciona las correcciones que quieres guardar.';return}if(JSON.stringify(updates)!==nriAuthorDownloaded){status.textContent='Descarga primero la copia de esta selección.';nriAuthorBackupControls();return}const controls=['autor-aplicar','autor-revisar','autor-todos','autor-ninguno','autor-descargar-copia'];controls.forEach(id=>$(id).disabled=true);let n=0;try{try{localStorage.setItem('nri-author-backup-'+Date.now(),JSON.stringify(updates))}catch{}for(let i=0;i<updates.length;i+=200){const part=updates.slice(i,i+200),batch=writeBatch(db);for(const x of part)batch.update(doc(db,'libros',x.id),{autor:x.autor});status.textContent='Guardando '+n+' de '+updates.length+' libros…';await batch.commit();n+=part.length;const changed=new Map(part.map(x=>[x.id,x.autor]));for(const x of libros)if(changed.has(x.id))x.data={...x.data,autor:changed.get(x.id)};v3AuthorCache.clear();v3BioCache.clear();ordenarCatalogo();render();try{localStorage.setItem(catalogCacheKey,JSON.stringify({rows:libros,time:Date.now()}));mostrarCache()}catch{}status.textContent=n+' de '+updates.length+' libros actualizados'}$('autor-cambios').replaceChildren();authorChanges=[];nriAuthorDownloaded='';status.textContent='Completado: '+n+' libros actualizados en Firebase y en el catálogo.'}catch(e){status.textContent='Guardados '+n+' de '+updates.length+'. Error: '+e.message+'. Revisa de nuevo antes de reintentar.'}finally{controls.forEach(id=>$(id).disabled=false);nriAuthorBackupControls()}};

$('v3-admin-nav').onclick=()=>{if(isAdmin){$('v3-admin-exit').click();return;}const p=$('v3-admin-access');p.hidden=!p.hidden;$('v3-admin-nav').setAttribute('aria-expanded',String(!p.hidden));if(!p.hidden)p.scrollIntoView({block:'nearest'})};$('v3-admin-close').onclick=()=>{$('v3-admin-access').hidden=true;$('v3-admin-nav').setAttribute('aria-expanded','false')};$('v3-admin-open').onclick=()=>{if(!isAdmin)return;document.querySelector('[data-tab="catalogo"]').click();$('admin').scrollIntoView({behavior:'smooth',block:'start'})};$('login').onclick=async()=>{mensaje();try{await signInWithPopup(auth,provider)}catch(e){if(['auth/popup-blocked','auth/operation-not-supported-in-this-environment'].includes(e.code))await signInWithRedirect(auth,provider);else if(['auth/cancelled-popup-request','auth/popup-closed-by-user'].includes(e.code))mensaje('Acceso cancelado.');else mensaje(`Error de acceso: ${e.message}`)}};
function handleAccount(user){
 const previous=isAdmin;
 isAdmin=!!user&&user.uid===ADMIN_UID&&user.emailVerified===true;
 const bar=$('session-admin');
 if(bar)bar.hidden=!isAdmin;
 $('v3-admin-nav').textContent=isAdmin?'Salir de administrador':'Administrador';
 $('login').hidden=!!user;
 $('logout').hidden=!user;
 $('admin').hidden=!isAdmin;
 $('v3-admin-open').hidden=!isAdmin;
 $('v3-admin-status').textContent=isAdmin?'Acceso autorizado.':user?'Esta cuenta no tiene permisos de administrador.':'Identifícate con la cuenta autorizada.';
 $('noticias-admin').hidden=!isAdmin;
 if(previous&&!isAdmin){
  $('v3-admin-close').click();
  if($('v3-detail')?.open)$('v3-detail').close();
  if($('session-error'))$('session-error').hidden=true;
 }
 changeCatalogRole(previous);
 if(user&&!isAdmin)mensaje('Has iniciado sesión, pero esta cuenta no tiene permisos de administrador.');
 else mensaje();
 render();actualizarSinRegistro();mostrarNoticias();
 if(isAdmin)cargarIntentadosNube();
}
async function leaveAdmin(){
 if(!isAdmin||!auth)return;
 const buttons=[$('session-exit'),$('v3-admin-exit'),$('v3-admin-nav'),$('logout')].filter(Boolean);
 if(buttons.some(b=>b.disabled))return;
 const error=$('session-error');
 if(error)error.hidden=true;
 for(const button of buttons)button.disabled=true;
 try{
  await signOut(auth);
 }catch(e){
  const msg='No se pudo cerrar la sesión. Vuelve a pulsar «Salir de administrador».';
  if(error){error.textContent=msg;error.hidden=false}
  else mensaje(msg);
  return;
 }finally{
  for(const button of buttons)button.disabled=false;
 }
 $('v3-admin-close').click();
 $('rall').click();
 window.scrollTo({top:0,behavior:'instant'});
 $('rall').focus({preventScroll:true});
}
$('logout').onclick=()=>isAdmin?leaveAdmin():signOut(auth);
$('v3-admin-exit').onclick=leaveAdmin;
if($('session-exit'))$('session-exit').onclick=leaveAdmin;
function resetForm(){$('formulario').reset();$('docid').value='';$('formulario').hidden=true;$('ver-portada').hidden=true;$('portada-estado').textContent=''}
$('nuevo').onclick=()=>{resetForm();$('formulario').hidden=false;$('titulo').focus()};$('cancelar').onclick=resetForm;
function editar(id,data){$('docid').value=id;for(const key of ['titulo','autor','genero','ubicacion','portada','resumen'])$(key).value=data[key]||'';$('estado-ejemplar').value=estadoEjemplar(data);$('formulario').hidden=false;$('formulario').scrollIntoView({behavior:'smooth'})}
$('formulario').onsubmit=async e=>{e.preventDefault();if(!isAdmin)return mensaje('No tienes permisos de administrador.');const data={};for(const key of ['titulo','autor','genero','ubicacion','portada','resumen'])data[key]=$(key).value.trim();data.estadoEjemplar=$('estado-ejemplar').value;if(data.portada&&!/^https:\/\//i.test(data.portada))return mensaje('La portada debe ser una URL https:// válida.');if(!tieneRegistro(data)&&!confirm('Este libro no tiene un número de registro válido y quedará oculto del catálogo público. ¿Guardar de todas formas?'))return;$('guardar').disabled=true;try{if($('docid').value)await updateDoc(doc(db,'libros',$('docid').value),data);else await addDoc(booksRef,data);resetForm();mensaje()}catch(err){mensaje(`No se pudo guardar: ${err.message}`)}finally{$('guardar').disabled=false}};
// Metadatos bibliográficos: candidatos ponderados y coincidencias conservadoras.
const STOPWORDS=new Set(['el','la','los','las','un','una','unos','unas','de','del','al','y','e','o','en','con','por','para','sin','sobre','entre','the','of','and','a']);
function limpiarTitulo(t){let s=texto(repararTexto(t));const m=s.match(/^(.+?),\s*(el|la|los|las|un|una)$/i);if(m)s=`${m[2]} ${m[1]}`;return s.replace(/\s*\([^)]*(edici[oó]n|tomo|volumen|colecci[oó]n)[^)]*\)/gi,'').replace(/\s+/g,' ').trim()}
function limpiarAutor(a){let s=texto(repararTexto(a)).replace(/\([^)]*\)/g,'').replace(/\b\d{4}\s*[-–]\s*\d{0,4}\b/g,'').trim();if(/^(varios|anonimo|an[oó]nimo|desconocido|aa\.?\s*vv\.?|vv\.?\s*aa\.?)$/i.test(s))return '';if(s.includes(',')){const p=s.split(',').map(x=>x.trim()).filter(Boolean);if(p.length===2)s=`${p[1]} ${p[0]}`}return s.trim()}
function palabras(s){return normalizar(s).split(' ').filter(p=>p.length>1&&!STOPWORDS.has(p))}
function similitud(a,b){const x=[...new Set(palabras(a))],y=[...new Set(palabras(b))];if(!x.length||!y.length)return 0;const comunes=x.filter(w=>y.includes(w)).length;return 2*comunes/(x.length+y.length)}
function puntuacionLibro(t,a,tt,autores,isbn,ids=[]){
 const tx=normalizar(limpiarTitulo(t)),ty=normalizar(limpiarTitulo(tt));if(!tx||!ty)return -1;
 const tituloExacto=tx===ty,st=similitud(tx,ty);
 if(!tituloExacto&&(st<0.83||palabras(tx).length===1&&st<1))return -1;
 const autor=normalizar(limpiarAutor(a));let sa=0;
 if(autor){const lista=(Array.isArray(autores)?autores:[autores]).filter(Boolean);sa=Math.max(0,...lista.map(x=>{const n=normalizar(limpiarAutor(x));return n===autor?1:similitud(autor,n)}));if(sa<0.72)return -1}
 const isbnLimpio=String(isbn||'').replace(/[^0-9X]/gi,'').toUpperCase();const coincideISBN=isbnLimpio.length>=10&&ids.some(x=>String(x).replace(/[^0-9X]/gi,'').toUpperCase()===isbnLimpio);
 return Math.round((tituloExacto?75:st*70)+(autor?sa*24:0)+(coincideISBN?45:0));
}
function limpiarDescripcion(s){const d=new DOMParser().parseFromString(String(s||''),'text/html');return (d.body.textContent||'').replace(/\s+/g,' ').trim().slice(0,2000)}
function resumenValido(s){const t=limpiarDescripcion(s);return t.length>=90&&!/^(sin descripci[oó]n|no description|descripci[oó]n no disponible)/i.test(t)?t:''}
function urlSegura(u){let s=String(u||'').replace(/^http:/i,'https:').replace(/&edge=curl/g,'');try{const url=new URL(s);return url.protocol==='https:'?url.href:''}catch{return ''}}
const cacheMetadatos=new Map();let googleBloqueadoHasta=0;
async function pedirJSON(url){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);try{const r=await fetch(url,{signal:controller.signal});if(r.status===429){if(url.includes('googleapis.com'))googleBloqueadoHasta=Date.now()+120000;return null}if(!r.ok)return null;return await r.json()}finally{clearTimeout(timer)}}
function comprobarCubierta(url){return new Promise(resolve=>{const img=new Image();const timer=setTimeout(()=>resolve(false),7000);img.referrerPolicy='no-referrer';img.onload=()=>{clearTimeout(timer);resolve(img.naturalWidth>=70&&img.naturalHeight>=90)};img.onerror=()=>{clearTimeout(timer);resolve(false)};img.src=url})}
async function buscarMetadatos(titulo,autor,isbn='',tipo='portada'){
 const t=limpiarTitulo(titulo),a=limpiarAutor(autor),n=String(isbn||'').replace(/[^0-9X]/gi,'');if(!t)return '';
 const clave=JSON.stringify([normalizar(t),normalizar(a),n,tipo]);if(cacheMetadatos.has(clave))return cacheMetadatos.get(clave);
 const candidatos=[];const agregar=(nombre,autores,ids,valor,fuente)=>{const score=puntuacionLibro(t,a,nombre,autores,n,ids);if(score<0)return;const v=tipo==='portada'?urlSegura(valor):resumenValido(valor);if(!v)return;candidatos.push({valor:v,score:score+(fuente==='Google Books'?3:fuente==='Open Library'?2:0),fuente})};
 const terminos=[`${t} ${a}`.trim(),`${t} ${normalizar(a).split(' ').slice(-1).join(' ')}`.trim(),t].filter((v,i,arr)=>arr.indexOf(v)===i);
 // Consulta ISBN cuando está disponible, pero no acepta una edición sin validar título y autor.
 if(n.length===10||n.length===13){
  try{const d=await pedirJSON(`https://openlibrary.org/isbn/${encodeURIComponent(n)}.json`);if(d){let autores=[];for(const x of (d.authors||[]).slice(0,3)){if(x.name)autores.push(x.name);else if(/^\/authors\/OL\w+A$/.test(x.key||'')){const ad=await pedirJSON(`https://openlibrary.org${x.key}.json`);if(ad?.name)autores.push(ad.name)}}const edicionIds=[...(d.isbn_10||[]),...(d.isbn_13||[])];if(tipo==='portada'&&d.covers?.[0])agregar(d.title,autores,edicionIds,`https://covers.openlibrary.org/b/id/${d.covers[0]}-L.jpg?default=false`,'Open Library');if(tipo==='resumen'&&d.description)agregar(d.title,autores,edicionIds,typeof d.description==='string'?d.description:d.description.value,'Open Library')}}catch(e){console.warn('ISBN Open Library',e)}
 }
 for(const term of terminos){try{const d=await pedirJSON(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=ebook&entity=ebook&country=es&limit=50`);for(const x of d?.results||[])agregar(x.trackName,[x.artistName],[],tipo==='portada'?String(x.artworkUrl100||'').replace('100x100bb','600x600bb'):x.description,'Apple Books')}catch(e){console.warn('Apple Books',e)}}
 if(Date.now()>googleBloqueadoHasta){const qs=[n.length>=10?`isbn:${n}`:null,`intitle:${t}${a?' inauthor:'+a:''}`,`${t} ${a}`.trim(),`intitle:${t}`].filter(Boolean);for(const q of qs){try{const d=await pedirJSON(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=40`);for(const x of d?.items||[]){const v=x.volumeInfo||{};agregar(v.title,v.authors,(v.industryIdentifiers||[]).map(z=>z.identifier),tipo==='portada'?(v.imageLinks?.extraLarge||v.imageLinks?.large||v.imageLinks?.medium||v.imageLinks?.thumbnail||v.imageLinks?.smallThumbnail):v.description,'Google Books')}}catch(e){console.warn('Google Books',e)}}}
 for(const term of terminos){try{const d=await pedirJSON(`https://openlibrary.org/search.json?q=${encodeURIComponent(term)}&limit=30&fields=key,title,author_name,cover_i,isbn,first_sentence`);const docs=(d?.docs||[]).map(x=>({x,score:puntuacionLibro(t,a,x.title,x.author_name,n,x.isbn||[])})).filter(x=>x.score>=0).sort((a,b)=>b.score-a.score);for(const {x} of docs.slice(0,tipo==='resumen'?5:30)){if(tipo==='portada'&&x.cover_i)agregar(x.title,x.author_name,x.isbn||[],`https://covers.openlibrary.org/b/id/${x.cover_i}-L.jpg?default=false`,'Open Library');if(tipo==='resumen'){let desc=x.first_sentence;if(Array.isArray(desc))desc=desc.join(' ');if(/^\/works\/OL\d+W$/.test(x.key||'')){try{const work=await pedirJSON(`https://openlibrary.org${x.key}.json`);desc=typeof work?.description==='string'?work.description:work?.description?.value||desc}catch(e){console.warn('Open Library work',e)}}agregar(x.title,x.author_name,x.isbn||[],desc,'Open Library')}}}catch(e){console.warn('Open Library',e)}}
 candidatos.sort((a,b)=>b.score-a.score||(tipo==='resumen'?b.valor.length-a.valor.length:0));
 // Sin autor fiable se exige título exacto; los resultados dudosos se dejan para revisión manual.
 let elegido='';for(const candidato of candidatos.filter(x=>x.score>=(a?88:75)).slice(0,8)){if(tipo==='resumen'||await comprobarCubierta(candidato.valor)){elegido=candidato.valor;break}}
 if(cacheMetadatos.size>250)cacheMetadatos.clear();if(elegido)cacheMetadatos.set(clave,elegido);return elegido;
}
const buscarCubierta=(t,a,isbn='')=>buscarMetadatos(t,a,isbn,'portada');
const buscarResumen=(t,a,isbn='')=>buscarMetadatos(t,a,isbn,'resumen');
$('buscar-portada').onclick=async()=>{const t=$('titulo').value.trim(),a=$('autor').value.trim();if(!t)return $('portada-estado').textContent='Escribe primero el título.';const boton=$('buscar-portada');boton.disabled=true;$('portada-estado').textContent='Comparando portadas en varias fuentes...';try{const url=await buscarCubierta(t,a);if(url){$('portada').value=url;$('ver-portada').href=url;$('ver-portada').hidden=false;$('portada-estado').textContent='Portada candidata encontrada. Comprueba que corresponde a la obra y edición antes de guardar.'}else $('portada-estado').textContent='No hay coincidencias suficientemente fiables. Prueba Google Imágenes.'}catch(e){$('portada-estado').textContent='Error: '+e.message}finally{boton.disabled=false}};
$('buscar-resumen').onclick=async()=>{const t=$('titulo').value.trim(),a=$('autor').value.trim();if(!t)return $('portada-estado').textContent='Escribe primero el título.';if($('resumen').value.trim()&&!confirm('Ya existe una descripción. ¿Quieres sustituirla por otra encontrada en Internet?'))return;const boton=$('buscar-resumen');boton.disabled=true;$('portada-estado').textContent='Comparando resúmenes en varias fuentes...';try{const resumen=await buscarResumen(t,a);if(resumen){$('resumen').value=resumen;$('portada-estado').textContent='Resumen candidato encontrado. Revísalo antes de guardar.'}else $('portada-estado').textContent='No se encontró un resumen suficientemente completo y fiable.'}catch(e){$('portada-estado').textContent='Error: '+e.message}finally{boton.disabled=false}};
$('google-imagenes').onclick=()=>window.open('https://www.google.com/search?tbm=isch&q='+encodeURIComponent($('titulo').value+' '+$('autor').value+' portada libro'),'_blank','noopener');
$('buscar-editoriales').onclick=()=>window.open('https://www.google.com/search?q='+encodeURIComponent($('titulo').value+' '+$('autor').value+' (site:planetadelibros.com OR site:penguinlibros.com OR site:anagrama-ed.es)'),'_blank','noopener');
$('buscar-librerias').onclick=()=>window.open('https://www.google.com/search?q='+encodeURIComponent($('titulo').value+' '+$('autor').value+' (site:casadellibro.com OR site:todostuslibros.com)'),'_blank','noopener');
function leerIntentos(clave){try{const a=JSON.parse(localStorage.getItem(clave)||'[]');return new Set(Array.isArray(a)?a:[])}catch{return new Set()}}
const portadasIntentadas=leerIntentos('nri_portadas_intentadas'),resumenesIntentados=leerIntentos('nri_resumenes_intentados');

let nubeDisponible=true;
let guardadoNube=Promise.resolve();
async function cargarIntentadosNube(){
  if(!isAdmin||!nubeDisponible)return;
  try{const snap=await getDoc(intentadosRef);if(snap.exists()){
    for(const id of snap.data().portadas||[])portadasIntentadas.add(id);
    for(const id of snap.data().resumenes||[])resumenesIntentados.add(id);
  }}catch(e){nubeDisponible=false;console.warn('Historial en nube no disponible:',e)}
}
function guardarIntentados(){
  try{localStorage.setItem('nri_portadas_intentadas',JSON.stringify([...portadasIntentadas]));localStorage.setItem('nri_resumenes_intentados',JSON.stringify([...resumenesIntentados]))}catch{}
  if(isAdmin&&nubeDisponible){
    const datos={portadas:[...portadasIntentadas],resumenes:[...resumenesIntentados]};
    guardadoNube=guardadoNube.catch(()=>{}).then(()=>setDoc(intentadosRef,datos)).catch(e=>{nubeDisponible=false;console.warn('No se pudo guardar historial en la nube:',e)});
  }
  return guardadoNube;
}
let busquedaActiva=false,detener=false;
function controlesBusqueda(activa){busquedaActiva=activa;$('portadas-masivas').disabled=activa;$('resumenes-masivos').disabled=activa;$('detener-busqueda').disabled=!activa;$('reiniciar-intentos').disabled=activa}
$('detener-busqueda').onclick=()=>{detener=true;$('detener-busqueda').disabled=true};
$('reiniciar-intentos').onclick=()=>{if(!confirm('¿Permitir volver a buscar los libros que ya se intentaron sin resultado? No se borrarán portadas ni resúmenes existentes.'))return;cacheMetadatos.clear();googleBloqueadoHasta=0;portadasIntentadas.clear();resumenesIntentados.clear();guardarIntentados();$('portadas-estado').textContent='Historial de intentos reiniciado.';$('resumenes-estado').textContent='Historial de intentos reiniciado.'};
async function busquedaMasiva(tipo){if(!isAdmin||busquedaActiva)return;await cargarIntentadosNube();const esPortada=tipo==='portada',estado=$(esPortada?'portadas-estado':'resumenes-estado'),intentados=esPortada?portadasIntentadas:resumenesIntentados;const faltantes=visibles().filter(x=>x.data.titulo&&!(esPortada?x.data.portada:x.data.resumen)&&!intentados.has(x.id));if($('priorizar-recientes').checked)faltantes.sort((a,b)=>(Number(b.data.ubicacion)||0)-(Number(a.data.ubicacion)||0));if(!faltantes.length){estado.textContent='No quedan libros pendientes de esta búsqueda. Si deseas repetir los intentos fallidos, usa «Permitir volver a buscar».';return}if(!confirm(`Se buscarán ${faltantes.length} ${esPortada?'portadas':'resúmenes'} pendientes, uno a uno. Puede tardar horas. Mantén la pestaña abierta. ¿Empezar?`))return;controlesBusqueda(true);detener=false;let guardados=0,errores=0,procesados=0;try{for(const item of faltantes){if(detener||!isAdmin)break;estado.textContent=`Buscando ${procesados+1} de ${faltantes.length}: ${texto(item.data.titulo).slice(0,40)} · Guardados: ${guardados} · Errores: ${errores}`;try{const resultado=esPortada?await buscarCubierta(item.data.titulo,item.data.autor,item.data.isbn):await buscarResumen(item.data.titulo,item.data.autor,item.data.isbn);if(resultado){await updateDoc(doc(db,'libros',item.id),esPortada?{portada:resultado}:{resumen:resultado});guardados++}intentados.add(item.id)}catch(e){errores++;console.warn('Búsqueda de metadatos:',e)}procesados++;if(procesados%20===0)await guardarIntentados();await new Promise(r=>setTimeout(r,750))}await guardarIntentados();estado.textContent=`${detener?'Búsqueda detenida':'Búsqueda terminada'}: ${procesados} revisados, ${guardados} ${esPortada?'portadas':'resúmenes'} guardados, ${errores} errores.`}finally{controlesBusqueda(false)}}
$('portadas-masivas').onclick=()=>busquedaMasiva('portada');$('resumenes-masivos').onclick=()=>busquedaMasiva('resumen');
let sheetPromise;function cargarExcel(){return sheetPromise??=import('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm')}
function disponible(x){if(typeof x==='boolean')return x;const v=texto(x).toLowerCase();if(['sí','si','true','1','disponible','libre'].includes(v))return true;if(['no','false','0','prestado','ocupado','indisponible'].includes(v))return false;return null}
$('excel').onchange=async()=>{pendientes=[];$('importar').disabled=true;$('preview').textContent='Leyendo archivo...';$('progreso').textContent='';const file=$('excel').files?.[0];if(!file)return;if(file.size>8*1024*1024)return $('preview').textContent='El archivo supera los 8 MB.';try{const XLSX=await cargarExcel(),book=XLSX.read(await file.arrayBuffer(),{type:'array'}),rows=XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]],{defval:''}),seen=new Set(libros.map(x=>normalizarClave(x.data.titulo)+'|'+normalizarClave(x.data.autor)));let repetidos=0;for(const row of rows){const n={};for(const [k,v] of Object.entries(row))n[normalizarClave(k)]=v;const data={titulo:texto(n.titulo||n.title),autor:texto(n.autor||n.author),genero:texto(n.genero||n.categoria),ubicacion:texto(n.ubicacion||n.localizacion||n.numeroregistro||n.registro),portada:texto(n.portada||n.imagen||n.urlportada),resumen:texto(n.resumen||n.sinopsis),estadoEjemplar:(n.disponible===''||n.disponible===undefined)&&(n.estado===''||n.estado===undefined)?'desconocido':(disponible(n.disponible??n.estado)===true?'disponible':disponible(n.disponible??n.estado)===false?'prestado':'desconocido')};if(!data.titulo)continue;if(data.portada&&!/^https:\/\//i.test(data.portada))data.portada='';const key=normalizarClave(data.titulo)+'|'+normalizarClave(data.autor);if(seen.has(key)){repetidos++;continue}seen.add(key);pendientes.push(data)}const container=$('preview');container.replaceChildren();const p=document.createElement('p');p.textContent=`${pendientes.length} libros nuevos listos. ${repetidos} duplicados omitidos. ${pendientes.filter(x=>!tieneRegistro(x)).length} sin registro (visibles en el catálogo).`;container.append(p);const table=document.createElement('table'),head=document.createElement('tr');for(const h of ['Título','Autor','Género','N.º de registro']){const th=document.createElement('th');th.textContent=h;head.append(th)}table.append(head);for(const data of pendientes.slice(0,20)){const tr=document.createElement('tr');for(const k of ['titulo','autor','genero','ubicacion']){const td=document.createElement('td');td.textContent=data[k];tr.append(td)}table.append(tr)}container.append(table);$('importar').disabled=!pendientes.length||!isAdmin}catch(e){$('preview').textContent='No se pudo leer el Excel: '+e.message}};
$('importar').onclick=async()=>{if(!isAdmin||!pendientes.length)return;if(!confirm(`¿Guardar ${pendientes.length} libros nuevos en Firebase?`))return;$('importar').disabled=true;let guardados=0;try{for(let i=0;i<pendientes.length;i+=400){const batch=writeBatch(db);for(const data of pendientes.slice(i,i+400))batch.set(doc(booksRef),{...data,altaCatalogo:serverTimestamp()});await batch.commit();guardados+=Math.min(400,pendientes.length-i);$('progreso').textContent=`Guardados ${guardados} de ${pendientes.length}`}pendientes=[];$('excel').value='';$('preview').textContent='Importación completada.'}catch(e){$('progreso').textContent=`Se guardaron ${guardados} libros antes del error: ${e.message}`}};
$('registros-excel').onchange=async()=>{cambiosRegistro=[];$('registros-guardar').disabled=true;$('registros-preview').textContent='Leyendo registros...';$('registros-progreso').textContent='';const file=$('registros-excel').files?.[0];if(!file)return;if(file.size>8*1024*1024)return $('registros-preview').textContent='Archivo demasiado grande.';try{const XLSX=await cargarExcel(),wb=XLSX.read(await file.arrayBuffer(),{type:'array'}),rows=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{defval:''});const key=(a,b)=>normalizarClave(repararTexto(texto(a)))+'|'+normalizarClave(repararTexto(texto(b)));const byBook=new Map();for(const book of libros){const k=key(book.data.titulo,book.data.autor);if(!byBook.has(k))byBook.set(k,[]);byBook.get(k).push(book)}const byExcel=new Map();let sinNumero=0;for(const row of rows){const n={};for(const [k,v] of Object.entries(row))n[normalizarClave(k)]=v;const titulo=texto(n.titulo||n.title),autor=texto(n.autor||n.author),numero=texto(n.ubicacion??n.numeroregistro??n.registro);if(!titulo||!autor||!numero){sinNumero++;continue}const k=key(titulo,autor);if(!byExcel.has(k))byExcel.set(k,[]);byExcel.get(k).push(numero)}let ambiguos=0,sinCoincidencia=0,yaCorrectos=0;for(const [k,numeros] of byExcel){const found=byBook.get(k)||[];if(!found.length){sinCoincidencia++;continue}if(found.length!==1||numeros.length!==1){ambiguos++;continue}const libro=found[0],numero=numeros[0];if(texto(libro.data.ubicacion)===numero){yaCorrectos++;continue}cambiosRegistro.push({id:libro.id,titulo:libro.data.titulo,numero})}$('registros-preview').textContent=`${cambiosRegistro.length} números para actualizar. ${yaCorrectos} ya correctos. ${ambiguos} ambiguos. ${sinCoincidencia} sin coincidencia. ${sinNumero} filas incompletas.`;$('registros-guardar').disabled=!isAdmin||!cambiosRegistro.length}catch(e){$('registros-preview').textContent='No se pudo leer el Excel: '+e.message}};
$('registros-guardar').onclick=async()=>{if(!isAdmin||!cambiosRegistro.length)return;if(!confirm(`¿Actualizar ${cambiosRegistro.length} números de registro? No se modificarán portadas ni resúmenes.`))return;$('registros-guardar').disabled=true;let hechos=0;try{for(let i=0;i<cambiosRegistro.length;i+=400){const batch=writeBatch(db),parte=cambiosRegistro.slice(i,i+400);for(const c of parte)batch.update(doc(db,'libros',c.id),{ubicacion:c.numero});await batch.commit();hechos+=parte.length;$('registros-progreso').textContent=`Actualizados ${hechos} de ${cambiosRegistro.length}`}cambiosRegistro=[];$('registros-excel').value='';$('registros-preview').textContent='Actualización completada.'}catch(e){$('registros-progreso').textContent=`Actualizados ${hechos} antes del error: ${e.message}`}};
for(const btn of document.querySelectorAll('[data-tab]'))btn.addEventListener('click',()=>{
 const target=btn.dataset.tab,catalogo=target==='catalogo'||target==='lista'||target==='para';
 paraTi?.select(target==='para');

 $('tab-catalogo').hidden=!catalogo;
 for(const name of ['noticias','normas'])$('tab-'+name).hidden=name!==target;
 for(const b of document.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(b===btn));
 if(target==='noticias')cargarNoticiasAutomaticas();
 if(catalogo){
  v3OnlySaved=target==='lista';$('buscar').value='';$('v2-genero').value='';paginaActual=1;render()
 }
 try{activar_noticias(target==='noticias')}catch{$('noticias-estado').textContent='No se pudieron cargar las noticias de la biblioteca.'}
});
async function cargarNoticiasAutomaticas(){
 const estado=$('noticias-auto-estado'),lista=$('noticias-auto-lista');
 try{
  const r=await fetch('./noticias-auto.json',{cache:'default'});
  if(!r.ok)throw new Error('El archivo de noticias todavía no está publicado.');
  const datos=await r.json();if(!Array.isArray(datos.noticias))throw new Error('Formato de noticias no válido.');
  lista.replaceChildren();let count=0;
  for(const n of datos.noticias.slice(0,18)){
   const url=noticiaURL(n.url);if(!url||typeof n.titulo!=='string'||!n.titulo.trim())continue;
   const card=document.createElement('article');card.className='noticia-card noticia-auto-card';
   const body=document.createElement('div');body.className='noticia-content';
   const badge=document.createElement('span');badge.className='noticia-auto-badge';badge.textContent='Noticia externa';
   const h=document.createElement('h3');h.textContent=n.titulo.slice(0,180);
   const fuente=document.createElement('span');fuente.className='noticia-date';fuente.textContent=[String(n.fuente||'Fuente externa').slice(0,80),String(n.fecha||'').slice(0,10)].filter(Boolean).join(' · ');
   const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.className='noticia-link';a.textContent='Leer en el medio original';
   body.append(badge,h,fuente,a);card.append(body);lista.append(card);count++;
  }
  estado.textContent=count?`${count} titulares disponibles · Actualizado: ${String(datos.actualizado||'').slice(0,16).replace('T',' ')}`:'Todavía no hay titulares disponibles.';
 }catch(e){estado.textContent='No se pudieron cargar los titulares externos. Vuelve a abrir Noticias para reintentar.';console.warn('Noticias automáticas:',e)}
}


let noticiasActuales=[];
function noticiaURL(valor){try{const u=new URL(String(valor||''));return u.protocol==='https:'?u.href:''}catch{return ''}}
function limpiarNoticiaForm(){$('noticia-form').reset();$('noticia-id').value='';$('noticia-guardar').textContent='Publicar noticia';$('noticia-admin-estado').textContent=''}
$('noticia-cancelar').onclick=limpiarNoticiaForm;
$('noticia-form').addEventListener('submit',async e=>{
 e.preventDefault();if(!isAdmin)return;
 const titulo=$('noticia-titulo').value.trim(),resumen=$('noticia-resumen').value.trim(),categoria=$('noticia-categoria').value;
 const enlace=$('noticia-enlace').value.trim(),imagen=$('noticia-imagen').value.trim();
 if(!titulo||!resumen||titulo.length>160||resumen.length>900)return;
 if((enlace&&!noticiaURL(enlace))||(imagen&&!noticiaURL(imagen))){$('noticia-admin-estado').textContent='Los enlaces deben usar HTTPS.';return}
 const btn=$('noticia-guardar');btn.disabled=true;
 try{const data={titulo,resumen,categoria,enlace:noticiaURL(enlace),imagen:noticiaURL(imagen)};
  if($('noticia-id').value)await updateDoc(doc(db,'noticias',$('noticia-id').value),data);
  else await addDoc(noticiasRef,{...data,creado:serverTimestamp()});
  limpiarNoticiaForm();$('noticia-admin-estado').textContent='Noticia guardada.';
 }catch(err){$('noticia-admin-estado').textContent='No se pudo guardar: '+err.message}finally{btn.disabled=false}
});
function mostrarNoticias(){const lista=$('noticias-lista');lista.replaceChildren();$('noticias-estado').textContent=noticiasActuales.length?`${noticiasActuales.length} noticia(s) publicadas`:'Todavía no hay noticias publicadas. Vuelve pronto para descubrir novedades literarias.';
 for(const item of noticiasActuales){const d=item.data(),card=document.createElement('article');card.className='noticia-card';
  const visual=document.createElement('div');visual.className='noticia-visual';const imagen=noticiaURL(d.imagen);
  if(imagen){const img=document.createElement('img');img.loading='lazy';img.alt='Imagen de la noticia';img.referrerPolicy='no-referrer';img.src=imagen;img.onerror=()=>{visual.replaceChildren(document.createTextNode('📖'))};visual.append(img)}else visual.textContent='📖';
  const body=document.createElement('div');body.className='noticia-content';const category=document.createElement('span');category.className='noticia-category';category.textContent=d.categoria||'Literatura';
  const title=document.createElement('h3');title.textContent=d.titulo||'Sin título';const summary=document.createElement('p');summary.textContent=d.resumen||'';
  const date=document.createElement('span');date.className='noticia-date';const fecha=d.creado?.toDate?.();date.textContent=fecha?fecha.toLocaleDateString('es-ES',{day:'numeric',month:'long',year:'numeric'}):'Fecha pendiente';
  body.append(category,title,date,summary);const enlace=noticiaURL(d.enlace);if(enlace){const a=document.createElement('a');a.className='noticia-link';a.href=enlace;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Leer noticia completa';body.append(a)}
  if(isAdmin){const actions=document.createElement('div');actions.className='actions';const edit=document.createElement('button');edit.className='secondary';edit.textContent='Editar';edit.onclick=()=>{$('noticia-id').value=item.id;$('noticia-titulo').value=d.titulo||'';$('noticia-categoria').value=d.categoria||'Novedades';$('noticia-resumen').value=d.resumen||'';$('noticia-enlace').value=d.enlace||'';$('noticia-imagen').value=d.imagen||'';$('noticia-guardar').textContent='Guardar cambios';$('noticias-admin').scrollIntoView({behavior:'smooth'})};
  const del=document.createElement('button');del.className='danger';del.textContent='Eliminar';del.onclick=async()=>{if(!confirm('¿Eliminar esta noticia?'))return;try{await deleteDoc(doc(db,'noticias',item.id))}catch(err){$('noticia-admin-estado').textContent='Error: '+err.message}};actions.append(edit,del);body.append(actions)}
  card.append(visual,body);lista.append(card)
 }
}
let stop_noticias=null;function activar_noticias(active){if(active&&connection!=='ready'){showConnectionState();return}if(active&&!stop_noticias)stop_noticias=onSnapshot(query(noticiasRef,orderBy('creado','desc'),limit(60)),snap=>{noticiasActuales=snap.docs;mostrarNoticias()},err=>{$('noticias-estado').textContent='No se pudieron cargar las noticias: '+err.message});else if(!active&&stop_noticias){stop_noticias();stop_noticias=null}}

$('v2-backup').onclick=()=>{if(!isAdmin)return;const blob=new Blob([JSON.stringify(libros,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='catalogo-nri-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
$('v2-excel').onclick=async()=>{if(!isAdmin)return;try{const XLSX=await cargarExcel();const wb=XLSX.utils.book_new();const rows=libros.map(({id,data:d})=>({id,titulo:d.titulo||'',autor:d.autor||'',genero:d.genero||'',ubicacion:String(d.ubicacion??''),portada:d.portada||'',resumen:d.resumen||'',estado:estadoEjemplar(d)}));XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),'Catalogo');XLSX.writeFile(wb,'catalogo-nri-'+new Date().toISOString().slice(0,10)+'.xlsx');$('v2-export-status').textContent='Excel preparado.'}catch(e){$('v2-export-status').textContent='No se pudo exportar: '+e.message}};
const chatInputV2=$('chat-texto');if(chatInputV2){const contador=document.createElement('small');contador.setAttribute('aria-live','off');chatInputV2.after(contador);const actualizar=()=>contador.textContent=chatInputV2.value.length+' / 500 caracteres';chatInputV2.addEventListener('input',actualizar);new MutationObserver(actualizar).observe(chatInputV2,{attributes:true});actualizar()}


// Keep catalogue access available even if the optional component cannot load.
if($('para-nav')&&$('para-panel'))import('./para-ti.js?v=20261221b').then(({createSuggestions})=>{
 paraTi=createSuggestions({
  $,element,cover:cubierta,detail:v3Detail,opinionLink,normalizar,repararTexto,authorKey:v3AuthorKey,
  rows:()=>libros,hasRegistration:tieneRegistro,
  isSaved:id=>v3SavedBooks.has(id),
  toggleSaved(id){
   const ok=v3SaveBook(id,!v3SavedBooks.has(id));
   if(ok)v3PaintSavedControl();
   return ok;
  }
 });
 $('para-nav').hidden=false;
}).catch(()=>{console.warn('No se pudo cargar Para ti.')});

document.body.dataset.nriReady='true';
if($('nri-recovery'))$('nri-recovery').hidden=true;
startFirebase().catch(serviceUnavailable);
