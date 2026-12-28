const VERSION='2.4',VERSION_FECHA='27 dic 2026'; /* debe ser igual a la de sw.js */
const CALS=['todos'];
const DEF={kmL:7,precio:28.8,flex:180,casa:1,colchon:5,antes:60,despues:60,entInf:20,recInf:25,entAud:30,recAud:20,audDesde:'09:00',audHasta:'12:00',huecoCasa:90,cadena:1};
const LABELS={kmL:'Km por litro (estimado)',precio:'Gasolina, $ por litro',flex:'Ruta B: puedo proponer adelantar entregas hasta (min)',colchon:'Colchón antes de la hora (min)',antes:'Puedo entregar antes (min)',despues:'Puedo recoger después (min)',entInf:'Instalar inflable (min)',recInf:'Recoger inflable (min)',entAud:'Instalar audio (min)',recAud:'Recoger audio (min)',audDesde:'Audio día siguiente, desde',audHasta:'Audio día siguiente, hasta',huecoCasa:'Pasar a casa si sobran (min)',cadena:'Un combo de cada tipo: recogerlo antes de volver a entregarlo (1 sí, 0 no)'};
const $=id=>document.getElementById(id);

const stkSrc=j=>({E:STK.ent,R:STK.rec})[j.kind];
const stkHtml=j=>`<span class="stk" role="img" aria-label="${j.kind==='E'?'Entrega':'Recoger'}"><img alt="" src="${stkSrc(j)}"></span>`;

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const lsPre=window.puente.demo?'demo_':'';
const ls={get(k){try{return JSON.parse(localStorage.getItem(lsPre+k))}catch(e){return null}},set(k,v){try{localStorage.setItem(lsPre+k,JSON.stringify(v))}catch(e){}}};
const mins=s=>{const [h,m]=String(s).split(':').map(Number);return h*60+(m||0)};
const hhmm=m=>{m=Math.round(m);const d=((m%1440)+1440)%1440;return String(Math.floor(d/60)).padStart(2,'0')+':'+String(d%60).padStart(2,'0')};
const dur=m=>{m=Math.round(m);return m<60?m+' min':Math.floor(m/60)+' h '+String(m%60).padStart(2,'0')};
const isoDay=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const dayLabel=s=>new Date(s+'T12:00:00').toLocaleDateString('es-MX',{weekday:'short',day:'numeric',month:'short'});
const clock=ts=>{const d=new Date(ts);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};

let S={events:[],cfg:{...DEF},homeAddr:'',places:{},legs:{},coords:{},found:{},tried:new Set(),busy:false,dbLoaded:false,mcp:null,logs:{},win:{},day:null,route:'B',target:null,db:null,dbReady:false};
S.logs=ls.get('logs')||{};
S.cobros=ls.get('cobros')||{};
S.estado=ls.get('estado')||{};S.snap={log:[],cobros:[]};
const discard=u=>(S.estado.descartar||[]).some(w=>u>=w.desde&&u<=w.hasta);
function purge(){
  for(const k of ['logs','cobros']){for(const id of Object.keys(S[k]))if(discard(S[k][id].updated||0))delete S[k][id];ls.set(k,S[k])}
}
function mergeSnaps(){
  for(const d of S.snap.log){const r=d.data(),mine=S.logs[d.id];if(!discard(r.updated||0)&&(!mine||(r.updated||0)>=(mine.updated||0)))S.logs[d.id]={marks:[...(r.marks||[])],updated:r.updated}}
  for(const d of S.snap.cobros){const r=d.data(),mine=S.cobros[d.id];if(!discard(r.updated||0)&&(!mine||(r.updated||0)>=(mine.updated||0)))S.cobros[d.id]={...r,pagos:[...(r.pagos||[])]}}
  ls.set('logs',S.logs);ls.set('cobros',S.cobros);
}
purge();

