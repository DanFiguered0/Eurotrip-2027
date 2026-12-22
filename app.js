'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
let QUEM,CURTO;
const DOCBOT={Voos:'Passagem',Trens:'Bilhete',Hospedagem:'Reserva',Seguros:'Seguro'};
let chave,dados,aba='roteiro',est,estKey='roteiro-estado';
const guarda={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v);return true}catch(e){return false}},del(k){try{localStorage.removeItem(k)}catch(e){}}};
let filtro=guarda.get('roteiro-quem')||'A';

/* chave guardada no aparelho */
function idb(modo,fn){return new Promise((ok,no)=>{const r=indexedDB.open('roteiro',1);r.onupgradeneeded=()=>r.result.createObjectStore('c');r.onerror=()=>no(r.error);r.onsuccess=()=>{const t=r.result.transaction('c',modo),q=fn(t.objectStore('c'));t.oncomplete=()=>{r.result.close();ok(q.result)};t.onerror=()=>no(t.error)}})}
const lerChave=()=>idb('readonly',s=>s.get('k')).catch(()=>null);
const salvarChave=k=>idb('readwrite',s=>s.put(k,'k')).catch(()=>{});
const apagarChave=()=>idb('readwrite',s=>s.delete('k')).catch(()=>{});
const limpa=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
async function derivar(senha,sal){
  const b=await crypto.subtle.importKey('raw',new TextEncoder().encode(limpa(senha)),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:sal,iterations:600000},b,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
const decifrar=(k,u)=>crypto.subtle.decrypt({name:'AES-GCM',iv:u.slice(0,12)},k,u.slice(12));
async function baixar(n){const r=await fetch(n);if(!r.ok)throw new Error('rede');return new Uint8Array(await r.arrayBuffer())}
async function abrirDados(k,b){return JSON.parse(new TextDecoder().decode(await decifrar(k,b.slice(16))))}

async function iniciar(){
  if(!window.isSecureContext||!crypto.subtle){$('entrada').hidden=false;$('erro').textContent='Abra pelo endereço que começa com https.';return}
  if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
  const m=location.hash.match(/k=([^&]+)/);
  if(m)history.replaceState(null,'',location.pathname);
  let b;
  try{b=await baixar('dados.bin')}catch(e){$('entrada').hidden=false;$('erro').textContent='Sem conexão. Conecte-se à internet e abra de novo.';return}
  const k=await lerChave();
  if(k){try{dados=await abrirDados(k,b);chave=k;return entrar()}catch(e){}}
  $('entrada').hidden=false;
  const tentar=async s=>{
    $('erro').textContent='';$('abrir').disabled=true;$('abrir').textContent='Abrindo…';
    try{const n=await derivar(s,b.slice(0,16));dados=await abrirDados(n,b);chave=n;await salvarChave(n);entrar()}
    catch(e){$('erro').textContent='Senha incorreta. Confira letras e números.'}
    $('abrir').disabled=false;$('abrir').textContent='Abrir roteiro';
  };
  $('fsenha').onsubmit=e=>{e.preventDefault();tentar($('senha').value)};
  if(m)tentar(decodeURIComponent(m[1]));
}
function entrar(){
  ({QUEM,CURTO}=dados.geral);$('entrada').hidden=true;$('app').hidden=false;
  try{est=JSON.parse(guarda.get(estKey))}catch(e){}
  est=Object.assign({nota:{},tar:{},ev:{}},est);
  if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
  desenhar();
  setInterval(()=>{if(aba==='roteiro'&&!document.hidden)topo()},60000);
}
function gravar(){if(!guarda.set(estKey,JSON.stringify(est)))avisar('Este navegador não deixou salvar. Use fora da aba anônima.')}
let tav;function avisar(t){$('aviso').textContent=t;$('aviso').classList.add('on');clearTimeout(tav);tav=setTimeout(()=>$('aviso').classList.remove('on'),3500)}

/* dados + alterações */
const vale=q=>filtro==='A'||q==='A'||q===filtro;
function eventos(){
  const meus=Object.entries(est.ev).filter(([,v])=>!v.del).map(([id,v])=>({id,d:v.d,h:v.h,h1:'',i:v.d+'T'+(v.h||'12:00')+':00'+(dados.geral.utc.includes(v.d)?'+00:00':'+01:00'),f:null,k:'meu',de:v.n,pa:'',q:'A',num:'',info:v.x?[v.x]:[],docs:[]}));
  return dados.ev.concat(meus).filter(e=>vale(e.q)).sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:new Date(a.i)-new Date(b.i));
}
function tarefas(){
  const m={};dados.tar.forEach(([id,n,p,ok],i)=>m[id]={id,n,p,ok:!!ok,i});
  Object.entries(est.tar).forEach(([id,v])=>{if(m[id])Object.assign(m[id],{ok:v.ok,del:v.del});else m[id]={id,n:v.n,p:v.p,ok:v.ok,del:v.del,i:1000+v.c%1e9}});
  return Object.values(m).filter(t=>!t.del).sort((a,b)=>a.ok-b.ok||a.i-b.i);
}
const docDe=id=>dados.doc.find(d=>d[0]===id);
const fimDe=e=>e.f?new Date(e.f):new Date(+new Date(e.i)+(e.k==='noite'?6:2)*36e5);
const h=s=>s?s.replace(/^0/,'').replace(':','h').replace(/h00$/,'h'):'';
const dataTxt=d=>{const x=new Date(d+'T12:00:00Z');return[x.toLocaleDateString('pt-BR',{day:'numeric',month:'long',timeZone:'UTC'}),x.toLocaleDateString('pt-BR',{weekday:'long',timeZone:'UTC'})]};
const mapa=q=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q);
function botoes(e){
  let s='';
  const ds=e.docs.map(docDe).filter(d=>vale(d[3]));
  ds.forEach(d=>{s+=`<button class="doc" data-doc="${d[0]}">${DOCBOT[d[2]]}${d[3]!=='A'&&ds.length>1?' '+CURTO[d[3]]:''}</button>`});
  const c=e.casa;
  if(c){s+=`<button class="doc" data-doc="${c.doc}">Reserva</button><a class="leve" target="_blank" rel="noopener" href="${esc(mapa(c.mapa))}">Mapa</a>`;
    if(c.tel)s+=`<a class="leve" href="tel:${c.tel}">Ligar</a>`;
    if(c.link)s+=`<a class="leve" target="_blank" rel="noopener" href="${esc(c.link)}">Airbnb</a>`}
  return s?`<div class="acoes">${s}</div>`:'';
}
function espera(ms){const m=Math.round(ms/6e4);if(m<60)return`em ${m} min`;const hs=Math.floor(m/60);if(hs<48)return`em ${hs}h${m%60?String(m%60).padStart(2,'0'):''}`;return`em ${Math.floor(hs/24)} dias`}
function topo(){
  const ag=Date.now(),lista=eventos().filter(e=>e.k==='voo'||e.k==='trem'||(e.k==='meu'&&e.h));
  const agora=lista.find(e=>new Date(e.i)<=ag&&fimDe(e)>ag&&e.f),p=agora||lista.filter(e=>e.h).sort((a,b)=>new Date(a.i)-new Date(b.i)).find(e=>new Date(e.i)>ag);
  let s='<h1>'+esc(dados.geral.titulo)+'</h1>';
  if(aba==='roteiro'){
    s+=`<div class="quem" role="group" aria-label="Mostrar de quem">${[['A','Os dois'],['S',CURTO.S],['F',CURTO.F]].map(([k,n])=>`<button data-quem="${k}" aria-pressed="${filtro===k}">${n}</button>`).join('')}</div>`;
    s+=p?`<div class="prox"><p>${agora?'Agora, com chegada às '+h(p.h1):'Próximo embarque '+espera(new Date(p.i)-ag)}, ${dataTxt(p.d)[0]}</p><p class="hora">${h(p.h)}</p><h2>${esc(p.de)}${p.pa?' a '+esc(p.pa):''}</h2>${p.num?`<p>${esc(p.num)}${p.q!=='A'?', '+QUEM[p.q]:''}</p>`:''}${botoes(p)}</div>`:'<div class="prox"><h2>Viagem concluída</h2></div>';
  }
  $('topo').innerHTML=s;
}
function telaRoteiro(){
  let s='',dia='';const l=eventos(),ag=Date.now();
  l.forEach((e,n)=>{
    if(e.d!==dia){dia=e.d;const[a,b]=dataTxt(dia);s+=`<h2 class="dia">${a}<small>${b}</small></h2>`}
    const nt=est.nota[e.id]&&est.nota[e.id].v,ult=!l[n+1]||l[n+1].d!==e.d;
    s+=`<article class="ev ${e.k}${fimDe(e)<ag?' passou':''}${ult?' ultimo':''}"><div class="t"><div>${h(e.h)||''}</div>${e.h1?`<span>${h(e.h1)}${e.mais1?'<em>dia seguinte</em>':''}</span>`:''}</div><div class="via"></div><div>
<h3>${esc(e.de)}${e.pa?'<br>'+esc(e.pa):''}</h3>${e.casa?`<p class="num">${esc(e.casa.nome)}</p>`:''}${e.num?`<p class="num">${esc(e.num)}${e.q!=='A'?', '+QUEM[e.q]:''}</p>`:''}
${e.info.length?`<ul>${e.info.map(i=>`<li>${esc(i)}</li>`).join('')}</ul>`:''}${botoes(e)}${nt?`<p class="nota">${esc(nt)}</p>`:''}
${e.k==='meu'?`<button class="linkb" data-edev="${esc(e.id)}">Editar</button>`:`<button class="linkb" data-nota="${e.id}">${nt?'Editar anotação':'Anotar'}</button>`}</div></article>`;
  });
  return s+'<div class="bloco"><button class="cheio" data-novoev>Adicionar ao roteiro</button><p class="fino" style="margin-top:8px">Todos os horários são locais.</p></div>';
}
function telaDocs(){
  return'<p class="fino" id="off" style="padding-top:18px"></p>'+['Voos','Trens','Hospedagem','Seguros'].map(t=>`<section class="bloco"><h2>${t}</h2>${dados.doc.filter(d=>d[2]===t).map(d=>`<div class="linha"><h3>${esc(d[1])}</h3><p class="fino">${QUEM[d[3]]}. ${esc(d[4])}</p><div class="acoes"><button class="doc" data-doc="${d[0]}">Abrir documento</button>${d[5]?`<button class="leve" data-copia="${esc(d[5])}">Copiar código</button>`:''}</div></div>`).join('')}</section>`).join('');
}
function telaPend(){
  const t=tarefas(),f=t.filter(x=>!x.ok).length;
  return`<section class="bloco"><h2>${f?f+(f>1?' pendências':' pendência'):'Tudo resolvido'}</h2>${t.map(x=>`<div class="tar${x.ok?' ok':''}"><input type="checkbox" id="c${esc(x.id)}" data-tar="${esc(x.id)}"${x.ok?' checked':''}><label for="c${esc(x.id)}"><b>${esc(x.n)}</b>${x.p?`<small>${esc(x.p)}</small>`:''}</label><button data-apaga="${esc(x.id)}" aria-label="Excluir ${esc(x.n)}">×</button></div>`).join('')}<div class="acoes"><button class="cheio" data-novatar>Adicionar pendência</button></div></section>`;
}
function telaCont(){
  return`<section class="bloco"><h2>Contatos</h2>${dados.con.map(c=>`<div class="linha"><h3>${esc(c.n)}</h3><p class="fino">${esc(c.d)}</p><div class="acoes">${c.t?`<a class="leve" href="tel:${c.t}">Ligar ${esc(c.v||c.t)}</a>`:''}${c.e?`<a class="leve" href="mailto:${esc(c.e)}">E-mail</a>`:''}${c.m?`<a class="leve" target="_blank" rel="noopener" href="${esc(mapa(c.m))}">Mapa</a>`:''}${c.doc?`<button class="doc" data-doc="${c.doc}">Seguro</button>`:''}</div></div>`).join('')}</section>
<section class="bloco"><h2>Passar alterações ao outro celular</h2><p>Anotações, itens e pendências ficam só neste aparelho. Envie o código por mensagem e cole no app do outro celular.</p><div class="acoes"><button class="leve" data-envia>Enviar alterações</button><button class="leve" data-recebe>Receber alterações</button></div></section>
<section class="bloco"><h2>Este aparelho</h2><button class="linkb" data-sair>Bloquear com senha</button></section>`;
}
function desenhar(){
  topo();
  $('tela').innerHTML={roteiro:telaRoteiro,docs:telaDocs,pend:telaPend,cont:telaCont}[aba]();
  $('abas').innerHTML=[['roteiro','Roteiro'],['docs','Documentos'],['pend','Pendências'],['cont','Contatos']].map(([k,n])=>`<button data-aba="${k}"${aba===k?' aria-current="page"':''}>${n}</button>`).join('');
  if(aba==='docs')semRede();
}
async function semRede(){
  let n=0;try{for(const d of dados.doc)if(await caches.match(d[0]+'.bin'))n++}catch(e){}
  const o=$('off');if(!o)return;
  o.textContent=n===dados.doc.length?'Todos os documentos estão salvos neste aparelho e abrem sem internet.':`Salvando para uso sem internet: ${n} de ${dados.doc.length}. Mantenha o app aberto.`;
  if(n<dados.doc.length)setTimeout(semRede,2000);
}

