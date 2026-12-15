(()=>{
 const toggle=document.getElementById('v3-theme');
 let dark=window.matchMedia('(prefers-color-scheme: dark)').matches;
 try{const saved=localStorage.getItem('nri-v3-dark');if(saved!==null)dark=saved==='1'}catch{}
 function paint(){
   document.body.style.colorScheme=dark?'dark':'light';
   document.body.classList.toggle('v3-dark',dark);
   toggle.textContent=dark?'☀':'☾';
   toggle.setAttribute('aria-label',dark?'Cambiar a modo claro':'Cambiar a modo oscuro');
 }
 paint();
 toggle.onclick=()=>{dark=!dark;paint();try{localStorage.setItem('nri-v3-dark',dark?'1':'0')}catch{}};
 const mobile=window.matchMedia('(max-width:435px)');
 function searchHint(){document.getElementById('buscar').placeholder=mobile.matches?'Título, autor o registro':'Título, autor o n.º de registro'}
 searchHint();mobile.addEventListener('change',searchHint);
})();