const SHELL='nri-shell-v3',IMAGES='nri-images-v1',DATA='nri-public-data-v1';
self.addEventListener('install',e=>e.waitUntil(caches.open(SHELL).then(c=>c.addAll(['./','./IMG-20261108-WA0001.jpg','./lectura.webp','./biblioteca.css?v=20261221c','./catalogo.js?v=20261221c','./para-ti.js?v=20261221b','./tema.js?v=20261215'])).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
async function cached(req,name,networkFirst=false,key=req){
 let cache,old;
 try{cache=await caches.open(name);old=await cache.match(key)}catch{}
 if(old&&!networkFirst)return old;
 try{
  const response=await fetch(req);
  if(response.ok||response.type==='opaque'){
   if(cache)await cache.put(key,response.clone()).catch(()=>{});
  }else if(old&&response.status>=500)return old;
  return response;
 }catch(error){if(old)return old;throw error}
}
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);
 if(r.method!=='GET')return;
 if(r.mode==='navigate'&&u.origin===location.origin){
  e.respondWith(cached(r,SHELL,true,'./'));
  return;
 }
if(u.origin===location.origin&&['biblioteca.css','catalogo.js','para-ti.js','tema.js'].some(asset=>u.pathname.endsWith('/'+asset))){e.respondWith(cached(r,SHELL,true));return}
if(r.destination==='image'&&u.protocol==='https:'){e.respondWith(cached(r,IMAGES));return}
if(u.origin===location.origin&&(u.pathname.endsWith('/noticias-auto.json')||u.pathname.endsWith('/catalogo.json'))){e.respondWith(cached(r,DATA,true));return}
if(['www.gstatic.com','cdn.jsdelivr.net'].includes(u.hostname)&&r.destination==='script'){e.respondWith(cached(r,SHELL));return}
if(['openlibrary.org','es.wikipedia.org','itunes.apple.com'].includes(u.hostname)||(u.hostname==='www.googleapis.com'&&u.pathname.startsWith('/books/'))){e.respondWith(cached(r,DATA,true));}
});