const plain=h=>String(h||'').replace(/<br\s*\/?>|<\/(p|div|li)>/gi,'\n').replace(/<[^>]+>/g,'').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&');
const money=n=>n==null?'—':'$'+n.toLocaleString('es-MX',{maximumFractionDigits:2});
const INFLABLES=[['Princesas',/princes/i],['Mickey',/mickey/i],['Bluey',/bluey/i],['Dinosaurios',/dinosaur/i],['Minecraft',/minecraft/i],['Spider-Man',/spider|avengers/i],['Tiburón',/tibur[oó]n/i]];
function gear(title,desc,biz){
  const t=[title,...desc.split('\n').filter(l=>/🏰|equipo\s*\?|inflable\s*\?|^\s*(extra|adicional)/i.test(l)&&!/superficie|contacto/i.test(l))].join(' ');
  const inf=INFLABLES.filter(x=>x[1].test(t)).map(x=>x[0]);
  const combos=['Premium','Fiesta','Casero'].filter(n=>new RegExp('combo\\s+'+n,'i').test(t)).map(n=>'Combo '+n);
  let aud=combos.length?combos:/premium/i.test(t)?['Combo Premium']:/bocina/i.test(t)?['Bocina']:/luz|sonido|audio|combo|micr/i.test(t)?['Audio']:[];
  if(biz==='Ponentia')aud=aud.map(x=>x.replace('Combo','Audio').replace(/^Audio Audio/,'Audio'));
  const extra=[...(aud[0]==='Bocina'&&/micr[oó]f/i.test(t)?[['Micrófonos',/micr/i]]:[]),['Proyector',/proyector/i],['Pantalla',/pantalla/i]].filter(x=>x[1].test(t)).map(x=>x[0]);
  if(biz==='Ponentia'&&!aud.length&&!extra.length)aud=['Audio'];
  const combo=aud.length&&/^(Combo|Audio) (Premium|Fiesta|Casero)$/.test(aud[0])?aud[0].replace(/^Audio /,'Combo '):null;
  return{label:[...inf,...aud,...extra].join(' + ')||title,inf:inf.length||(aud.length?0:1),aud:aud.length?1:0,vol:!aud.length?0:combo==='Combo Casero'||aud[0]==='Bocina'?.5:1,combo};
}
function payInfo(desc){
  const N='[ \\t]*:?[ \\t]*\\$?[ \\t]*(\\d[\\d,]*(?:\\.\\d+)?)';
  const get=(lab,tail=N)=>{const m=desc.match(new RegExp('^[^\\n\\dA-Za-z]*(?:'+lab+')'+tail,'im'));return m?Number(m[1].replace(/,/g,'')):null};
  const plus=desc.match(/^[^\n\dA-Za-z]*renta[ \t]*:[ \t]*\$?[ \t]*\d[\d,.]*(?:[ \t]*\+[ \t]*\$?[ \t]*\d[\d,.]*)+/im);
  const renta=plus?plus[0].split('+').reduce((t,x)=>t+Number(x.replace(/[^\d.]/g,'')),0):get('renta(?:[ \\t]+audio)?\\b'),traslado=get('(?:traslado|flete)\\b'),resta=get('resta(?:nte|n)?\\b');
  const anticipo=(/anticipo[ \t]*:[ \t]*sin anticipo/i.test(desc)?0:get('anticipo\\b'))??get('apartado','[ \\t]*:[ \\t]*\\$[ \\t]*(\\d[\\d,]*(?:\\.\\d+)?)');
  let total=get('total\\b')??(renta==null?null:renta+(traslado||0));
  if(total==null&&resta!=null&&anticipo!=null)total=resta+anticipo;
  const calc=total==null?null:total-(anticipo||0);
  const due=resta??calc;
  let note='';
  if(resta!=null&&calc!=null&&Math.abs(resta-calc)>1)note=/retenc|[-–]\s*impuestos/i.test(desc)?'Tiene retenciones o impuestos: cobra lo que dice “Restan”.':'No cuadra: total menos anticipo son '+money(calc)+' y la nota dice que restan '+money(resta)+'. Confírmalo antes de cobrar.';
  else if(total!=null&&anticipo==null)note='La nota no tiene anticipo.';
  return{renta,traslado,total,anticipo,due,note};
}
const pagos=ev=>S.cobros[ev]?.pagos||[];
const owed=j=>j.pay.due==null?null:Math.round((j.pay.due-pagos(j.ev).reduce((t,p)=>t+p.monto,0))*100)/100;
const faltaCon=(j,list)=>j.pay.due==null?0:Math.round((j.pay.due-list.reduce((t,p)=>t+p.monto,0))*100)/100;
const delivered=ev=>!!S.cobros[ev]?.entregado||Object.values(S.logs).some(l=>(l.marks||[]).some(m=>m.type==='llegue'&&m.to===ev+'_E'));
const blocked=()=>false;
const isPending=ev=>!!S.cobros[ev]?.pendiente;
const cashOk=()=>true;
function cobroForm(j,left,withPending){
  const id=esc(j.ev),on=isPending(j.ev),cash=cashOk(j);
  return `<div class="cobro"><input inputmode="decimal" aria-label="Cantidad cobrada" placeholder="$" value="${left??''}"><button type="button" data-pay="${id}" data-forma="efectivo" ${cash?'':'aria-disabled="true"'}>Efectivo</button><button type="button" data-pay="${id}" data-forma="transferencia">Transferencia</button>${!cash&&S.cashWarn===j.ev?'<p class="alert" role="alert">Aún no marcas <b>Ya llegué</b>: el efectivo se registra en el sitio. Si ya te transfirieron, toca <b>Transferencia</b>.</p>':''}${withPending?`<button type="button" class="wide" data-pend="${id}" aria-pressed="${on}">${on?'Pago pendiente ✓ (tocar para quitar)':'Queda pendiente de pago'}</button>`:''}</div>`;
}
const paidRows=j=>pagos(j.ev).map((x,i)=>`<div class="paid"><span class="ok">✓ ${x.forma==='efectivo'?'Efectivo':'Transferencia'} ${money(x.monto)} · ${esc(dayLabel(isoDay(new Date(x.ts))))} ${clock(x.ts)}</span><button type="button" data-delpay="${esc(j.ev)}" data-i="${i}">Quitar</button></div>`).join('');
function payBox(j,noForm){
  const p=j.pay,left=owed(j),pick=j.kind==='R',settled=left!=null&&left<=0;
  const head=`<div><span class="sub">${j.solo?(pick?'Devuelve':'Entregar'):pick?'Recoger':'Dejar'}:</span> <b>${esc(j.gear)}</b></div>`;
  const noData=p.total==null&&p.due==null;
    if(pick&&settled)return `<div class="pay">${head}<div class="ok">Pagado completo · total ${money(p.total)}</div>${paidRows(j)}</div>`;
  if(pick&&!delivered(j.ev))return `<div class="pay">${head}<div class="sub">${noData?'Sin datos de pago en el calendario.':'Total '+money(p.total)+'. El cobro se registra en la entrega.'}</div></div>`;
  const sums=noData?'<div class="sub">Sin datos de pago en el calendario.</div>':`<div class="cuanto"><span>${pagos(j.ev).length?'Falta':'Me paga'}</span><b>${money(left==null?null:Math.max(0,left))}</b></div><div class="sub">Total ${money(p.total)} · Anticipo ${money(p.anticipo)}</div>`;
  const pend=!settled&&(isPending(j.ev)||pick)?`<div class="pend">Pago pendiente${left!=null?': '+money(left):''}</div>`:'';
  const form=settled?'<div class="ok">Pagado completo</div>':noForm?'':cobroForm(j,left,!pick);
  return `<div class="pay ${left>0?'owed':''}">${head}${sums}${p.note?`<div class="warn">${esc(p.note)}</div>`:''}${pend}${paidRows(j)}${form}</div>`;
}
const porCobrar=lista=>[...new Map(lista.filter(j=>j.kind==='E'||isPending(j.ev)||delivered(j.ev)||j.eventDate<realToday()).map(j=>[j.ev,j])).values()].reduce((t,j)=>t+Math.max(0,owed(j)||0),0);
const visitedLog=id=>Object.values(S.logs).some(l=>(l.marks||[]).some(m=>m.type==='llegue'&&m.to===id));
const doneJ=j=>{const c=S.cobros[j.ev]||{};return !!(j.kind==='E'?c.entregado:c.recogido)||(j.date<realToday()&&visitedLog(j.id))};
function estancia(j){
  const m=S.logs[j.date]?.marks||[],i=m.findIndex(x=>x.type==='llegue'&&x.to===j.id);if(i<0)return '';
  const c=S.cobros[j.ev]||{},fin=m[i+1]?.ts||(j.kind==='E'?c.entregado:c.recogido);if(!fin)return '';
  return `<span class="sub">Llegaste ${clock(m[i].ts)} · ${dur((fin-m[i].ts-pausedMs(m[i],fin))/60000)} en sitio</span>`;
}
function finishBox(j){
  const id=esc(j.id),R=j.kind==='R';
  if(doneJ(j)){const p=pagos(j.ev),last=p[p.length-1];const how=isPending(j.ev)?'falta '+money(owed(j)):last?(last.forma==='efectivo'?'efectivo':'transferencia'):'ya estaba pagado';const debe=R&&isPending(j.ev)&&owed(j)>0?`<p class="alert">No te han pagado ${money(owed(j))} y ya recogiste.</p>`:'';return `<div class="fin"><span class="ok">${R?'Recogido ✓'+(isPending(j.ev)?' · pago pendiente':''):'Terminado ✓ · '+how}</span>${punctHtml(j)}${estancia(j)}<button type="button" data-reopen="${id}">Deshacer</button>${debe}</div>`}
  const left=owed(j);
  if(left>0)return `<div class="fin cobro">${S.alertPago===j.id?`<p class="alert">Ya recogiste y ${esc(j.name)} no te ha pagado ${money(left)}. Anota cómo te pagó o “Queda pendiente”.</p>`:''}<p class="preg">¿Cómo te pagó? Faltan ${money(left)}</p><input inputmode="decimal" aria-label="Cantidad cobrada" value="${left}"><button type="button" data-fin="${id}" data-forma="efectivo">Efectivo</button><button type="button" data-fin="${id}" data-forma="transferencia">Transferencia</button><button type="button" class="pendbtn" data-fin="${id}" data-forma="pendiente">Queda pendiente</button></div>`;
  return `<div class="fin cobro"><button type="button" class="hecho" data-fin="${id}" data-forma="pagado">${R?'Recogido · terminar':left==null?'Terminar':'Ya estaba pagado · terminar'}</button></div>`;
}
const refMs=j=>{const m=view.refs?.[j.id]??j.sched;return new Date(j.date+'T00:00').getTime()+m*60000};
function punct(j){
  const c=S.cobros[j.ev]||{},t=j.kind==='E'?c.entregado:c.recogido,ref=j.kind==='E'?c.refEntrega:c.refRecogida;
  if(!t||!ref)return null;
  const m=Math.round((t-ref)/60000),[g,y]=j.audio?[40,60]:[20,40];
  return {m,k:m<=g?'ok':m<y?'tarde':'fuera'};
}
function punctHtml(j){
  const p=punct(j);if(!p)return '';
    const txt=p.k==='ok'?'A tiempo':p.k==='tarde'?'Tarde':'Fuera';
  const det=p.m<=0?'':' · '+(p.m>=60?Math.floor(p.m/60)+' h '+String(p.m%60).padStart(2,'0'):p.m+' min');
  const c=S.cobros[j.ev]||{},ref=j.kind==='E'?c.refEntrega:c.refRecogida,t=j.kind==='E'?c.entregado:c.recogido;
  return `<span class="semaf ${p.k}" title="Acordada ${clock(ref)} · cerrada ${clock(t)}"><i></i>${txt}${det}</span>`;
}
const scrollCard=id=>{const el=document.getElementById('c_'+id);if(el)el.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'})};
function jobFor(ev){
  const j=parseJobs().find(x=>x.ev===ev);if(j)return j;
  const r=S.cobros[ev];
  return r?{ev,kind:'E',biz:r.negocio||'Saltimbanqui',name:r.cliente,gear:r.equipo,eventDate:r.fechaEvento,pay:{renta:r.renta,traslado:r.traslado,total:r.total,anticipo:r.anticipo,due:r.restaSegunNota,note:''}}:null;
}
function saveCobro(j,list,extra={}){
  const p=j.pay,old=S.cobros[j.ev]||{};
  const rec={negocio:j.biz||old.negocio||'Saltimbanqui',cliente:j.name,equipo:j.gear,fechaEvento:j.eventDate,renta:p.renta,traslado:p.traslado,total:p.total,anticipo:p.anticipo,restaSegunNota:p.due,pendiente:old.pendiente||null,entregado:old.entregado||null,devuelto:old.devuelto||null,recogido:old.recogido||null,refEntrega:old.refEntrega||null,refRecogida:old.refRecogida||null,cancelado:old.cancelado||null,...extra,pagos:list,updated:Date.now()};
  if(p.due!=null&&p.due-list.reduce((t,x)=>t+x.monto,0)<=0.005)rec.pendiente=null;
  /* Se manda solo lo que cambió, para no pisar lo que anotó el otro teléfono */
  const antes=old.pagos||[],mas=list.filter(p=>!antes.some(x=>x.ts===p.ts)),menos=antes.filter(p=>!list.some(x=>x.ts===p.ts));
  const {pagos:_,...cambio}=rec;
  for(const k of ['pendiente','entregado','devuelto','recogido','refEntrega','refRecogida','cancelado'])if((old[k]||null)===rec[k])delete cambio[k];
  if(old.borrados||menos.length)rec.borrados=[...(old.borrados||[]),...menos];
  S.cobros={...S.cobros,[j.ev]:rec};
  ls.set('cobros',S.cobros);
  chain=chain.then(async()=>{if(!S.db)throw 0;await S.db.doc('cobros/'+j.ev).cobro(cambio,mas,menos);flash('')}).catch(()=>flash('Cobro guardado solo en este teléfono. Se reintentará con el siguiente cobro de esta renta.'));
}
const addPay=(j,monto,forma)=>saveCobro(j,[...pagos(j.ev),{ts:Date.now(),monto,forma}]);

const delNegocio=e=>/saltimbanqui|ponentia/i.test(e.summary||'');
const calCancelado=e=>/cancel/i.test(e.summary||'')||/^\s*(evento\s+)?cancelado/i.test(plain(e.description));
const ours=e=>delNegocio(e)&&!calCancelado(e)&&!S.cobros[e.id]?.cancelado;
/* Cancelar: se guarda con los cobros (sirve sin señal y llega al otro teléfono); el servidor pone la nota en el calendario */
function cancelarRenta(ev,motivo){
  const j=parseJobs().find(x=>x.ev===ev&&x.kind==='E');if(!j||doneJ(j))return;
  const st=stateNow();
  if(st.moving&&st.last.to===j.id){S.logs[S.day]={marks:marks().slice(0,-1),updated:Date.now()};saveLog(S.day)}
  if(S.target===j.id)S.target=null;
  saveCobro(j,pagos(ev),{cancelado:{ts:Date.now(),motivo:motivo.trim()},pendiente:null});
  avisoBreve('Renta cancelada ✓',4000);render();
}
function reactivarRenta(ev){
  const j=jobFor(ev);if(!j)return;
  S.events=S.events.map(e=>e.id===ev?{...e,summary:e.summary.replace(/\s*-\s*cancelado\s*$/i,''),description:String(e.description||'').replace(/^CANCELADO el (?:(?!<br)[^\n])*(?:\n|<br\s*\/?>){0,2}/,'')}:e);
  saveCobro(j,pagos(ev),{cancelado:null});avisoBreve('Renta reactivada ✓',4000);render();
}
const canceladasApp=()=>Object.entries(S.cobros).filter(([,c])=>c.cancelado);
function canceladasHtml(day){
  const app=canceladasApp().filter(([,c])=>c.fechaEvento===day).map(([ev,c])=>({ev,n:c.cliente,m:c.cancelado.motivo}));
  const cal=S.events.filter(e=>delNegocio(e)&&calCancelado(e)&&(e.start?.dateTime||e.start?.date||'').slice(0,10)===day&&!app.some(a=>a.ev===e.id)).map(e=>({n:(e.summary.split(/\s*[-–—]\s*/)[1]||'').replace(/cancelad[oa]/i,'').trim()||'Renta'}));
  return [...app,...cal].map(x=>`<div class="cancelada"><span>Cancelado · <b>${esc(x.n)}</b>${x.m?' · '+esc(x.m):''}</span>${x.ev?`<button type="button" data-reactivar="${esc(x.ev)}">Reactivar</button>`:''}</div>`).join('');
}
const cancelBtn=j=>j.kind==='E'&&!doneJ(j)?`<button type="button" class="cancelar" data-cancelar="${esc(j.ev)}" aria-label="Cancelar la renta de ${esc(j.name)}"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5.500" width="16" height="14.500" rx="2.500"/><path d="M4 10h16M8.500 3v4M15.500 3v4M10 13l4 4M14 13l-4 4"/></svg></button>`:'';
const noHour=()=>S.events.filter(e=>ours(e)&&!e.start?.dateTime&&e.start?.date);
const sinTraslado=n=>(S.sinTraslado||[]).some(x=>n.toLowerCase().includes(x.toLowerCase()));
function phoneOf(d){
  const m=String(d).match(/^[^\n\dA-Za-z]*(?:cel(?:ular)?|tel(?:[eé]fono)?|whats?app|m[oó]vil)\b[^\n\d+]{0,12}([+\d][\d \-().]{6,})/im);
  if(!m)return null;let n=m[1].replace(/\D/g,'');
  if(n.length===13&&n.startsWith('521'))n='52'+n.slice(3);
  if(n.length===10)n='52'+n;
  return n.length===12&&n.startsWith('52')?n:null;
}
/* Aviso por WhatsApp: minutos que faltan para llegar. Si ya va en camino a esa parada descuenta lo manejado (sin pausas); si no, cuenta desde el último lugar donde estuvo hoy, o desde casa */
function etaFor(j){
  const m=marks(),last=m[m.length-1];
  /* Después de terminar entregas no se sabe de dónde sale: el aviso va sin minutos */
  if((last?.type==='camino'?m[m.length-2]:last)?.type==='libre')return null;
  const plan=view.route?.steps?.find(x=>x.j.id===j.id)?.leg?.min??null;
  if(last?.type==='camino'&&last.to===j.id){
    const est=last.estMin??plan;
    return est==null?null:Math.max(1,est-(Date.now()-last.ts-pausedMs(last))/60000);
  }
  let de='H',t=0;
  for(const x of m)if(x.type==='llegue'&&x.ts>t){t=x.ts;de=x.to}
  for(const x of view.order){const c=S.cobros[x.ev]||{},ts=x.kind==='E'?c.entregado:c.recogido;if(x.id!==j.id&&ts>t){t=ts;de=x.id}}
  const o=de==='H'?null:view.order.find(x=>x.id===de),l=leg(o?(o.place||o.tmp):'H',j.place||j.tmp);
  return l?l.min:plan;
}
const waHref=j=>'https://wa.me/'+j.phone+'?text='+encodeURIComponent(avisoText(j,etaFor(j)));
function avisoText(j,eta,now=new Date()){
  const h=now.getHours(),hi=h<12?'buenos días':h<20?'buenas tardes':'buenas noches';
  const m=eta==null?null:Math.max(5,Math.ceil(eta/5)*5);
  /* Dos redacciones, fija por cliente para que no cambie entre toques */
  const v=[...j.ev].reduce((t,c)=>t+c.charCodeAt(0),0)%3?1:0;
  let hola,cuerpo;
  if(j.biz==='Ponentia'){
    hola=`${hi[0].toUpperCase()+hi.slice(1)}, ${j.name}.`;
    cuerpo=`Nos dirigimos a su ubicación para ${j.kind==='E'?'la entrega del equipo':'recoger el equipo'}${m?`; llegaremos en aproximadamente ${m} minutos`:''}.`;
  }else{
    hola=`Hola ${j.name.split(' ')[0]}, ${hi}.`;
    const what=j.gear&&!j.gear.includes('+')?` con tu ${j.gear}`:'';
    if(j.kind==='E')cuerpo=v?`Ya vamos en camino${what}${m?`; llegamos en unos ${m} minutos`:''}.`:`Vamos en camino${what}${m?`, llegamos en ${m} minutos. Ahorita nos vemos`:''}.`;
    else cuerpo=v?`Ya vamos a recoger${m?`; llegamos en unos ${m} minutos`:''}.`:`Vamos en camino a recoger${m?`, llegamos en ${m} minutos. Ahorita nos vemos`:''}.`;
  }
  return (S.estado.prueba?'[PRUEBA, NO ENVIAR] ':'')+hola+'\n\n'+cuerpo;
}
function parseJobs(){
  const out=[];
  for(const e of S.events){
    const t=e.summary||'';
    if(!ours(e)||!e.start?.dateTime)continue;
    const p=t.split(/\s*[-–—]\s*/).map(x=>x.trim());
    const standard=/^\s*(saltimbanqui|ponentia)/i.test(t);
    const name=standard?p[1]||'Cliente':t.trim(), equip=standard?p.slice(2).join(' ')||'Equipo':t.trim();
    const d=plain(e.description);
    const biz=/ponentia/i.test(t)?'Ponentia':'Saltimbanqui';
    const g=gear(equip,d,biz);
    const audio=!!g.aud;
    const addr=((d.match(/Direcci[oó]n:[ \t]*([^\n]+)/i)||[])[1]||'').trim()||e.location||'';
    const sd=e.start.dateTime.slice(0,10), st=mins(e.start.dateTime.slice(11,16));
    const ed=e.end.dateTime.slice(0,10), et=mins(e.end.dateTime.slice(11,16));
    const pl=S.places[e.id];
    const placeOk=pl&&pl.loc===(e.location||'');
    const full=addr&&/Direcci[oó]n:[ \t]*\S/i.test(d)?addr:(((d.match(/🏡[ \t]*(?:Direcci[oó]n:?)?[ \t]*([^\n]+)/i)||[])[1]||'').trim()||addr);
    const base={ev:e.id,phone:phoneOf(d),solo:sinTraslado(name)||/\bsin ruta\b/i.test(d),biz,full,note:d.trim(),name,equip,audio,gear:g.label,combo:g.combo,inf:g.inf,aud:g.aud,vol:g.vol,pay:payInfo(d),eventDate:sd,loc:e.location||'',place:placeOk?pl.key:null,tmp:'M'+e.id.replace(/[^a-z0-9]/gi,'').slice(0,12)+hash((e.location||'')+'|'+addr),maps:placeOk?pl.maps:addr,geo:e.geo||null};
    const c=S.cfg;
    out.push({...base,id:e.id+'_E',kind:'E',date:sd,sched:st,from:st-c.antes,to:st,svc:g.inf*c.entInf+g.aud*c.entAud});
    if(sd===ed&&et-st<=60)continue;
    let from=et,to=et+c.despues;
    if(audio&&ed>sd&&et<=mins(c.audHasta)){from=Math.min(et,mins(c.audDesde));to=mins(c.audHasta)}
    out.push({...base,id:e.id+'_R',kind:'R',date:ed,sched:et,from,to,svc:g.inf*c.recInf+g.aud*c.recAud});
  }
  for(const j of out){const w=S.win[j.id];j.orig=[j.from,j.to];if(w){j.from=mins(w.from);j.to=mins(w.to);j.custom=true;j.accepted=!!w.ok}}
    if(Number(S.cfg.cadena))for(const j of out){
    if(j.kind!=='E'||!j.combo)continue;
    const src=out.filter(r=>r.kind==='R'&&r.combo===j.combo&&r.date===j.date&&r.ev!==j.ev&&r.sched<=j.sched).sort((a,b)=>b.sched-a.sched)[0];
    if(src){j.needs=src.id;j.needsName=src.name}
  }
  return out;
}
const leg=(a,b)=>a===b?{km:0,min:0}:(S.legs[a+'-'+b]||S.legs[b+'-'+a]||null);

const hash=s=>{let h=5381;for(const c of s)h=(h*33^c.charCodeAt(0))>>>0;return h.toString(36)};
function withDistances(stops){
  const keyed=stops.map(j=>({...j,place:j.place||j.tmp,known:!!j.place})).sort((a,b)=>b.known-a.known||a.sched-b.sched);
  const ready=[],missing=[],pairs=new Map(),points=[{place:'H',name:'Casa',maps:S.homeAddr}];
  for(const j of keyed){
    if(points.every(p=>leg(p.place,j.place)))ready.push(j);else missing.push(j);
    for(const p of points)if(!leg(p.place,j.place))pairs.set(p.place+'-'+j.place,{a:p,b:j});
    if(!points.some(p=>p.place===j.place))points.push(j);
  }
  return{ready:ready.sort((a,b)=>a.sched-b.sched),missing,pairs};
}
const esAprox=j=>!!j.geo?.aprox&&!parseCoords(j.loc)&&!(S.fijos||{})[j.place||j.tmp];
function renderCapture(pairs,aprox=[]){
  const box=$('capture');
  if(box.contains(document.activeElement)&&document.activeElement.tagName==='INPUT')return;
  const need=new Map();for(const p of pairs.values())for(const x of [p.a,p.b])if(!S.coords[x.place])need.set(x.place,x);
  const gmaps=q=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q);
  const punto=x=>{const k=esc(x.place),c=S.found[x.place];return `<div style="margin-top:12px"><div><b>Punto de ${esc(x.name)}</b></div><div class="sub">${esc(x.maps)}</div><div class="win" style="grid-template-columns:1fr auto"><label>Pega coordenadas o liga larga de Google Maps<input id="co_${k}" placeholder="20.0000, -100.0000"></label><button type="button" data-point="${k}">Guardar</button></div><div class="row" style="margin-top:6px"><a class="link" target="_blank" rel="noopener" href="${gmaps(x.maps)}">Abrir en Google Maps</a><button type="button" data-search="${k}" data-q="${esc(x.maps)}">Buscar con Google Maps</button></div>${c?(c.length?c.map(r=>`<div class="note" style="margin-top:6px">${esc(r.label)}<div class="row" style="margin-top:4px"><a class="link" target="_blank" rel="noopener" href="${gmaps(r.lat+','+r.lng)}">Ver punto</a><button type="button" data-use="${k}" data-lat="${r.lat}" data-lng="${r.lng}">Es aquí, usar</button></div></div>`).join(''):'<div class="warn">Google Maps no encontró la dirección exacta. Pega las coordenadas.</div>'):''}</div>`};
  const points=[...need.values()].map(punto).join('');
  const dudas=[...new Map(aprox.map(j=>[j.place||j.tmp,{...j,place:j.place||j.tmp}])).values()].filter(x=>!need.has(x.place));
  const auto=points?'':'<button type="button" id="recalc" style="margin-top:8px">Calcular con Google Maps</button>';
  const html=(pairs.size&&S.homeAddr?`<details open><summary>Faltan ${pairs.size} distancia${pairs.size>1?'s':''}</summary><p class="sub">Con el punto de cada lugar, Google Maps calcula todos los tramos.</p>${points}${auto}<details style="margin-top:10px"><summary class="sub">Escribir kilómetros y minutos a mano</summary>${[...pairs].map(([k,p])=>`<div style="margin-top:12px"><div><b>${esc(p.a.name)} ↔ ${esc(p.b.name)}</b></div><div class="win" style="grid-template-columns:1fr 1fr auto"><label>Km<input inputmode="decimal" id="km_${esc(k)}"></label><label>Minutos<input inputmode="numeric" id="mn_${esc(k)}"></label><button type="button" data-leg="${esc(k)}">Guardar</button></div><a class="link" style="margin-top:6px" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=${encodeURIComponent(p.a.maps)}&destination=${encodeURIComponent(p.b.maps)}">Ver tramo en Maps</a></div>`).join('')}</details></details>`:'')+(dudas.length?`<details><summary>Corregir ubicación aproximada (${dudas.length})</summary><p class="sub">Google Maps no encontró el punto exacto. Pídele su ubicación al cliente y pégala aquí; las distancias se recalculan solas.</p>${dudas.map(punto).join('')}</details>`:'');
  if(box.dataset.html!==html){box.dataset.html=html;box.innerHTML=html}
}
function saveLeg(k){
  const km=Number($('km_'+k).value.replace(',','.')),min=Number($('mn_'+k).value);
  if(!(km>0&&min>0)){flash('Escribe kilómetros y minutos mayores a cero.');return}
  if(!S.db){flash('Esta vista no puede guardar. Configura la app primero.');return}
  const v={km,min,manual:true};
  S.legs={...S.legs,[k]:v};document.activeElement.blur();flash('');render();
  chain=chain.then(()=>S.db.doc('config/mapa').update({legs:{[k]:v}})).catch(()=>flash('No se pudo guardar la distancia. Vuelve a intentarlo con señal.'));
}

function parseCoords(s){
  const t=String(s||'');
  const m=t.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/)||t.match(/(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{2,3}\.\d{3,})/);
  if(!m)return null;const lat=Number(m[1]),lng=Number(m[2]);
  return lat>14&&lat<33&&lng>-119&&lng<-86?{lat,lng}:null;
}
function saveMap(patch){
  chain=chain.then(()=>S.db&&S.db.doc('config/mapa').update(patch)).catch(()=>flash('No se pudo guardar. Vuelve a intentarlo con señal.'));
}
function savePoint(k,c){
  S.coords={...S.coords,[k]:c};S.fijos={...S.fijos,[k]:c};delete S.found[k];S.tried.clear();
  /* las distancias medidas con el punto anterior ya no sirven */
  const viejas=Object.fromEntries(Object.keys(S.legs).filter(x=>x.split('-').includes(k)&&S.legs[x]&&!S.legs[x].manual).map(x=>[x,null]));
  S.legs={...S.legs,...viejas};
  if(document.activeElement)document.activeElement.blur();
  flash('');saveMap({coords:{[k]:c},legs:viejas});render();
}
const payloadOf=r=>{const p=r.payload;if(typeof p!=='string')return p;try{return JSON.parse(p)}catch(e){return null}};
const mapError=e=>{return 'Google Maps no respondió. Intenta de nuevo o captura a mano.';const c=e&&e.code;return c==='needs_reauth'||c==='server_not_connected'||c==='selection_required'?'Conecta o reconecta Google Maps en Configuración → Conectores.':c==='approval_required'||c==='not_in_manifest'||c==='consent_required'?'Permite que esta página use Google Maps (menú de permisos).':'Google Maps no respondió. Intenta de nuevo o captura a mano.'};
async function autoLegs(stops){
  if(!S.mcp||!S.dbLoaded||S.busy)return;
  const keys=['H',...new Set(stops.map(j=>j.place||j.tmp))].filter(k=>S.coords[k]).slice(0,25);
  const need=[];keys.forEach((a,i)=>keys.slice(i+1).forEach((b,n)=>{if(!leg(a,b))need.push([a,b,i,i+1+n])}));
  const sig=need.map(n=>n[0]+'-'+n[1]).join();
  if(!need.length||S.tried.has(sig))return;
  S.tried.add(sig);S.busy=true;
  try{
    const lote=need.slice(0,60),res=await window.puente.pares(lote.map(([a,b])=>({a:S.coords[a],b:S.coords[b]}))),add={};
    lote.forEach(([a,b],n)=>{const x=res[n];if(x)add[a+'-'+b]={km:Math.round(x.m/100)/10,min:Math.round(x.s/60),src:'google'}});
    if(Object.keys(add).length){S.legs={...S.legs,...add};saveMap({legs:add});flash('')}else flash('Google Maps no devolvió distancias para esos puntos.');
  }catch(e){flash(mapError(e));setTimeout(()=>{S.tried.delete(sig);render()},60000)}
  S.busy=false;render();
}
async function searchPoint(k,q,btn){
  if(!S.mcp){flash('Esta vista no puede usar Google Maps. Configura la app primero.');return}
  btn.disabled=true;btn.textContent='Buscando…';
  try{
    const p=payloadOf(await S.mcp.callTool('Google Maps','search_and_geocode_tool',{q:q.slice(0,200),country:['mx'],proximity:{longitude:-100.39,latitude:20.59},limit:6}));
    S.found[k]=(p?.features||[]).filter(f=>['address','poi'].includes(f.properties?.feature_type)).slice(0,3).map(f=>({label:(f.properties.name||'')+' · '+(f.properties.full_address||f.properties.place_formatted||''),lat:Number(f.properties.coordinates?.latitude),lng:Number(f.properties.coordinates?.longitude)})).filter(r=>isFinite(r.lat)&&isFinite(r.lng));
    flash('');
  }catch(e){flash(mapError(e))}
  btn.disabled=false;btn.textContent='Buscar con Google Maps';btn.blur();render();
}

