
(()=>{const app=document.querySelector('.app');if(!app)return;const MIN=160,MAX=520,clamp=w=>Math.max(MIN,Math.min(MAX,Math.round(w)));
 let w=220;try{const v=+PO_STORE.getItem('sd.navw');if(v)w=clamp(v)}catch(e){}
 const set=v=>{w=clamp(v);app.style.setProperty('--navw',w+'px')};set(w);
 const g=document.createElement('div');g.id='navgrip';g.title='Drag to make the menu wider or narrower. Double-click to reset.';g.setAttribute('role','separator');g.setAttribute('aria-orientation','vertical');g.tabIndex=0;app.appendChild(g);
 const top=()=>{const t=app.querySelector('.top');app.style.setProperty('--toph',(t?t.offsetHeight:60)+'px')};top();addEventListener('resize',top);
 const save=()=>{try{PO_STORE.setItem('sd.navw',w)}catch(e){}};
 g.addEventListener('pointerdown',e=>{e.preventDefault();g.setPointerCapture(e.pointerId);g.classList.add('drag');document.body.classList.add('navdrag');const x0=e.clientX,w0=w;
  const mv=ev=>set(w0+ev.clientX-x0),up=()=>{g.removeEventListener('pointermove',mv);g.removeEventListener('pointerup',up);g.classList.remove('drag');document.body.classList.remove('navdrag');save()};
  g.addEventListener('pointermove',mv);g.addEventListener('pointerup',up)});
 g.addEventListener('dblclick',()=>{set(220);save()});
 g.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'){set(w-20);save()}if(e.key==='ArrowRight'){set(w+20);save()}});
})();