/* visor */
let urls=[],pdf=null,zoom=1,trava=null,pedido=0;
async function abrirDoc(id){
  const d=docDe(id),meu=++pedido;$('visor').hidden=false;document.body.style.overflow='hidden';
  $('vnome').textContent=d[1]+(d[3]!=='A'?', '+QUEM[d[3]]:'');$('vpag').innerHTML='<p>Abrindo…</p>';$('vpdf').disabled=true;zoom=1;
  history.pushState({v:1},'');$('vfecha').focus();
  try{
    const u=new Uint8Array(await decifrar(chave,await baixar(id+'.bin')));if(meu!==pedido)return;
    const n=new DataView(u.buffer).getUint32(0),c=JSON.parse(new TextDecoder().decode(u.slice(4,4+n)));let p=4+n;
    pdf=new File([u.slice(p,p+c.pdf)],c.nome,{type:'application/pdf'});p+=c.pdf;
    $('vpag').innerHTML='';
    c.pag.forEach((t,i)=>{const url=URL.createObjectURL(new Blob([u.slice(p,p+t)],{type:'image/jpeg'}));p+=t;urls.push(url);const m=new Image();m.src=url;m.alt='Página '+(i+1);$('vpag').append(m)});
    aplicar();$('vpdf').disabled=false;
    try{trava=await navigator.wakeLock.request('screen')}catch(e){}
  }catch(e){if(meu===pedido)$('vpag').innerHTML='<p>Este documento ainda não foi salvo no aparelho. Conecte-se à internet e abra de novo.</p>'}
}
function aplicar(cx=.5,cy=0){const v=$('vpag'),px=(v.scrollLeft+v.clientWidth*cx)/v.scrollWidth,py=(v.scrollTop+v.clientHeight*cy)/v.scrollHeight;v.querySelectorAll('img').forEach(i=>{i.style.width=zoom*100+'%';i.style.maxWidth=zoom===1?'800px':'none'});v.scrollLeft=px*v.scrollWidth-v.clientWidth*cx;v.scrollTop=py*v.scrollHeight-v.clientHeight*cy}
function fecharDoc(){pedido++;$('visor').hidden=true;document.body.style.overflow='';urls.forEach(u=>URL.revokeObjectURL(u));urls=[];pdf=null;$('vpag').innerHTML='';if(trava){trava.release().catch(()=>{});trava=null}}
$('vfecha').onclick=()=>history.back();
addEventListener('popstate',()=>{if(!$('visor').hidden)fecharDoc()});
addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('visor').hidden)history.back()});
$('vmais').onclick=()=>{zoom=Math.min(4,zoom*1.5);aplicar(.5,.5)};
$('vmenos').onclick=()=>{zoom=Math.max(1,zoom/1.5);aplicar(.5,.5)};
$('vpag').ondblclick=()=>{zoom=zoom>1?1:2.25;aplicar(.5,.5)};
$('vpdf').onclick=async()=>{
  if(navigator.canShare&&navigator.canShare({files:[pdf]})){try{await navigator.share({files:[pdf]})}catch(e){}return}
  const u=URL.createObjectURL(pdf),a=document.createElement('a');a.href=u;a.download=pdf.name;a.click();setTimeout(()=>URL.revokeObjectURL(u),6e4);
};