const aimR=j=>{const o=(j.show||j.orig||[j.from])[0];return j.accepted?j.from:j.custom?Math.max(o,j.audio&&j.date>j.eventDate?mins(S.cfg.audDesde):o):o};
function simulate(order,opt){
  const c=S.cfg, n=order.length, due=Array(n);
  let next=Infinity;
  for(let i=n-1;i>=0;i--){
    const j=order[i];let d=j.kind==='E'?j.to-c.colchon:j.to;
    if(i<n-1){const l=leg(j.place,order[i+1].place);if(!l)return null;d=Math.min(d,next-l.min-j.svc)}
    due[i]=d;next=d;
  }
  let pos='H',free=null,km=0,drive=0,late=0,tight=0,steps=[];
  for(let i=0;i<n;i++){
    const j=order[i],l=leg(pos,j.place);if(!l)return null;
    const target=j.kind==='E'?Math.max(j.from,due[i]):Math.max(j.from,Math.min(due[i],aimR(j)));
    const ready=free===null?target-l.min:free;
    const arrive=Math.max(ready+l.min,target);
    const idle=free===null?0:arrive-l.min-free;
    let home=null,usedKm=l.km,usedMin=l.min,depart=arrive-l.min;
    if(free!==null&&idle>=c.huecoCasa){
      const a=leg(pos,'H'),b=leg('H',j.place);
      if(a&&b&&arrive-free-a.min-b.min>=20){
        const h={backLeave:free,backArrive:free+a.min,leave:arrive-b.min,extraKm:a.km+b.km-l.km,a,b};
        if(opt.home){home=h;usedKm=a.km+b.km;usedMin=a.min+b.min;depart=h.leave}else home={...h,skipped:true};
      }
    }
    const lm=Math.max(0,arrive-j.to);late+=lm;
    if(j.kind==='E')tight+=Math.max(0,arrive-(j.to-c.colchon));
    km+=usedKm;drive+=usedMin;
    steps.push({j,depart,arrive,leg:l,idle,home,late:lm});
    free=arrive+j.svc;pos=j.place;
  }
  const back=n?leg(pos,'H'):null;if(n&&!back)return null;
  if(back){km+=back.km;drive+=back.min}
  return{steps,km,drive,late,tight,back,end:n?free+back.min:0,start:n?steps[0].depart:0,load:loadCheck(steps)};
}
function loadCheck(steps){
  const groups=[[]],all=new Set(steps.map(s=>s.j.id)),picked=new Set();
  for(const s of steps){if(s.home&&!s.home.skipped)groups.push([]);groups[groups.length-1].push(s.j)}
  for(const g of groups){
    const here=new Set(g.map(j=>j.id));
    const start=g.filter(j=>j.kind==='E'&&!(j.needs&&here.has(j.needs)));
    let inf=start.reduce((t,j)=>t+j.inf,0), aud=start.reduce((t,j)=>t+j.vol,0);
    const over=()=>inf+aud>5||aud>2.5;
    if(over())return 'En una salida no cabe todo lo que hay que entregar';
    for(const j of g){
      if(j.kind==='E'&&j.needs&&all.has(j.needs)&&!picked.has(j.needs))return 'El '+j.combo+' de '+j.name+' sigue con '+j.needsName+': recógelo antes';
      const d=j.kind==='E'?-1:1;aud+=d*j.vol;inf+=d*j.inf;if(j.kind==='R')picked.add(j.id);
      if(over())return 'La camioneta se llena al recoger en '+j.name+'; pasa a casa antes';
    }
  }
  return null;
}
const origT=j=>j.kind==='R'&&j.show?j.show[0]:j.sched;
const isMoved=s=>!s.j.custom&&(s.j.kind==='E'?s.arrive<s.j.sched-S.cfg.antes:!!s.j.show&&s.arrive<s.j.show[0]);
const scoreRoute=r=>{if(!r)return Infinity;const move=r.steps.filter(isMoved).reduce((t,s)=>t+15+(origT(s.j)-s.arrive)*.1,0);return r.late*10000+r.tight*4+(r.load?5000:0)+r.km+r.drive*.3+move};
const canGo=(s,stops,done)=>!(s.kind==='R'&&stops.some(o=>o.ev===s.ev&&o.kind==='E'&&!done.has(o.id)))&&!(s.needs&&stops.some(o=>o.id===s.needs)&&!done.has(s.needs));
const validOrder=(o,stops)=>{const done=new Set();for(const s of o){if(!canGo(s,stops,done))return false;done.add(s.id)}return true};
function bestOrder(stops,home){
  if(stops.length>9)return improveOrder(stops,home);
  let best=null,score=Infinity;
  const used=Array(stops.length).fill(false),cur=[],done=new Set();
  (function go(){
    if(cur.length===stops.length){
      const sc=scoreRoute(simulate(cur,{home}));
      if(sc<score-1e-6){score=sc;best=cur.slice()}return;
    }
    for(let i=0;i<stops.length;i++){
      if(used[i])continue;const s=stops[i];
      if(!canGo(s,stops,done))continue;
      used[i]=true;cur.push(s);done.add(s.id);go();done.delete(s.id);cur.pop();used[i]=false;
    }
  })();
  return best;
}
function improveOrder(stops,home){
  const ev=o=>scoreRoute(simulate(o,{home}));
  const seeds=[[...stops].sort((a,b)=>a.sched-b.sched),[...stops].sort((a,b)=>a.from-b.from||a.sched-b.sched),[...stops].sort((a,b)=>a.to-b.to||a.sched-b.sched)].filter(o=>validOrder(o,stops));
  let best=null,bestSc=Infinity;
  for(const seed of seeds){
    let cur=seed,sc=ev(cur),guard=0,better=true;
    while(better&&guard++<300){
      better=false;
      for(let i=0;i<cur.length&&!better;i++)for(let k=0;k<cur.length&&!better;k++){
        if(i===k)continue;
        const mv=cur.slice();const [x]=mv.splice(i,1);mv.splice(k,0,x);
        const sw=cur.slice();[sw[i],sw[k]]=[sw[k],sw[i]];
        for(const o of [mv,sw]){if(!validOrder(o,stops))continue;const v=ev(o);if(v<sc-1e-6){cur=o;sc=v;better=true;break}}
      }
    }
    if(sc<bestSc){bestSc=sc;best=cur}
  }
  return best;
}

const msgFor=(j,p)=>j.kind==='R'?`Hola ${j.name.split(' ')[0]}, te escribimos de ${j.biz}. ¿Podríamos pasar a recoger el equipo el ${dayLabel(j.date)} alrededor de las ${hhmm(p)} en lugar de las ${hhmm(j.sched)}? ¡Gracias!`:`Hola ${j.name.split(' ')[0]}, te escribimos de ${j.biz}. Para tu renta del ${dayLabel(j.date)}, ¿podríamos entregarte alrededor de las ${hhmm(p)} en lugar de las ${hhmm(j.sched)}? ¡Gracias!`;
function renderMsgs(r){
  const box=$('msgsBox');
  const items=[];let open=0;
  for(const s of (r?r.steps:[])){
    const j=s.j,w=S.win[j.id],p=Math.floor(s.arrive/5)*5,id=esc(j.id),verbo=j.kind==='R'?'recoger':'entregar';
    const head=`<b>${esc(j.name)}</b>`,undo=`<div class="row"><button type="button" data-unwin="${id}">Deshacer respuesta</button></div>`;
    if(w&&w.ok){items.push(`<div class="item"><div>${head}</div><div class="ok">Aceptó ${verbo} a las ${hhmm(mins(w.from))}</div>${undo}</div>`);continue}
    if(w&&w.no){items.push(`<div class="item"><div>${head}</div><div class="sub">No puede cambiar: se respeta las ${hhmm(j.sched)}</div>${undo}</div>`);continue}
    if(Math.abs(s.arrive-j.sched)<15||(w&&s.arrive>=mins(w.from)&&s.arrive<=mins(w.to)))continue;
    open++;
    const m=msgFor(j,p);
    items.push(`<div class="item"><div>${head}: ${verbo} a las <b>${hhmm(p)}</b> en vez de ${hhmm(j.sched)}</div>${w?`<div class="sub">Su horario guardado ya es de ${hhmm(mins(w.from))} a ${hhmm(mins(w.to))}</div>`:''}<div class="txt">${esc(m)}</div><div class="row"><button type="button" data-copy="${esc(m)}">Copiar mensaje</button><button type="button" data-yes="${id}" data-p="${p}">Sí acepta</button><button type="button" data-no="${id}" data-p="${j.sched}" data-p2="${Math.max(j.orig[1],j.sched+Number(S.cfg.despues))}">No puede</button></div></div>`);
  }
  box.hidden=!items.length;
  $('msgsSum').textContent='Mensajes para clientes'+(open?' ('+open+' por confirmar)':'');
  const html=items.join('');
  if($('msgs').dataset.html!==html){$('msgs').innerHTML=html;$('msgs').dataset.html=html}
}

const marks=()=>S.logs[S.day]?.marks||[];
function stateNow(){
  const m=marks(),last=m[m.length-1];
  const visited=new Set(m.filter(x=>x.type==='llegue').map(x=>x.to));
  for(const [ev,c] of Object.entries(S.cobros)){if(c.entregado)visited.add(ev+'_E');if(c.recogido)visited.add(ev+'_R')}
  return{last,visited,moving:last?.type==='camino'};
}
let chain=Promise.resolve();
function saveLog(day){
  ls.set('logs',S.logs);
  const doc=S.logs[day];
  chain=chain.then(async()=>{
    if(!S.db)throw 0;
    await S.db.doc('log/'+day).set(doc);flash('');
  }).catch(()=>flash('Guardado solo en este teléfono. Se reintentará con el siguiente toque.'));
}
const pausedMs=(m,end=Date.now())=>(m?.pauses||[]).reduce((t,p)=>t+Math.max(0,Math.min(p.hasta||end,end)-p.desde),0);
const openPause=m=>m?.pauses?.find(p=>!p.hasta)||null;
const canPause=st=>canStart()&&!!st.last&&st.last.type!=='libre'&&!(st.last.type==='llegue'&&st.last.to==='H');
const closePauses=(list,ts)=>list.map((m,i)=>i===list.length-1&&openPause(m)?{...m,pauses:m.pauses.map(p=>p.hasta?p:{...p,hasta:ts})}:m);
function togglePause(){
  const list=marks(),last=list[list.length-1];if(!last||!canPause(stateNow()))return;
  const now=Date.now();
  const next=openPause(last)?closePauses(list,now):[...list.slice(0,-1),{...last,pauses:[...(last.pauses||[]),{desde:now}]}];
  S.logs[S.day]={marks:next,updated:now};S.gate=null;saveLog(S.day);render();
}
/* Se guarda de inmediato (el iPhone puede dormir la app al abrir Maps); luego=true solo aplaza el repintado */
function addMark(m,luego){
  const arr=[...closePauses(marks(),m.ts),m];
  S.logs[S.day]={marks:arr,updated:Date.now()};
  saveLog(S.day);if(luego)setTimeout(render,0);else render();
}
const realToday=()=>isoDay(new Date());
const canStart=()=>S.day===realToday()||(!!S.estado.prueba&&S.sim===S.day);
const noHourBox=()=>noHour().filter(e=>e.start.date===S.day).map(e=>`<div class="note warn">${esc(e.summary)}: está sin hora en el calendario. Ponle hora de llegada y de recolección para que entre en la ruta.</div>`).join('');
function soloCard(j){
  const c=S.cobros[j.ev]||{},pick=j.kind==='R',done=pick?!!c.devuelto:delivered(j.ev),today=realToday();
  const open=S.day<=today||canStart(),waiting=pick&&!delivered(j.ev);
  const label=!open?'Se activa el '+dayLabel(S.day):waiting?'Primero marca la entrega':pick?'Marcar devuelto':'Marcar entregado';
  return `<article class="stop ${done?'done':''}"><div class="top"><span class="time">${hhmm(j.sched)}</span><span class="tag ${done?'fin':'home'}">${done?(pick?'Devuelto ✓':'Entregado ✓'):'Sin traslado'}</span></div><div class="name">${esc(j.name)}</div><div class="row marca"><span class="biz ${j.biz==='Ponentia'?'pon':''}">${j.biz}</span>${cancelBtn(j)}</div><div class="sub">${pick?'Te regresa el equipo':'Pasa por el equipo'} en casa o cerca. No cuenta en la ruta ni en gasolina.</div>${payBox(j)}${j.note?`<details data-note="${esc(j.id)}"><summary class="sub">Ver nota completa del evento</summary><div class="nota">${esc(j.note)}</div></details>`:''}${done?`<button type="button" data-solo="${esc(j.id)}" data-off="1">Quitar marca</button>`:`<button type="button" class="hecho" data-solo="${esc(j.id)}" ${open&&!waiting?'':'disabled'}>${label}</button>`}</article>`;
}
function pendBox(stops){
  const list=Object.keys(S.cobros).filter(ev=>isPending(ev)&&!stops.some(j=>j.ev===ev)).map(jobFor).filter(j=>j&&owed(j)!==0);
  return list.length?`<div class="pay owed"><div class="pend">Pagos pendientes de otros días</div>${list.map(j=>`<div><b>${esc(j.name)}</b> · ${esc(j.gear)} · ${esc(dayLabel(j.eventDate))} · falta ${money(owed(j))}</div>${paidRows(j)}${cobroForm(j,owed(j),false)}`).join('')}</div>`:'';
}
/* tipos: 'ojo' (se queda hasta tocarlo o cobrar), 'red' y 'cal' (se quitan al reconectar), '' normal */
let msgTipo='';
function flash(t,tipo=''){
  if(!t&&tipo!=='todo'&&msgTipo)return;
  if(t&&msgTipo==='ojo'&&tipo!=='ojo'&&tipo!=='')return;
  msgTipo=t?tipo:'';$('msg').textContent=t;$('msg').hidden=!t;
}
const quita=tipo=>{if(msgTipo===tipo)flash('','todo')};
$('msg').addEventListener('click',()=>flash('','todo'));