/* caixas */
function caixa(html,ao){const c=$('caixa');c.innerHTML=`<form method="dialog">${html}</form>`;c.querySelector('form').onsubmit=e=>{e.preventDefault();const b=e.submitter&&e.submitter.value;if(ao(new FormData(e.target),b)!==false)c.close()};c.showModal()}
const pe=(t,ex)=>`<button class="cheio" value="ok">${t}</button>${ex?`<button class="linkb" value="apaga" formnovalidate>Excluir</button>`:''}<button type="button" class="linkb" data-fecha>Cancelar</button>`;
const novoId=()=>'u'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
function editarEv(id){
  const v=id?est.ev[id]:{d:dados.geral.meio,h:'',n:'',x:''};
  caixa(`<h2>${id?'Editar item':'Adicionar ao roteiro'}</h2><label>O quê<input name="n" required maxlength="120" value="${esc(v.n)}"></label><div class="dois"><label>Dia<input name="d" type="date" required min="${dados.geral.ini}" max="${dados.geral.fim}" value="${esc(v.d)}"></label><label>Hora<input name="h" type="time" value="${esc(v.h)}"></label></div><label>Detalhes<textarea name="x">${esc(v.x)}</textarea></label>${pe('Salvar item',id)}`,(f,b)=>{
    const k=id||novoId();est.ev[k]=b==='apaga'?Object.assign({},v,{del:1,t:Date.now()}):{n:f.get('n').trim(),d:f.get('d'),h:f.get('h'),x:f.get('x').trim(),t:Date.now()};gravar();desenhar();avisar(b==='apaga'?'Item excluído':'Item salvo')});
}
const b64=u=>{let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s)};
async function enviar(){
  const iv=crypto.getRandomValues(new Uint8Array(12)),c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},chave,new TextEncoder().encode(JSON.stringify(est)))),u=new Uint8Array(12+c.length);u.set(iv);u.set(c,12);
  const t='ROTEIRO:'+b64(u);
  if(navigator.share){try{await navigator.share({text:t});return}catch(e){if(e.name==='AbortError')return}}
  copiar(t,'Código copiado. Cole em uma mensagem.');
}
async function copiar(t,m){try{await navigator.clipboard.writeText(t);avisar(m)}catch(e){caixa(`<h2>Copie o texto</h2><textarea readonly>${esc(t)}</textarea><button class="cheio">Fechar</button>`,()=>{})}}
function receber(){caixa(`<h2>Receber alterações</h2><label>Cole o código recebido<textarea name="c" required></textarea></label>${pe('Juntar alterações')}`,f=>{
  (async()=>{try{const m=f.get('c').match(/ROTEIRO:([A-Za-z0-9+/=\s]+)/),u=Uint8Array.from(atob(m[1].replace(/\s/g,'')),c=>c.charCodeAt(0));
    const o=JSON.parse(new TextDecoder().decode(await decifrar(chave,u)));let n=0;
    ['nota','tar','ev'].forEach(g=>Object.entries(o[g]||{}).forEach(([k,v])=>{if(!est[g][k]||est[g][k].t<v.t){est[g][k]=v;n++}}));
    gravar();$('caixa').close();desenhar();avisar(n?`Alterações recebidas: ${n}`:'Este aparelho já estava atualizado')}catch(e){avisar('Código inválido. Copie a mensagem inteira e tente de novo.')}})();return false})}