const hm=t=>hhmm(t).replace(/^0/,'');
const lista=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' y '+a[a.length-1];
function zona(j){
  const seg=String(j.maps||'').split(',').map(x=>x.trim());
  for(let i=0;i<seg.length;i++){const m=seg[i].match(/^\d{5}\s+(.+)/);if(m)return /santiago de quer/i.test(m[1])&&i>0?seg[i-1]:m[1]}
  return '';
}
function pinsOf(r){const m={};let n=0;for(const s of (r?r.steps:[]))if(!(s.j.place in m))m[s.j.place]={n:++n,kind:s.j.kind,names:[]};for(const s of (r?r.steps:[])){const p=m[s.j.place];if(!p.names.includes(s.j.name))p.names.push(s.j.name)}return m}
const pinHtml=(pins,k)=>pins[k]?`<span class="pin ${pins[k].kind==='R'?'r':''}">${pins[k].n}</span>`:'';
function groupsOf(r){const g=[[]];for(const s of r.steps){if(s.home&&!s.home.skipped)g.push([]);g[g.length-1].push(s)}return g}
function cargaDe(g){const ids=new Set(g.map(s=>s.j.id));return lista([...new Set(g.filter(s=>s.j.kind==='E'&&!(s.j.needs&&ids.has(s.j.needs))).map(s=>s.j.gear))])}
function renderHora(r,A,B,moved){
  const box=$('horaBox');if(!r){box.hidden=true;return}
  box.hidden=false;
  const pins=pinsOf(B||r),isB=r===B,groups=groupsOf(r);
  const lateNames=r.steps.filter(s=>s.late>0).map(s=>s.j.name);
  let lead=isB?`<b>Ruta B, óptima</b> (${r.km.toFixed(0)} km`+(A&&A.km-r.km>=1?` contra ${A.km.toFixed(0)} de la agenda`:'')+'; '+(moved.length?`hay que pedir cambio de hora a ${moved.length===1?'1 cliente':moved.length+' clientes'}`:'nadie tiene que cambiar de hora')+' y '+(lateNames.length?`llegas tarde con ${lista(lateNames)}`:'no llegas tarde a ninguno')+'):'
    :`<b>Ruta A, como está agendada</b> (${r.km.toFixed(0)} km; ${lateNames.length?'llegas tarde con '+lista(lateNames):'no llegas tarde a ninguno'}):`;
  lead+=` <span class="sub">Gasolina: ${(r.km/S.cfg.kmL).toFixed(1)} L ≈ $${(r.km/S.cfg.kmL*S.cfg.precio).toFixed(0)}.</span>`;
  const rows=[];
  const c0=cargaDe(groups[0]);
  rows.push([r.start,'','Sales de casa'+(c0?' con '+esc(c0):'')]);
  let gi=0;
  for(const s of r.steps){
    const j=s.j;
    if(s.home&&!s.home.skipped){gi++;const c=cargaDe(groups[gi]);rows.push([s.home.backArrive,'',`Pasas a casa; vuelves a salir a las ${hm(s.home.leave)}`+(c?' con '+esc(c):'')])}
    const feeds=r.steps.find(o=>o.j.needs===j.id);
    const z=zona(j);
    let t=j.kind==='E'?`Entrega ${esc(j.name)} (${esc(j.gear)})`:feeds?`Recoges el ${esc(j.combo)} con ${esc(j.name)}, va con ${esc(feeds.j.name)}`:`Recoges con ${esc(j.name)} (${esc(j.gear)})`;
    if(z)t+=`, ${esc(z)}`;
    if(isMoved(s))t+=` <span class="warn">· por confirmar, agendado ${hm(origT(j))}</span>`;
    if(s.late>0)t+=` <span class="warn">· llegas ${dur(s.late)} tarde</span>`;
    rows.push([s.arrive,pinHtml(pins,j.place),t]);
  }
  rows.push([r.end,'','Regresas a casa']);
  const conf=[];
  for(const s of r.steps){
    const j=s.j,p=Math.floor(s.arrive/5)*5;
    if(isMoved(s))conf.push(`<b>${esc(j.name)}:</b> pedir ${j.kind==='R'?'recoger':'entregar'} a las ${hm(p)} en vez de ${hm(origT(j))}.`);
    else if(j.kind==='R'&&j.date>j.eventDate&&!j.custom&&s.arrive<j.sched)conf.push(`<b>${esc(j.name)}:</b> recogerías a las ${hm(p)}; en el calendario termina a las ${hm(j.sched)}. Confirma que te entreguen a esa hora.`);
  }
  if(r.load)conf.push(esc(r.load)+'.');
  $('hora').innerHTML=`<p class="lead">${lead}</p><table><tbody>${rows.map(([t,p,x])=>`<tr><td class="t">${hm(t)}</td><td class="p">${p}</td><td>${x}</td></tr>`).join('')}</tbody></table>`+(conf.length?`<h3>Tienes que confirmar</h3><ul>${conf.map(x=>`<li>${x}</li>`).join('')}</ul>`:'');
}
S.maps={};
function encPoly(pts){let o='',pl=0,pg=0;for(const [lat,lng] of pts){const a=Math.round(lat*1e5),b=Math.round(lng*1e5);for(let d of [a-pl,b-pg]){d=d<0?~(d<<1):d<<1;while(d>=0x20){o+=String.fromCharCode((0x20|(d&0x1f))+63);d>>=5}o+=String.fromCharCode(d+63)}pl=a;pg=b}return o}
function fitView(pts,W,H){
  const lats=pts.map(p=>p[0]),lngs=pts.map(p=>p[1]);
  const y=l=>Math.log(Math.tan(Math.PI/4+l*Math.PI/360));
  const n=Math.max(...lats),s=Math.min(...lats),e=Math.max(...lngs),w=Math.min(...lngs);
  const dLng=Math.max((e-w)*1.3,.01),dY=Math.max((y(n)-y(s))*1.3,.0002);
  const z=Math.min(Math.log2(W*360/(512*dLng)),Math.log2(H*2*Math.PI/(512*dY)));
  const cy=(y(n)+y(s))/2,clat=(2*Math.atan(Math.exp(cy))-Math.PI/2)*180/Math.PI;
  return{center:{latitude:+clat.toFixed(6),longitude:+((e+w)/2).toFixed(6)},zoom:+Math.max(8,Math.min(15,z)).toFixed(2)};
}
function mapSpec(r,pins,color){
  const H=S.coords.H;if(!H)return null;
  const seq=[[H.lat,H.lng]];
  for(const s of r.steps){const c=S.coords[s.j.place];if(!c)return null;if(s.home&&!s.home.skipped)seq.push([H.lat,H.lng]);seq.push([c.lat,c.lng])}
  seq.push([H.lat,H.lng]);
  const marks=Object.entries(pins).map(([k,p])=>({type:'marker',longitude:S.coords[k].lng,latitude:S.coords[k].lat,label:String(p.n),color:p.kind==='R'?'2f6f16':'0b7ab5'}));
  return{...fitView(seq,640,640),size:{width:640,height:640},highDensity:true,overlays:[{type:'path',encodedPolyline:encPoly(seq),strokeColor:color,strokeWidth:4,strokeOpacity:.75},{type:'marker',longitude:H.lng,latitude:H.lat,label:'home',color:'f16e22',size:'large'},...marks]};
}
function imgOf(x,seen=new Set()){
  if(!x||typeof x!=='object'||seen.has(x))return null;seen.add(x);
  if(x.type==='image'&&typeof x.data==='string')return 'data:'+(x.mimeType||'image/png')+';base64,'+x.data;
  for(const v of Object.values(x)){const f=imgOf(v,seen);if(f)return f}
  return null;
}
function urlOf(x){const m=JSON.stringify(x||'').match(/https:\/\/api\.mapbox\.com\/styles\/[^"\s\\]+/);return m?m[0]:null}
async function loadMap(key,spec){
  if(!S.mcp){S.maps[key]={err:'Configura la app para ver el mapa.'};paintMapa();return}
  S.maps[key]={loading:true};paintMapa();
  try{
    const res=await S.mcp.callTool('Google Maps','static_map_image_tool',spec);
    const img=imgOf(res),url=urlOf(res);
    S.maps[key]=img||url?{img,url}:{err:'Google Maps no regresó la imagen.'};
  }catch(e){S.maps[key]={err:'No se pudo cargar el mapa.',retry:true}}
  paintMapa();
}
function renderMapa(A,B){
  const box=$('mapaBox');
  if(!A&&!B){box.hidden=true;S.mapView=null;return}
  box.hidden=false;
  const pins=pinsOf(B||A),same=A&&B&&A.steps.map(s=>s.j.id).join()===B.steps.map(s=>s.j.id).join();
  const list=[];
  if(B)list.push({k:'B',title:same?'Tu ruta (ya es la óptima)':'B · Óptima',r:B,color:'153460'});
  if(A&&!same)list.push({k:'A',title:'A · Como está agendada',r:A,color:'8a5a00'});
  S.mapView={pins,list:list.map(m=>{const spec=mapSpec(m.r,pins,m.color);return{...m,spec,key:spec?JSON.stringify(spec):null}})};
  paintMapa();
}
function paintMapa(){
  const v=S.mapView;if(!v)return;
  const open=$('mapaBox').open;
  if(open)for(const m of v.list)if(m.key&&!S.maps[m.key])loadMap(m.key,m.spec);
  const thumb=m=>{const st=m.key?S.maps[m.key]:{err:'Faltan coordenadas de alguna parada.'};
    if(!st)return '<span class="sub">Abre para cargar</span>';
    if(st.loading)return '<span class="sub">Cargando mapa…</span>';
    if(st.err)return `<span class="sub">${esc(st.err)}</span>`;
    return st.img?`<img src="${st.img}" alt="Mapa ${esc(m.title)}">`:'<span class="sub">Ver en el navegador</span>'};
  const html=`<div class="maps">${v.list.map(m=>{const st=m.key&&S.maps[m.key];return `<figure><button type="button" class="mapthumb" ${st&&(st.img||st.url)?`data-mapzoom="${m.k}"`:st&&st.retry?`data-maprt="${m.k}"`:''}>${thumb(m)}</button><figcaption><b>${esc(m.title)}</b> · ${m.r.km.toFixed(0)} km · ${hm(m.r.start)} a ${hm(m.r.end)}${st&&st.retry?' · toca para reintentar':''}</figcaption></figure>`}).join('')}</div>
  <div class="legend"><span><span class="pin" style="background:#f16e22">⌂</span>Casa</span>${Object.values(v.pins).map(p=>`<span><span class="pin ${p.kind==='R'?'r':''}">${p.n}</span>${esc(p.names.join(' y '))}</span>`).join('')}</div>
  <p class="sub" style="margin:0">Azul: primero entregas · Verde: primero recoges. Las líneas unen las paradas en orden (no siguen las calles). Toca un mapa para verlo grande.</p>`;
  if($('mapa').dataset.html!==html){$('mapa').innerHTML=html;$('mapa').dataset.html=html}
}
document.addEventListener('click',ev=>{
  const t=ev.target.closest('[data-mapzoom],[data-mapclose],[data-mapbig],[data-maprt]');if(!t||!S.mapView)return;
  const m=S.mapView.list.find(x=>x.k===(t.dataset.mapzoom||t.dataset.maprt));
  if(t.dataset.maprt&&m){delete S.maps[m.key];paintMapa()}
  else if(t.dataset.mapzoom&&m){const st=S.maps[m.key];
    if(!st.img&&st.url){location.href=st.url;return}
    $('zImg').src=st.img;$('zTitle').textContent=m.title+' · '+m.r.km.toFixed(0)+' km';$('zLink').href=st.url||'#';$('zLink').hidden=!st.url;$('zoomMap').classList.remove('big');$('zoomMap').querySelector('[data-mapbig]').textContent='Acercar';$('zoomMap').hidden=false}
  else if(t.dataset.mapclose)$('zoomMap').hidden=true;
  else if(t.dataset.mapbig){const z=$('zoomMap').classList.toggle('big');t.textContent=z?'Alejar':'Acercar'}
});

let view={order:[],names:{},pauses:new Set()};
function render(){
  $('test').hidden=!S.estado.prueba;
  const jobs=parseJobs(),today=isoDay(new Date());
  const since=new Date();since.setDate(since.getDate()-2);
  const days=[...new Set([today,...jobs.map(j=>j.date),...noHour().map(e=>e.start.date),...canceladasApp().map(([,c])=>c.fechaEvento)])].filter(d=>d>=today).sort();
  if(!days.includes(S.day))S.day=today;
  const scroll=$('days').scrollLeft;
  $('days').innerHTML=days.map(d=>`<button type="button" data-day="${d}" class="${d===today?'today':''}" aria-pressed="${d===S.day}">${d===today?'Hoy · ':''}${esc(dayLabel(d))}</button>`).join('');
  $('days').scrollLeft=scroll;
  renderSettings();
  const stops=jobs.filter(j=>j.date===S.day).sort((a,b)=>a.sched-b.sched);
  if(!stops.length){
    view={order:[],names:{},pauses:new Set()};$('routes').innerHTML='';$('capture').innerHTML='';$('capture').dataset.html='';
    $('advice').innerHTML=noHourBox()+pendBox([]);$('list').innerHTML=`<p class="note">${S.day===today?'Hoy no tienes entregas ni recolecciones.':'Sin entregas ni recolecciones ese día.'} Arriba puedes consultar los siguientes días.</p>`+canceladasHtml(S.day);
    $('plan').hidden=true;$('msgsBox').hidden=true;renderBar(null);renderStats(jobs);renderSemana(jobs);renderDinero(jobs);return;
  }
  const routed=stops.filter(j=>!j.solo),solos=stops.filter(j=>j.solo);
  const {ready,missing,pairs}=withDistances(routed);
  for(const j of stops){const k=j.place||j.tmp;if(!S.coords[k]){const c=parseCoords(j.loc)||j.geo;if(c)S.coords={...S.coords,[k]:c}}}
    const cerrado=routed.length&&routed.every(doneJ);
  if(cerrado)pairs.clear()
  renderCapture(pairs,cerrado?[]:routed.filter(esAprox));
  if(pairs.size)autoLegs(routed);
  const home=!!Number(S.cfg.casa);
  const asBooked=ready.map(j=>j.accepted?{...j,from:j.orig[0],to:j.orig[1],custom:false}:j);
  const flex=ready.map(j=>j.custom?j:j.kind==='E'?{...j,from:j.sched-Math.max(S.cfg.flex,S.cfg.antes),show:j.orig}:j.date>j.eventDate?{...j,from:j.from-S.cfg.antes,show:j.orig}:j);
  const A=ready.length?simulate(asBooked,{home}):null,bo=ready.length?bestOrder(flex,home):null,B=bo?simulate(bo,{home}):null;
  const moved=B?B.steps.filter(isMoved):[];
  const gas=r=>r.km/S.cfg.kmL;
  const card=(k,title,r,extra)=>r&&ready.length?`<button type="button" class="route" data-route="${k}" aria-pressed="${S.route===k}"><i>${title}</i><b>${r.km.toFixed(0)} km</b><span>${dur(r.drive)} · $${(gas(r)*S.cfg.precio).toFixed(0)}</span><span>${hhmm(r.start)} a ${hhmm(r.end)}</span>${extra}</button>`:'';
  const same=A&&B&&A.steps.map(s=>s.j.id).join()===B.steps.map(s=>s.j.id).join();
  const diff=A&&B?A.km-B.km:0;
  const saving=diff>=1?`<span class="ok">Ahorras ${diff.toFixed(0)} km · $${(diff/S.cfg.kmL*S.cfg.precio).toFixed(0)}</span>`:same?'<span>Mismo orden que A</span>':'<span class="ok">Mejora los horarios</span>';
  $('routes').innerHTML=card('A','A · Agendada',A,A?.late?'<span class="warn">Llegas tarde '+dur(A.late)+'</span>':'')+card('B','B · Óptima',B,(B?.late?'<span class="warn">Llegas tarde '+dur(B.late)+'</span>':saving)+(moved.length?`<span>Requiere mover ${moved.length} cliente${moved.length>1?'s':''}</span>`:''));
  const r=S.route==='A'?A:B;
  renderHora(r,A,B,moved);renderMapa(A,B);renderMsgs(r);
  let adv=[];
  const enRuta=canStart()&&marks().length>0,pk0=S.day+'|'+enRuta;
  $('plan').hidden=!r;$('plan').classList.toggle('compacto',enRuta);
  if(S.planKey!==pk0){S.planKey=pk0;$('plan').open=!enRuta}
  if(r)$('planSum').textContent=`Ruta ${S.route} · ${r.km.toFixed(0)} km · terminas ${hhmm(r.end)}`;
  if(missing.length&&!cerrado)adv.push(`<div class="note warn">Falta calcular distancias de: ${missing.map(j=>esc(j.name)+' ('+hhmm(j.sched)+')').join(', ')}. No entran en los totales hasta capturarlas abajo o pedir “actualiza rutas”.</div>`);
  if(r?.load)adv.push(`<div class="note warn">${esc(r.load)}.</div>`);
  if(r){
    const other=x=>x&&simulate(x.steps.map(s=>s.j),{home:!home});
    const oa=other(A),ob=other(B);
    $('huecos').innerHTML=(`<p class="sub">En huecos largos</p><div class="dos" role="group" aria-label="Huecos largos"><button type="button" data-gap="1" aria-pressed="${home}">Regreso a casa</button><button type="button" data-gap="0" aria-pressed="${!home}">Espero en la zona</button></div>${oa&&ob?`<div class="leg">${home?'Esperando en la zona':'Regresando a casa'} serían: A ${oa.km.toFixed(0)} km, B ${ob.km.toFixed(0)} km.</div>`:''}`);
  }
  const ofDay=[...new Map(stops.map(j=>[j.ev,j])).values()];
  const due=porCobrar(stops);
  const got=f=>ofDay.flatMap(j=>pagos(j.ev)).filter(p=>p.forma===f).reduce((t,p)=>t+p.monto,0);
  adv.push(`<div class="pay"><div class="sums"><div><span>Por cobrar</span><b>${money(due)}</b></div><div><span>Efectivo</span><b>${money(got('efectivo'))}</b></div><div><span>Transfer.</span><b>${money(got('transferencia'))}</b></div></div></div>`);
  const pk=ofDay.length?stops.map(punct).filter(Boolean):[];
  if(pk.length){const n=k=>pk.filter(x=>x.k===k).length,lab={ok:'a tiempo',tarde:'tarde',fuera:'fuera'};adv.push(`<div class="semres">${['ok','tarde','fuera'].filter(k=>n(k)).map(k=>`<span class="${k}"><i></i>${n(k)} ${lab[k]}</span>`).join(' · ')}</div>`)}
  adv.push(noHourBox(),pendBox(stops));
  if(!(document.activeElement?.tagName==='INPUT'&&$('advice').contains(document.activeElement)))$('advice').innerHTML=adv.join('');$('advice').style.cssText='display:flex;flex-direction:column;gap:8px';
  const order=r?[...r.steps.map(s=>s.j),...missing]:routed;
  view={order,names:Object.fromEntries(order.map(j=>[j.id,(j.kind==='E'?'Entrega ':'Recolección ')+j.name])),pauses:new Set((r?.steps||[]).filter(x=>x.home&&!x.home.skipped).map(x=>x.j.id))};
  view.route=r;view.names.H='Casa';view.refs=Object.fromEntries(order.map(j=>{const s=r?.steps.find(x=>x.j.id===j.id);return [j.id,Math.max(s?Math.round(s.arrive):j.sched,j.sched)]}));
    const live=canStart(),enCurso=stateNow().last?.to,cur=live?(order.find(j=>j.id===S.target&&!doneJ(j))||order.find(j=>j.id===enCurso&&!doneJ(j))||order.find(j=>!doneJ(j))):null,upcoming=cur;view.cur=cur;
  const html=order.length?[`<h2>Recorrido de la ruta ${S.route}</h2>`]:[];
  const openNote=[...document.querySelectorAll('details[data-note][open]')].map(d=>d.dataset.note);
  const openWin=[...document.querySelectorAll('details[data-win][open]')].map(d=>d.dataset.win);
  for(const j of order){
    const s=r?.steps.find(x=>x.j.id===j.id);
    if(s?.home){const h=s.home;const going=live&&upcoming?.id===j.id;html.push(h.skipped?`<div class="leg">Hueco de ${dur(s.idle)}. Ir a casa sumaría ${h.extraKm.toFixed(0)} km.</div>`:`<div class="pause ${going?'now':''}"><b>🏠 Regreso a casa · hueco de ${dur(s.idle)}</b>Sales ${hhmm(h.backLeave)}, llegas ${hhmm(h.backArrive)} y vuelves a salir ${hhmm(h.leave)}. Suma ${h.extraKm.toFixed(0)} km contra esperar en la zona.</div>`)}
    else if(s&&s.idle>=30)html.push(`<div class="leg">Hueco libre de ${dur(s.idle)}</div>`);
    if(s)html.push(`<div class="leg">Salir ${hhmm(s.depart)} · ${(s.home&&!s.home.skipped?s.home.b:s.leg).km.toFixed(1)} km · ${dur((s.home&&!s.home.skipped?s.home.b:s.leg).min)}</div>`);
    const win=j.show||[j.from,j.to];
    const flag=s&&S.route==='B'&&isMoved(s)?`<div class="warn">Por confirmar: agendado ${hhmm(origT(j))}, propuesto ${hhmm(Math.floor(s.arrive/5)*5)}</div>`:S.route==='B'&&j.accepted?`<div class="ok">Cliente aceptó las ${hhmm(j.from)}</div>`:'';
    const k=order.indexOf(j),fin=doneJ(j),now=!!cur&&cur.id===j.id;
    const st=stateNow(),aqui=now&&(st.visited.has(j.id)||nextTarget(st)===j.id),yendo=st.moving&&st.last.to===j.id,avisa=live&&!fin&&(yendo||!st.visited.has(j.id));
    const botones=[aqui?'':`<a class="link" data-nav="${esc(j.id)}" target="_blank" rel="noopener" href="${mapsUrl(j.maps)}">Navegar al evento</a>`,live&&!fin&&!now?`<button type="button" data-pick="${esc(j.id)}">Elegir como siguiente</button>`:'',avisa&&j.phone&&!yendo?`<a class="link" data-wa="${esc(j.id)}" target="_blank" rel="noopener" href="${waHref(j)}">Avisar por WhatsApp</a>`:''].join('');
    html.push(`<article id="c_${esc(j.id)}" class="stop c${k%10} ${fin?'done':''} ${fin&&isPending(j.ev)?'debe':''} ${now?'now':''}"><div class="top"><div class="quien"><span class="time"><span class="num">${k+1}</span>${s?hhmm(s.arrive):hhmm(j.sched)}</span><div class="name">${esc(j.name)}</div></div>${fin?`<span class="tag fin">${j.kind==='E'?'Entregado ✓':'Recogido ✓'}</span>`:stkHtml(j)}</div><div class="row marca">${now?'<span class="tag ahora">Ahora</span>':''}<span class="biz ${j.biz==='Ponentia'?'pon':''}">${j.biz}</span>${cancelBtn(j)}</div><div class="addr">${esc(j.full||j.maps)}</div>${!fin&&esAprox(j)?'<div class="warn">Ubicación aproximada: la distancia puede estar mal. Corrígela en “Corregir ubicación aproximada”.</div>':''}<div class="sub">${j.kind==='E'?'Entregar':'Recoger'} de ${hhmm(win[0])} a ${hhmm(win[1])} · ${j.svc} min en sitio</div>${flag}${s?.late?`<div class="warn">Llegarías ${dur(s.late)} tarde</div>`:''}${payBox(j,live)}${botones?`<div class="row">${botones}</div>`:''}${avisa&&!j.phone?'<div class="sub">Sin celular para avisar por WhatsApp: agrega “Cel: 442…” en el evento del calendario.</div>':''}${live?finishBox(j):''}${S.win[j.id]?`<button type="button" data-unwin="${esc(j.id)}">Quitar horario especial</button>`:''}${j.note?`<details data-note="${esc(j.id)}" ${openNote.includes(j.id)?'open':''}><summary class="sub">Ver nota completa</summary><div class="nota">${esc(j.note)}</div></details>`:''}</article>`);
  }
  if(r?.back)html.push(`<div class="leg">Regreso a casa: ${r.back.km.toFixed(1)} km · ${dur(r.back.min)} · llegas ${hhmm(r.end)}</div>`);
  if(solos.length)html.push('<h2>Sin traslado</h2>',...solos.map(soloCard));
  html.push(canceladasHtml(S.day));
  const ae=document.activeElement;
  if(!(ae&&ae.tagName==='INPUT'&&$('list').contains(ae)))$('list').innerHTML=html.join('');
  renderBar(cur);renderStats(jobs);renderSemana(jobs);renderDinero(jobs);
    const jk=S.day+'|'+(cur?cur.id:'');
  if(cur&&document.body.dataset.v==='hoy'&&S.jumped!==jk&&(S.cobrosLoaded||!S.db)){S.jumped=jk;requestAnimationFrame(()=>scrollCard(cur.id))}
}
const pauseDue=(id,st)=>view.pauses.has(id)&&st.last?.type==='llegue'&&st.last.to!=='H'&&st.last.to!==id;
function nextTarget(st){
  if(st.moving)return st.last.to;
  const find=id=>view.order.find(j=>j.id===id);
  const atHome=st.last?.to==='H';
  const usable=j=>j&&!blocked(j)&&!st.visited.has(j.id)&&!pauseDue(j.id,st);
  if(S.target&&usable(find(S.target)))return S.target;
    const back=S.target&&find(S.target);
  if(back&&!blocked(back)&&st.visited.has(back.id)&&st.last?.to!==back.id)return S.target;
  const n=view.order.find(j=>!st.visited.has(j.id)&&!blocked(j));
  if(n)return pauseDue(n.id,st)?'H':n.id;
  return st.last&&!atHome&&st.last.type!=='libre'?'H':null;
}
const mapsUrl=q=>'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination='+encodeURIComponent(q);
const destino=id=>id==='H'?S.homeAddr:view.order.find(j=>j.id===id)?.maps;
function renderBar(cur){
  const live=canStart(),b=$('main'),st=stateNow();
  $('bar').hidden=false;
  for(const id of ['undo','pausaCasa','aviso','gate','sim','otra','avisar','acaba'])$(id).hidden=true;
  b.hidden=!live||!view.order.length;b.disabled=false;b.dataset.act='';b.dataset.to='';
  if(!view.order.length||!live){$('statusText').textContent=view.order.length?'Solo consulta: el registro se activa el día del evento':'';return}
  const left=view.order.filter(j=>!doneJ(j)).length;
  const pon=(act,to,titulo,detalle)=>{b.dataset.act=act;b.dataset.to=to;b.innerHTML=`<span>${esc(titulo)}</span>${detalle?`<small>${esc(detalle)}</small>`:''}`};
  const det=j=>(j.kind==='E'?'Entrega':'Recoger')+' · '+j.gear;
  let texto=`Te faltan ${left} de ${view.order.length} paradas`;
  $('undo').hidden=!st.last;
  if(st.moving){
    const to=st.last.to,j=view.order.find(x=>x.id===to);
    pon('llegue',to,to==='H'?'Llegué a casa':'Ya llegué',j?j.name+' · '+det(j):'');
    texto=`En camino desde ${clock(st.last.ts)}`;
    $('otra').hidden=false;$('otra').href=mapsUrl(destino(to)||'');
    if(j?.phone){const w=$('avisar');w.hidden=false;w.dataset.wa=j.id;w.href=waHref(j)}
    cerca(to);
  }else if(cur&&st.last?.type==='llegue'&&st.last.to===cur.id){
    pon('cobrar',cur.id,owed(cur)>0?'Cobrar y terminar':'Terminar aquí',cur.name+' · '+det(cur));
    texto=`Llegaste ${clock(st.last.ts)}`;
  }else{
    const n=nextTarget(st);
    if(n==='H')pon('camino','H','Regresar a casa','');
    else if(n){const j=view.order.find(x=>x.id===n);pon('camino',n,'Navegar a '+j.name.split(' ')[0],det(j))}
    else if(cur){pon('camino',cur.id,'Navegar a '+cur.name.split(' ')[0],det(cur))}
    if(st.last?.type==='libre')texto=`Terminaste entregas ${clock(st.last.ts)}`+(left?` · te falta${left>1?'n':''} ${left}`:'');
    if(!n&&!cur){b.innerHTML='<span>Día terminado ✓</span>';b.disabled=true;texto=st.last?.type==='libre'?'Jornada terminada '+clock(st.last.ts):'Todas las paradas cerradas'}
  }
  /* Terminar sin volver a casa: al tocar regreso a casa, sin paradas pendientes o con 60 min o más antes de la siguiente salida */
  const enCasa=st.last?.type==='llegue'&&st.last.to==='H',sig=b.dataset.to,sale=view.route?.steps.find(x=>x.j.id===sig)?.depart,ahora=new Date();
  const hueco=sale!=null&&sale-(ahora.getHours()*60+ahora.getMinutes())>=60;
  if(st.last&&st.last.type!=='libre'&&!enCasa&&b.dataset.act!=='cobrar'&&(sig==='H'||(!st.moving&&(!left||hueco)))){
    $('acaba').hidden=false;
    $('acaba').innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.500l2.700 2.700L16 9.500"/></svg><span>'+(left?'Terminar entregas por ahora':'Terminar jornada')+'</span>';
  }
  if(canPause(st)){const p=$('pausaCasa');p.hidden=false;p.textContent=openPause(st.last)?'▶ Seguir':'⏸ Pausa';p.classList.toggle('on',!!openPause(st.last));if(openPause(st.last))texto='⏸ En pausa desde '+clock(openPause(st.last).desde)}
  $('statusText').textContent=texto;revisaNueva();
}
let ultimaPos=0,revisaNueva=()=>{};
function cerca(id){
  const j=view.order.find(x=>x.id===id),c=id==='H'?S.coords.H:j&&S.coords[j.place||j.tmp];
  if(!c||!navigator.geolocation||Date.now()-ultimaPos<20000)return;ultimaPos=Date.now();
  navigator.geolocation.getCurrentPosition(p=>{
    const r=Math.PI/180,dy=(p.coords.latitude-c.lat)*r,dx=(p.coords.longitude-c.lng)*r*Math.cos(c.lat*r),m=Math.hypot(dx,dy)*6371000;
    if(m<300&&stateNow().moving&&stateNow().last.to===id)$('statusText').textContent='Ya estás en el lugar'+(j?' de '+j.name:'')+'. Toca “Ya llegué”.';
  },()=>{},{enableHighAccuracy:true,maximumAge:15000,timeout:10000});
}
function renderStats(jobs){
  const rows=[],agg={},tot={};
  for(const day of Object.keys(S.logs).sort().reverse()){
    const m=S.logs[day].marks||[];
    for(let i=0;i<m.length;i++){
      const x=m[i],y=m[i+1];if(!y)continue;
      const held=pausedMs(x,y.ts)/60000,min=(y.ts-x.ts)/60000-held;
      const T=tot[day]=tot[day]||{drive:0,site:0,km:0,held:0};
      if((x.type==='camino'&&y.type==='llegue')||(x.type==='llegue'&&y.type!=='llegue'&&x.to!=='H'))T.held+=held;
      if(x.type==='camino'&&y.type==='llegue'){T.drive+=min;T.km+=x.km||0}
      if(x.type==='llegue'&&y.type!=='llegue'&&x.to!=='H')T.site+=min;
      if(x.type==='camino'&&y.type==='llegue')rows.push([day,'Manejo',x.label,clock(x.ts),dur(min),x.estMin?dur(x.estMin):'—',x.km?x.km.toFixed(1):'—',held?dur(held):'—']);
      if(x.type==='llegue'&&y.type!=='llegue'&&x.to!=='H'){rows.push([day,'En sitio',x.label,clock(x.ts),dur(min),x.svc?dur(x.svc):'—','',held?dur(held):'—']);const k=x.cat||'otro';(agg[k]=agg[k]||[]).push(min)}
    }
  }
  const avg=Object.entries(agg).map(([k,v])=>`${esc(k)}: ${dur(v.reduce((a,b)=>a+b,0)/v.length)} (${v.length})`).join(' · ');
  const days=Object.entries(tot).filter(([,T])=>T.drive||T.site).slice(0,15).map(([d,T])=>{const l=T.km/S.cfg.kmL;return `<p class="sub"><b>${esc(dayLabel(d))}</b>: manejo ${dur(T.drive)} · en sitio ${dur(T.site)}${T.held?' · pausas '+dur(T.held):''} · ${T.km.toFixed(0)} km · ${l.toFixed(1)} L ≈ ${money(Math.round(l*S.cfg.precio))}</p>`}).join('');
  $('stats').innerHTML=rows.length?`${days}<p class="sub">Promedio en sitio, incluye esperas. ${avg}</p><div class="scroll"><table><tr><th>Día</th><th>Tipo</th><th>Destino</th><th>Inicio</th><th>Real</th><th>Plan</th><th>Km plan</th><th>Pausa</th></tr>${rows.slice(0,80).map(r=>'<tr>'+r.map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')}</table></div>`:'<p class="sub">Con tus toques en el botón naranja se guardan el tiempo de manejo y el tiempo en cada sitio.</p>';
}
function renderSemana(jobs){
  const hoy=realToday(),dias=[...new Set(jobs.map(j=>j.date))].filter(d=>d>=hoy).sort();
  $('semana').innerHTML='<h2 class="tit">Próximos días</h2>'+(dias.length?dias.map(d=>{const l=jobs.filter(j=>j.date===d).sort((a,b)=>a.sched-b.sched);
    const due=porCobrar(l);
    return `<button type="button" class="dia ${d===hoy?'hoy':''}" data-ver="${d}"><span class="dia-1"><b>${d===hoy?'Hoy · ':''}${esc(dayLabel(d))}</b>${due>0?`<strong>${money(due)} por cobrar</strong>`:''}<i aria-hidden="true">›</i></span><span class="dia-2">${l.length} parada${l.length>1?'s':''}</span>${l.map(j=>`<span class="dia-p"><b>${hhmm(j.sched)}</b><span>${j.kind==='E'?'Entrega':'Recoger'}</span><span>${esc(j.name)}</span></span>`).join('')}</button>`}).join(''):'<p class="note">No hay rentas en los próximos días.</p>');
}
function renderDinero(jobs){
  const lunes=new Date();lunes.setHours(0,0,0,0);lunes.setDate(lunes.getDate()-(lunes.getDay()+6)%7);
  const todos=Object.entries(S.cobros).flatMap(([ev,c])=>(c.pagos||[]).map(p=>({...p,cliente:c.cliente}))).sort((a,b)=>b.ts-a.ts);
  const sem=todos.filter(p=>p.ts>=lunes.getTime()),suma=f=>sem.filter(p=>p.forma===f).reduce((t,p)=>t+p.monto,0);
  const pend=Object.keys(S.cobros).filter(isPending).map(jobFor).filter(j=>j&&owed(j)>0);
  const fin=new Date(lunes);fin.setDate(fin.getDate()+6);const corta=d=>d.toLocaleDateString('es-MX',{day:'numeric',month:'short'}),ef=suma('efectivo'),tr=suma('transferencia');
  const html=`<div class="caja"><p class="sub"><b>Cobrado esta semana</b> · ${corta(lunes)} al ${corta(fin)}</p><b class="grande">${money(ef+tr)}</b>${sem.length?`<div class="dos"><div><span class="sub">Efectivo</span><b>${money(ef)}</b></div><div><span class="sub">Transferencia</span><b>${money(tr)}</b></div></div>`:'<p class="sub">Aún no hay cobros esta semana</p>'}</div>`
    +(pend.length?`<h2 class="tit">Te deben</h2>${pend.map(j=>`<div class="caja"><div class="fila"><div><b>${esc(j.name)}</b><span class="sub">${esc(dayLabel(j.eventDate))}</span></div><b class="debe-m">${money(owed(j))}</b></div>${S.abre===j.ev?cobroForm(j,owed(j),false):''}<button type="button" data-abre="${esc(j.ev)}" aria-expanded="${S.abre===j.ev}">${S.abre===j.ev?'Cerrar':'Registrar pago'}</button></div>`).join('')}`:'')
    +(todos.length?`<h2 class="tit">Cobros</h2><div class="caja filas">${todos.slice(0,40).map(p=>`<div class="fila"><div><b>${esc(p.cliente)}</b><span class="sub">${esc(dayLabel(isoDay(new Date(p.ts))))} ${clock(p.ts)} · ${p.forma==='efectivo'?'Efectivo':'Transferencia'}</span></div><b class="monto">${money(p.monto)}</b></div>`).join('')}</div>`:'');
  if(!(document.activeElement?.tagName==='INPUT'&&$('dinero').contains(document.activeElement)))$('dinero').innerHTML=html;
}
function renderSettings(){
  const box=$('settings');if(box.contains(document.activeElement))return;
  box.innerHTML=Object.keys(LABELS).map(k=>`<label for="s_${k}">${LABELS[k]}</label><input id="s_${k}" data-set="${k}" ${/aud(Desde|Hasta)/.test(k)?'type="time"':'type="text" inputmode="decimal"'} value="${esc(k==='precio'?Number(S.cfg[k]).toFixed(2):S.cfg[k])}">`).join('')+`<span class="sub" style="grid-column:1/-1">Sales y regresas a: ${esc(S.homeAddr||'sin capturar')}. Distancias tomadas de Google Maps; los km registrados son los del plan, no del GPS.</span>`;
}

/* Los minutos se recalculan justo al tocar */
for(const t of ['pointerdown','click'])document.addEventListener(t,ev=>{const w=ev.target.closest('a[data-wa]'),j=w&&view.order.find(x=>x.id===w.dataset.wa);if(j?.phone)w.href=waHref(j)},true);
document.addEventListener('click',ev=>{
  const a=ev.target.closest('a[data-nav]');if(!a||!canStart())return;
  const id=a.dataset.nav,cur=view.cur,j=view.order.find(x=>x.id===id);
  if(!j||doneJ(j)||!cur)return;
  if(cur.id===id){irA(id);return}
  if(cur.kind==='R'&&stateNow().visited.has(cur.id)){
    const left=owed(cur);
    if(left>0&&!isPending(cur.ev)){S.alertPago=cur.id;flash('Ojo: '+cur.name+' no te ha pagado '+money(left)+' y ya lo recogiste. Anótalo en su tarjeta (o “Queda pendiente”).','ojo')}
    else saveCobro(cur,pagos(cur.ev),{recogido:Date.now(),refRecogida:refMs(cur)});
  }
  if(cur.kind==='E'&&owed(cur)>0&&!isPending(cur.ev)&&stateNow().last?.to===cur.id)flash('Ojo: saliste sin anotar el cobro de '+cur.name+'.','ojo');
  S.target=id;irA(id);
});
function irA(id){
  const st=stateNow(),j=view.order.find(x=>x.id===id);if(!j||(st.moving&&st.last.to===id)){setTimeout(render,0);return}
  const desde=st.last?(st.last.to==='H'?'H':view.order.find(x=>x.id===st.last.to)?.place):'H',l=desde&&leg(desde,j.place);
  addMark({ts:Date.now(),type:'camino',to:id,label:view.names[id]||id,cat:(j.kind==='E'?'Instalar ':'Recoger ')+(j.audio?'audio':'inflable'),svc:j.svc,...(l?{km:l.km,estMin:l.min}:{})},true);
}
document.addEventListener('click',ev=>{
  const t=ev.target.closest('button');if(!t)return;
  if(t.dataset.abre){S.abre=S.abre===t.dataset.abre?null:t.dataset.abre;t.blur();render()}
  else if(t.dataset.pay){
    const j=jobFor(t.dataset.pay),input=t.closest('.cobro').querySelector('input');
    const monto=Number(input.value.replace(/[$,\s]/g,''));
    if(j&&t.dataset.forma==='efectivo'&&!cashOk(j)){S.cashWarn=j.ev;t.blur();render();return}
    S.cashWarn=null;
    if(!j||!(monto>0)){flash('Escribe cuánto cobraste.');return}
    input.blur();t.blur();flash('','todo');addPay(j,monto,t.dataset.forma);render();
  }
  else if(t.dataset.pend){
    const j=jobFor(t.dataset.pend);
    if(j){t.blur();saveCobro(j,pagos(j.ev),{pendiente:isPending(j.ev)?null:Date.now()});render()}
  }
  else if(t.dataset.delpay){
    const j=jobFor(t.dataset.delpay);
    if(j){const list=pagos(j.ev).filter((_,i)=>i!==Number(t.dataset.i)),c=S.cobros[j.ev]||{};saveCobro(j,list,(c.entregado||c.recogido)&&faltaCon(j,list)>0?{pendiente:c.pendiente||Date.now()}:{});render()}
  }
  else if(t.dataset.deliv){
    const j=jobFor(t.dataset.deliv);
    if(j){saveCobro(j,pagos(j.ev),{entregado:Date.now()});render()}
  }
  else if(t.dataset.solo){
    const j=parseJobs().find(x=>x.id===t.dataset.solo);
    if(j){const v=t.dataset.off?null:Date.now();saveCobro(j,pagos(j.ev),j.kind==='R'?{devuelto:v}:{entregado:v});t.blur();render()}
  }
  else if(t.dataset.undeliv){
    const j=jobFor(t.dataset.undeliv);
    if(j){saveCobro(j,pagos(j.ev),{entregado:null});render()}
  }
  else if(t.dataset.gate){
    const gate=S.gate,j=gate&&jobFor(gate.ev),how=t.dataset.gate;S.gate=null;
    if(j&&how!=='no'){
      if(how==='pendiente')saveCobro(j,pagos(j.ev),{pendiente:Date.now()});else addPay(j,owed(j),how);
      S.target=gate.mark.to;addMark({...gate.mark,ts:Date.now()});
    }else render();
  }
  else if(t.id==='refresh')refreshCal(t);
  else if(t.dataset.leg)saveLeg(t.dataset.leg);
  else if(t.dataset.point){const c=parseCoords($('co_'+t.dataset.point).value);if(c)savePoint(t.dataset.point,c);else flash('No encontré coordenadas. En Google Maps mantén presionado el lugar y copia los dos números. Las ligas cortas no sirven.')}
  else if(t.dataset.search)searchPoint(t.dataset.search,t.dataset.q,t);
  else if(t.dataset.use)savePoint(t.dataset.use,{lat:Number(t.dataset.lat),lng:Number(t.dataset.lng)});
  else if(t.id==='recalc'){S.tried.clear();render()}
  else if(t.dataset.day){S.day=t.dataset.day;S.target=null;S.gate=null;S.jumped=null;render()}
  else if(t.dataset.route){S.route=t.dataset.route;S.target=null;ls.set('route',S.route);render()}
  else if(t.dataset.gap){S.cfg.casa=Number(t.dataset.gap);saveCfg({cfg:{casa:S.cfg.casa}});render()}
  else if(t.dataset.yes){const p=Number(t.dataset.p),r=/_R$/.test(t.dataset.yes);S.win[t.dataset.yes]={from:hhmm(p),to:hhmm(p+(r?Number(S.cfg.despues):Number(S.cfg.colchon))),ok:true};saveWin(t.dataset.yes);render()}
  else if(t.dataset.no){const p=Number(t.dataset.p);S.win[t.dataset.no]=/_R$/.test(t.dataset.no)?{from:hhmm(p),to:hhmm(Number(t.dataset.p2)),no:true}:{from:hhmm(p-S.cfg.colchon),to:hhmm(p),no:true};saveWin(t.dataset.no);render()}
  else if(t.dataset.unwin){delete S.win[t.dataset.unwin];saveWin(t.dataset.unwin);render()}
  else if(t.dataset.copy){const m=t.dataset.copy;(navigator.clipboard?navigator.clipboard.writeText(m):Promise.reject()).then(()=>{t.textContent='Copiado'}).catch(()=>flash(m))}
  else if(t.dataset.go){
    S.gate=null;
    if(stateNow().moving){const m=marks().slice(0,-1);S.logs[S.day]={marks:m,updated:Date.now()}}
    S.target=t.dataset.go;render();
  }
  else if(t.dataset.save){
    const id=t.dataset.save,f=$('f_'+id).value,to=$('t_'+id).value;
    if(!f||!to||mins(to)<mins(f)){flash('La hora “hasta” debe ser igual o posterior a “desde”.');return}
    S.win[id]={from:f,to};document.activeElement.blur();saveWin(id);render();
  }
  else if(t.dataset.cancelar){
    const j=parseJobs().find(x=>x.ev===t.dataset.cancelar);if(!j)return;
    $('dcTit').textContent='¿Cancelar la renta de '+j.name+'?';$('dcSub').textContent=j.gear+' · '+dayLabel(j.eventDate)+', '+hhmm(j.sched);
    $('dcMotivo').value='';$('dcSi').dataset.ev=j.ev;S.dcAbre=Date.now();$('dlgCancel').showModal();$('dcNo').focus();
  }
  else if(t.id==='dcNo')$('dlgCancel').close();
  else if(t.id==='dcSi'){if(Date.now()-S.dcAbre<500)return;$('dlgCancel').close();cancelarRenta(t.dataset.ev,$('dcMotivo').value)}
  else if(t.dataset.reactivar)reactivarRenta(t.dataset.reactivar);
  else if(t.id==='acaba'){t.blur();S.target=null;addMark({ts:Date.now(),type:'libre',to:'L',label:'Fin de entregas'})}
  else if(t.dataset.pausa){t.blur();togglePause()}
  else if(t.id==='sim'){S.sim=S.day;S.target=null;render()}
  else if(t.id==='undo'){S.gate=null;S.logs[S.day]={marks:marks().slice(0,-1),updated:Date.now()};S.target=null;saveLog(S.day);render()}
  else if(t.dataset.fin){
    const j=view.order.find(x=>x.id===t.dataset.fin);if(!j)return;
    const forma=t.dataset.forma,input=t.closest('.fin')?.querySelector('input');
    let list=pagos(j.ev);const extra={[j.kind==='E'?'entregado':'recogido']:Date.now(),[j.kind==='E'?'refEntrega':'refRecogida']:refMs(j)};if(S.alertPago===j.id)S.alertPago=null;
    if(forma==='efectivo'||forma==='transferencia'){
      const monto=Number((input?.value||'').replace(/[$,\s]/g,''));
      if(!(monto>0)){flash('Escribe cuánto te pagaron.');return}
      list=[...list,{ts:Date.now(),monto,forma}];
    }
    if(forma==='pendiente'||(forma!=='pagado'&&faltaCon(j,list)>0))extra.pendiente=Date.now(); /* un pago parcial deja el resto pendiente */
    input?.blur();t.blur();flash('','todo');if(S.target===j.id)S.target=null;saveCobro(j,list,extra);render();
  }
  else if(t.dataset.reopen){
    const j=view.order.find(x=>x.id===t.dataset.reopen);
    if(j){t.blur();saveCobro(j,pagos(j.ev),{[j.kind==='E'?'entregado':'recogido']:null,pendiente:null});render()}
  }
  else if(t.dataset.pick){t.blur();S.target=t.dataset.pick;render()}
  else if(t.id==='main'&&t.dataset.act==='cobrar'){const c=document.getElementById('c_'+t.dataset.to),f=c?.querySelector('.fin');(f||c)?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'})}
  else if(t.id==='main'&&t.dataset.act){
    t.disabled=true;
    const u=t.dataset.act==='camino'&&destino(t.dataset.to);
    const to=t.dataset.to,j=view.order.find(x=>x.id===to),st=stateNow();
    const common={ts:Date.now(),type:t.dataset.act,to,label:view.names[to]||to};
    if(j){common.cat=(j.kind==='E'?'Instalar ':'Recoger ')+(j.audio?'audio':'inflable');common.svc=j.svc}
    if(t.dataset.act==='camino'){
      const from=st.last?(st.last.to==='H'?'H':view.order.find(x=>x.id===st.last.to)?.place):'H';
      const l=from&&leg(from,to==='H'?'H':j?.place);if(l){common.km=l.km;common.estMin=l.min}
      S.target=to;
    }else S.target=null;
    addMark(common,true);
    if(u)window.open(mapsUrl(u),'_blank','noopener');
  }
});
document.addEventListener('change',ev=>{
  const k=ev.target.dataset?.set;if(!k)return;
  const raw=ev.target.value.trim(),v=ev.target.type==='time'?raw:Number(raw.replace(/[$\s]/g,'').replace(',','.'));
  if(raw===''||(typeof v==='number'&&(!isFinite(v)||v<0||(k==='kmL'&&v<=0)))){flash('Escribe un número válido.');return}
  flash('');S.cfg[k]=v;saveCfg({cfg:{[k]:v}});render();
});
/* Solo se manda el ajuste tocado: así nunca se borra la dirección de casa ni los demás */
function saveCfg(parte){
  chain=chain.then(()=>S.db&&S.db.doc('config/ajustes').update(parte)).catch(()=>flash('No se pudo guardar el ajuste. Intenta de nuevo.'));
}
const saveWin=id=>saveCfg({win:{[id]:S.win[id]||null}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)return;S.jumped=null;if(S.seen!==realToday()){S.seen=realToday();S.day=null;S.target=null;S.gate=null}render()});

async function startDb(){
  const db=window.claude?await window.claude.use('db'):null;
  if(!db){$('statusText').textContent='';return}
  S.db=db;
  const fail=()=>flash('No se pudo leer la base de la página. Revisa tu conexión.');
  db.doc('config/ajustes').onSnapshot(s=>{if(s.exists){const d=s.data();S.cfg={...DEF,...d.cfg};S.win=Object.fromEntries(Object.entries(d.win||{}).filter(([,w])=>w));S.homeAddr=d.homeAddr||'';S.sinTraslado=d.sinTraslado||[]}render()},fail);
  db.doc('config/mapa').onSnapshot(s=>{if(s.exists){const d=s.data();S.places=d.places||{};S.legs=d.legs||{};S.coords={...(d.coords||{})};S.fijos=d.coords||{};}S.dbLoaded=!s.metadata?.fromCache||S.dbLoaded;render()},fail);
  db.doc('config/estado').onSnapshot(s=>{S.estado=s.exists?s.data():{};ls.set('estado',S.estado);S.target=null;purge();mergeSnaps();render()},fail);
  db.collection('cobros').onSnapshot(q=>{S.snap.cobros=q.docs;S.cobrosLoaded=true;mergeSnaps();render()},fail);
    db.collection('log').onSnapshot(q=>{S.snap.log=q.docs;mergeSnaps();render()},fail);
}
function showEvents(list,when){S.events=list;S.calWhen=when;pintaEstado();render()}
/* Línea de estado del encabezado: hora del calendario, cambios por enviar o un mensaje breve */
let breve='',breveT;
function pintaEstado(){
  const e=$('fresh'),n=window.puente.pendientes(),w=S.calWhen,vieja=!w||Date.now()-w>1800000;
  const falta=n?` · ${n} cambio${n>1?'s':''} por enviar`:'';
  e.classList.toggle('viejo',!breve&&!!w&&(vieja||n>0));
  e.textContent=breve||(!w?(S.mcp?'Conectando…':'Falta configurar este teléfono'):(vieja?'Copia de '+(isoDay(new Date(w))===realToday()?'las ':dayLabel(isoDay(new Date(w)))+', ')+clock(w):'Calendario · '+clock(w))+falta);
}
function avisoBreve(t,ms){clearTimeout(breveT);breve=t;pintaEstado();if(ms)breveT=setTimeout(()=>{breve='';pintaEstado()},ms)}
setInterval(pintaEstado,60000);
const calInput=id=>{const a=new Date();a.setDate(a.getDate()-2);const b=new Date();b.setDate(b.getDate()+12);return{calendarId:id,startTime:isoDay(a)+'T00:00:00',endTime:isoDay(b)+'T00:00:00',orderBy:'startTime',pageSize:100}};
const calRes={};
const startMs=e=>new Date(e.start?.dateTime||(e.start?.date+'T00:00:00')).getTime()||0;
function takeResult(id,result){
  const p=result.payload;
  if(!p||typeof p!=='object'){flash('El calendario respondió en un formato inesperado.');return false}
  calRes[id]={list:(p.events||[]).map(e=>({id:e.id,summary:e.summary,description:e.description,location:e.location,start:e.start,end:e.end,geo:e.geo})),when:result.cache?.storedAt||Date.now()};
  if(CALS.some(c=>!calRes[c]))return true;
  const list=CALS.flatMap(c=>calRes[c].list).sort((x,y)=>startMs(x)-startMs(y));
  const when=Math.min(...CALS.map(c=>calRes[c].when));ls.set('events',{list,when});quita('cal');showEvents(list,when);return true;
}
function calError(e){
  flash(e&&e.code==='clave'?'La clave de la app no es válida. Vuelve a pegar tu enlace de instalación.':'No pude actualizar el calendario. Se muestra la última lectura.','cal');
}
async function refreshCal(btn){
  if(!S.mcp){flash('Esta vista no puede leer el calendario. Configura la app primero.');return}
  btn.disabled=true;avisoBreve('Actualizando…');let listo=false;
  try{const rs=await Promise.all(CALS.map(c=>S.mcp.callTool('Google Calendar','list_events',calInput(c),{cache:{refresh:true}})));if(rs.map((r,i)=>takeResult(CALS[i],r)).every(Boolean)){flash('');listo=true}}
  catch(e){calError(e)}
  btn.disabled=false;avisoBreve(listo?'Actualizado ✓':'',listo?4000:0);
}
async function startCal(){
  const saved=ls.get('events');if(saved)showEvents(saved.list,saved.when);
  const mcp=window.claude?await window.claude.use('mcp'):null;
  if(!mcp){pintaEstado();return}
  S.mcp=mcp;render();
  CALS.forEach(c=>mcp.watchTool('Google Calendar','list_events',calInput(c),ev=>{
    if(ev.type==='data')takeResult(c,ev.result);else calError(ev.error);
  },{refetchInterval:300000,cache:{staleTime:60000,gcTime:604800000}}));
}
S.route=ls.get('route')||'B';S.seen=realToday();S.sim=null;
$('mapaBox').addEventListener('toggle',()=>{if($('mapaBox').open)paintMapa()});
document.addEventListener('click',ev=>{
  const t=ev.target.closest('[data-tab],[data-ver]');if(!t)return;
  if(t.dataset.ver){S.day=t.dataset.ver;S.target=null;document.body.dataset.v='hoy';render()}
  else document.body.dataset.v=t.dataset.tab;
  document.querySelectorAll('[data-tab]').forEach(x=>x.setAttribute('aria-pressed',x.dataset.tab===document.body.dataset.v));
  scrollTo(0,0);
  if(document.body.dataset.v==='hoy'){S.jumped=null;render()}
});
addEventListener('falla',e=>flash(e.detail==='clave'?'La clave de la app no es válida. Vuelve a pegar tu enlace de instalación.':'Sin conexión con el servidor. Trabajas con la última copia; los cambios se envían al volver la señal.','red'));
addEventListener('sincronizado',()=>quita('red'));
addEventListener('rechazado',()=>flash('El servidor no aceptó un cambio. Avísale a Tecnología.','ojo'));
addEventListener('sinnota',e=>flash('El cambio de '+e.detail.join(', ')+' quedó en la app, pero no pude anotarlo en el calendario. Anótalo ahí a mano.','ojo'));
addEventListener('cola',pintaEstado);
$('dlgCancel').querySelector('form').addEventListener('submit',e=>e.preventDefault());
$('instalar').hidden=window.puente.configurado();
$('conectar').addEventListener('click',()=>{
  let ok=false;try{const h=new URLSearchParams(new URL($('enlace').value.trim()).hash.slice(1));ok=window.puente.configurar(h.get('u'),h.get('k'))}catch(e){}
  if(ok)location.reload();else flash('Ese enlace no está completo. Cópialo otra vez.');
});
render();startDb();startCal();

/* ---------- versión y actualizaciones ---------- */
$('version').textContent='Versión '+VERSION+' · '+VERSION_FECHA;
if(ls.get('version')&&ls.get('version')!==VERSION)avisoBreve('Versión '+VERSION+' instalada ✓',4000);
ls.set('version',VERSION);
new ResizeObserver(()=>document.body.style.setProperty('--barra',$('bar').offsetHeight+'px')).observe($('bar'));
if('serviceWorker' in navigator&&!window.puente.demo)navigator.serviceWorker.register('sw.js').then(reg=>{
  const avisa=()=>{const ocupado=stateNow().moving||document.activeElement?.tagName==='INPUT';$('nueva').hidden=ocupado||!(reg.waiting&&navigator.serviceWorker.controller)};
  const sigue=w=>w&&w.addEventListener('statechange',avisa);
  avisa();sigue(reg.installing);reg.addEventListener('updatefound',()=>sigue(reg.installing));
  let pedida=false;
  $('actualizar').addEventListener('click',()=>{pedida=true;$('actualizar').disabled=true;reg.waiting?.postMessage('actualizar')});
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(pedida)location.reload()});
  const busca=()=>{if(!document.hidden)reg.update().catch(()=>{})};
  document.addEventListener('visibilitychange',busca);setInterval(busca,1800000);
  revisaNueva=avisa;document.addEventListener('focusin',avisa);document.addEventListener('focusout',()=>setTimeout(avisa,0));
}).catch(()=>{});