document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;const d=b.dataset;
  if('fecha' in d)$('caixa').close();
  else if(d.aba){aba=d.aba;desenhar();scrollTo(0,0);$('tela').focus({preventScroll:true})}
  else if(d.quem){filtro=d.quem;guarda.set('roteiro-quem',filtro);desenhar()}
  else if(d.doc)abrirDoc(d.doc);
  else if(d.copia)copiar(d.copia,'Código copiado');
  else if(d.nota){const v=est.nota[d.nota];caixa(`<h2>Anotação</h2><label>Texto<textarea name="v">${esc(v&&v.v)}</textarea></label>${pe('Salvar anotação')}`,f=>{est.nota[d.nota]={v:f.get('v').trim(),t:Date.now()};gravar();desenhar();avisar('Anotação salva')})}
  else if('novoev' in d)editarEv();
  else if(d.edev)editarEv(d.edev);
  else if('novatar' in d)caixa(`<h2>Nova pendência</h2><label>O que falta<input name="n" required maxlength="200"></label><label>Prazo<input name="p" maxlength="60"></label>${pe('Salvar pendência')}`,f=>{const t=Date.now();est.tar[novoId()]={n:f.get('n').trim(),p:f.get('p').trim(),ok:false,c:t,t};gravar();desenhar();avisar('Pendência salva')});
  else if(d.apaga){const x=tarefas().find(t=>t.id===d.apaga);caixa(`<h2>Excluir esta pendência?</h2><p>${esc(x.n)}</p><button class="cheio">Excluir pendência</button><button type="button" class="linkb" data-fecha>Cancelar</button>`,()=>{est.tar[x.id]=Object.assign({n:x.n,p:x.p,ok:x.ok,c:0},est.tar[x.id],{del:1,t:Date.now()});gravar();desenhar();avisar('Pendência excluída')})}
  else if('envia' in d)enviar();
  else if('recebe' in d)receber();
  else if('sair' in d)caixa('<h2>Bloquear com senha?</h2><p>Será preciso digitar a senha para abrir de novo. As anotações continuam salvas.</p><button class="cheio">Bloquear</button><button type="button" class="linkb" data-fecha>Cancelar</button>',()=>{apagarChave().then(()=>location.reload())});
});
document.addEventListener('change',e=>{const id=e.target.dataset.tar;if(!id)return;const x=tarefas().find(t=>t.id===id);est.tar[id]=Object.assign({n:x.n,p:x.p,c:0},est.tar[id],{ok:e.target.checked,t:Date.now()});gravar();desenhar();avisar(e.target.checked?'Resolvida':'Reaberta')});
iniciar();
