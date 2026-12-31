
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const root=$('#root'),modal=$('#modal'),photo=$('#photo');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=(x,p=2)=>x==null?'—':x===Infinity?'∞':x.toLocaleString('ru-RU',{minimumFractionDigits:p,maximumFractionDigits:p});
const sign=x=>x>0.000001?'+':'', tone=x=>x>0.000001?'up':x<-.000001?'down':'';
const pct=x=>x==null?'—':sign(x)+number(x)+'%',money=x=>sign(x)+number(x)+' $';
const colored=(x,label=pct(x))=>`<span class="${tone(x)}">${esc(label)}</span>`;
const opts=(pairs,value)=>Object.entries(pairs).map(([k,v])=>`<option value="${esc(k)}" ${k===value?'selected':''}>${esc(v)}</option>`).join('');
const options=(list,value,first)=>opts({...first?{'':first}:{},...Object.fromEntries(list.map(x=>[x,x]))},value);
const btn=(action,title,attr='',css='')=>`<button type="button" data-action="${action}" class="${css}" ${attr}>${title}</button>`;
const dayLabel=d=>esc(d.slice(8,10)+'.'+d.slice(5,7));
const fullDate=d=>dayLabel(d)+'.'+esc(d.slice(0,4));
let account='',page='overview',period='all',month=localStamp().slice(0,7),from='',to='',layout='table',asset='',by='setup',minimum=1,sort='r',busy=false,cotData={},toastTimer;
const tabs={overview:'Дашборд',trades:'Сделки',analytics:'Аналитика',accounts:'Аккаунты'};
function notify(msg){
  $('#toast').textContent=msg;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').textContent='',5100);
}
function loginScreen(error=''){
  root.innerHTML=`<section class="login panel"><div class="eyebrow">DIZZY TERMINAL &nbsp; / &nbsp; JOURNAL</div>
  <h1>Торговый журнал</h1><p>Выбирай счёт, сохраняй сделки и сравнивай результаты сетапов на разных таймфреймах.</p>
  ${btn(client?'login':'reload',client?'Войти через Google':'Повторить подключение','','primary')}
  ${btn('demo','Открыть демо')}<div id="loginError" role="alert">${esc(error)}</div></section>`;
}
function shifted(n){
  const d=new Date(month+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,7);
}
function periodRows(){
  const rows=entries(db,account),q=Math.floor((+month.slice(5)-1)/3);
  return rows.filter(t=>{
    const d=t.when.slice(0,10);
    if(period==='custom')return (!from||d>=from)&&(!to||d<=to);
    if(period==='month')return d.startsWith(month);
    if(period==='quarter')return d.slice(0,4)===month.slice(0,4)&&Math.floor((+d.slice(5,7)-1)/3)===q;
    if(period==='half')return d.slice(0,4)===month.slice(0,4)&&(+d.slice(5,7)>6)===(+month.slice(5)>6);
    if(period==='year')return d.startsWith(month.slice(0,4));
    return true;
  });
}
function render(){
  if(!db.accounts.some(a=>a.id===account))account='';
  const active=db.accounts.find(a=>a.id===account),periodTrades=periodRows();
  const rows=page==='analytics'?analyticsRows(periodTrades):periodTrades,s=stats(rows);
  const list=Object.fromEntries(db.accounts.map(a=>[a.id,a.name]));
  $('#session').innerHTML=preview?`<span class="demo">ДЕМО</span>${btn('reload','К входу')}`:`<span class="online" title="${esc(owner.email)}">В облаке</span>${btn('logout','Выйти')}`;
  root.innerHTML=`${preview?'<p class="demoNote">Демонстрационные сделки · изменения сохраняются до перезагрузки страницы</p>':''}
    <div class="bar"><nav>${Object.entries(tabs).map(([k,v])=>btn('tab',v,`data-tab="${k}"`,page===k?'chosen':'')).join('')}</nav>
    <div class="tools"><select id="account" aria-label="Аккаунт">${opts({'':'Все аккаунты',...list},account)}</select>
    ${btn(db.accounts.length?'new':'addAccount',db.accounts.length?'＋ Новая сделка':'＋ Создать аккаунт','','primary')}</div></div>
    <div class="bar title"><div><h1>${tabs[page]}</h1><small>${active?esc(active.name)+' · '+number(active.balance,0)+' $':'Счетов: '+db.accounts.length+' · одна запись на торговую идею'}</small></div>
    ${page==='accounts'?btn('addAccount','＋ Новый аккаунт'):`<div class="tools">
    ${page==='analytics'?analyticsFilters():''}
    ${period==='custom'?`<input aria-label="С" type="date" id="from" value="${from}"><input aria-label="По" id="to" type="date" value="${to}">`:period!=='all'?`<input aria-label="Опорный месяц" type="month" id="month" value="${month}">`:''}
    <select id="period" aria-label="Период">${opts({all:'Всё время',month:'Месяц',quarter:'Квартал',half:'Полугодие',year:'Год',custom:'Свой период'},period)}</select>
    ${db.accounts.length&&['overview','analytics'].includes(page)?btn('snapshot','<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/></svg> Снимок','','snap-open'):''}
    ${!preview?btn('refresh' ,'↻','title="Обновить с сервера" aria-label="Обновить"'):''}</div>`}</div>
    ${!db.accounts.length?`<section class="panel empty"><h2>Создай первый журнал</h2><p>Для каждого счёта укажи название и начальный баланс в долларах.</p>${btn('addAccount','Создать аккаунт','','primary')}</section>`:page==='accounts'?accountsView():`${kpis(s)}
    ${page==='overview'?overview(rows,s):page==='trades'?tradesView(rows):analytics(rows)}
    <p class="foot">Время по Киеву · Риск от начального баланса · Без комиссий и свопов · БУ исключены из винрейта.${account?'':' В сводке % рассчитан по среднему риску на идею, $ суммируются по счетам.'}</p>`}`;
  mountPerformance(rows);
}
function kpis(s){
  const card=(label,v,note)=>`<div><small>${label}</small><strong>${v}</strong><small>${note}</small></div>`;
  return `<section class="panel kpis">${card('Результат',colored(s.pct),money(s.usd))}
  ${card('Винрейт',s.wr==null?'—':number(s.wr,1)+'%',`${s.tp} TP · ${s.sl} SL · ${s.be} БУ`)}
  ${card('Сделки',s.n,sign(s.r)+number(s.r)+' R')}
  ${card('Средний RR',number(s.rr),`Риск ${s.n?number(s.risk)+'%':'—'}`)}
  ${card('Profit Factor',number(s.pf),`Ожидание ${number(s.ev)} R`)}
  ${card('Макс. просадка',colored(s.dd?-s.dd:0),`Серии <span class="up">${s.wins} TP</span> / <span class="down">${s.losses} SL</span>`)}</section>`;
}
function chart(rows,s){
  if(!rows.length)return '<div class="empty">За период нет сделок</div>';
  const vals=s.curve,low=Math.min(...vals),high=Math.max(...vals),span=high-low||1;
  const x=i=>15+662*i/(vals.length-1),y=v=>24+192*(high-v)/span;
  const line=vals.map((v,i)=>`${i?'L':'M'}${x(i)} ${y(v)}`).join(' ');
  const color=s.pct<0?'#ff808c':'#43dbac';
  const n=Math.min(5,rows.length);
  return `<svg class="plot" viewBox="0 0 752 263" role="img" aria-label="Накопленный результат по сделкам в процентах">
  <defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".26"/><stop offset="1" stop-color="${color}" stop-opacity=".01"/></linearGradient></defs>
  ${Array.from({length:5},(_,i)=>`<path d="M15 ${24+i*48}H677" stroke="#26313b" stroke-dasharray="3 5"/><text x="747" y="${28+i*48}" text-anchor="end">${number(high-span*i/4,1)}%</text>`).join('')}
  <path d="M15 ${y(0)}H677" stroke="#485560"/>
  <path d="${line} L677 227 L15 227 Z" fill="url(#fade)"/><path d="${line}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linejoin="round"/>
  ${vals.map((v,i)=>`<circle cx="${x(i)}" cy="${y(v)}" r="${i===vals.length-1?5:3}" fill="${color}" opacity="${i===vals.length-1?1:0}"><title>${i?fullDate(rows[i-1].when):'Старт'} · ${pct(v)}</title></circle>`).join('')}
  ${Array.from({length:n},(_,i)=>{const j=Math.round((rows.length-1)*i/Math.max(1,n-1));return `<text x="${15+662*i/Math.max(n-1,1)}" y="253" text-anchor="${i===0?'start':i===n-1?'end':'middle'}">${dayLabel(rows[j].when)}</text>`}).join('')}</svg>`;
}
function calendar(rows){
  const [yr,m]=month.split('-').map(Number),offset=(new Date(Date.UTC(yr,m-1,1)).getUTCDay()+6)%7;
  const days=new Date(Date.UTC(yr,m,0)).getUTCDate(),within=rows.filter(t=>t.when.startsWith(month));
  const today=localStamp().slice(0,10);
  return `<section class="panel calendar"><div class="panelHead"><h2>${monthNames[m-1]} ${yr}</h2>${colored(stats(within).pct)}<div class="arrows">${btn('prev','‹','aria-label="Предыдущий месяц"')}${btn('next','›','aria-label="Следующий месяц"')}</div></div>
  <div class="days">${weekdays.map(d=>`<small>${d}</small>`).join('')}${'<div></div>'.repeat(offset)}${Array.from({length:days},(_,i)=>{
    const date=month+'-'+pad(i+1),v=stats(within.filter(t=>t.when.startsWith(date)));
    return btn('day',`${i+1}<b>${v.n?pct(v.pct):''}</b>`,`data-date="${date}" ${!v.n?'disabled':''} title="${v.n} сделок"`,tone(v.pct)+(date===today?' today':''));
  }).join('')}</div></section>`;
}
function overview(rows,s){
  return `<div class="pair"><section class="panel equity"><div class="panelHead"><h2>Кривая доходности</h2><small>Накопительно · %</small></div>${chart(rows,s)}</section>${calendar(rows)}</div>
    <section class="panel"><div class="panelHead"><h2>Последние сделки</h2>${btn('all','Все сделки →')}</div>${table(rows.slice(-6))}</section>`;
}
function table(rows){
  if(!rows.length)return `<div class="empty">Нет сделок за этот период</div>`;
  return `<div class="scroll"><table><thead><tr>${['Дата · Киев','Актив','Сторона','Итог','RR','Риск','COT','Скрины','P&L',''].map(k=>`<th>${k}</th>`).join('')}</tr></thead>
  <tbody>${rows.slice().reverse().map(t=>`<tr data-action="edit" data-id="${esc(t.id)}"><td>${fullDate(t.when)} <small>${esc(t.when.slice(11))}</small></td><td><b>${esc(t.asset)}</b></td><td class="${t.side==='Long'?'up':'down'}">${t.side==='Long'?'↗':'↘'} ${esc(t.side)}</td><td><b class="badge ${tone(t.r)}">${esc(t.result)}</b></td><td>${number(t.rr)}</td><td>${number(t.risk)}%</td><td>${esc(t.cot||'—')}</td><td>${Object.keys(t.shots).length} / 7</td><td>${colored(t.pct)}</td><td>${btn('edit','›',`aria-label="Открыть сделку" data-id="${esc(t.id)}"`)}</td></tr>`).join('')}</tbody></table></div>`;
}
function tradesView(rows){
  const subset=rows.filter(t=>!asset||t.asset===asset);
  return `<section class="panel"><div class="panelHead"><nav>${btn('table','Таблица','',layout==='table'?'chosen':'')}${btn('calendar','Календарь','',layout==='calendar'?'chosen':'')}</nav><select id="asset" aria-label="Фильтр активов">${options(assets,asset,'Все активы')}</select></div>
  ${layout==='table'?table(subset):calendar(subset)}</section>`;
}
function accountsView(){
  return `<div class="accounts">${db.accounts.map(a=>{
    const s=stats(entries(db,a.id));return `<section class="panel"><div class="panelHead"><h2>${esc(a.name)}</h2>${btn('editAccount','Изменить',`data-id="${esc(a.id)}"`)}</div><article><strong>${number(a.balance+s.usd)} $</strong><p>Старт ${number(a.balance)} $ · ${colored(s.pct)} · Сделок ${s.n}</p>${btn('selectAccount','Перейти к счёту →',`data-id="${esc(a.id)}"`)}</article></section>`;
  }).join('')}</div>`;
}
function analytics(rows){
  const sets=groupRows(rows,by).filter(a=>a.n>=minimum).sort((a,b)=>sort==='low'?a.r-b.r:(b[sort]??-Infinity)-(a[sort]??-Infinity));
  const labels={setup:'Комбинации факторов',factor:'Фактор и таймфрейм',count:'Число таймфреймов',asset:'Актив',side:'Направление',cot:'COT Narrative',month:'Месяц',weekday:'День недели',hour:'Час входа',session:'Сессия'};
  return `${performancePanel(rows)}${extraInsights(rows)}<section class="panel"><div class="panelHead wrap"><select id="by" aria-label="Группировка">${opts(labels,by)}</select>
  <label>Мин. сделок <input type="number" min="1" max="9999" id="minimum" value="${minimum}"></label>
  <select id="sort" aria-label="Сортировка">${opts({r:'Лучшие по R',low:'Худшие по R',wr:'По винрейту',n:'По количеству',ev:'По ожиданию'},sort)}</select></div>
  <div class="scroll"><table><thead><tr><th>${labels[by]}</th><th>Сделок</th><th>TP / SL / BE</th><th>WR</th><th>Ср. RR</th><th>Ожидание</th><th>Итог R</th><th>P&L</th></tr></thead><tbody>${sets.map(s=>`<tr><td class="setup">${esc(s.name)}</td><td>${s.n}</td><td>${s.tp} / ${s.sl} / ${s.be}</td><td>${s.wr==null?'—':number(s.wr,1)+'%'}</td><td>${number(s.rr)}</td><td>${number(s.ev)} R</td><td>${colored(s.r,sign(s.r)+number(s.r))}</td><td>${colored(s.pct)}</td></tr>`).join('')}</tbody></table></div>
  ${sets.length?'':'<div class="empty">Нет групп с таким количеством сделок</div>'}</section><p class="foot">Минимум сделок и сортировка применяются только к таблице. ${by==='session'?'По Киеву, начало сессий условное. Азия 00:00, Европа 08:00, США 15:00, поздняя 22:00.':by==='factor'?'Одна сделка может попадать в несколько строк. Both считается отдельным вариантом.':'Средний RR учитывает план всех сделок. Ожидание — средний фактический результат в R.'}</p>`;
}


let activeShot,editTrade,pending={},urls=[],autoCot,removed=new Set();
const closeBtn=()=>btn('close','×','aria-label="Закрыть"','close');
function dialog(title,body,submit){
  if(modal.open)modal.close();
  modal.innerHTML=`<form><div class="panelHead"><h2>${title}</h2>${closeBtn()}</div><section class="content">${body}</section>
    ${submit?`<footer><span id="error" role="alert"></span>${btn('close','Отмена')}<button class="primary" id="save">Сохранить</button></footer>`:''}</form>`;
  modal.querySelector('form').onsubmit=async e=>{
    e.preventDefault();if(!submit||busy)return;
    busy=true;$('#save').disabled=true;$('#error').textContent='Сохранение…';
    try{await submit();modal.close();render();notify(preview?'Сохранено в демо':'Сохранено в облаке')}
    catch(err){$('#error').textContent=err.message||'Не удалось сохранить'}
    finally{busy=false;$('#save').disabled=false}
  };
  modal.showModal();
}
function editAccount(id){
  const a=db.accounts.find(x=>x.id===id);
  dialog(a?'Изменить аккаунт':'Новый аккаунт',`<div class="fields"><label>Название<input id="name" required maxlength="40" placeholder="Например, FTMO" value="${esc(a?.name)}"></label><label>Начальный баланс, $<input type="number" id="balance" min="0.01" max="1000000000" step="0.01" required value="${a?.balance||''}" placeholder="10 000"></label></div>
  ${a?'<p>Если изменить начальный баланс, суммы в долларах пересчитаются для всех сделок счёта.</p>':''}`,async()=>{
    const name=$('#name').value.trim(),balance=+$('#balance').value;
    if(!name||db.accounts.some(x=>x.id!==id&&x.name.toLowerCase()===name.toLowerCase()))throw Error('Укажи уникальное название');
    const item={id:id||crypto.randomUUID(),name,balance};
    const accounts=a?db.accounts.map(x=>x.id===id?item:x):[...db.accounts,item];
    await commitData({...db,accounts});account=item.id;
  });
}
function updateCot(){
  autoCot=narrative(cotData,$('#symbol').value,$('#when').value);
  $('#narrative').value=autoCot?.value||'';
  $('#source').textContent=autoCot?`Отчёт ${fullDate(autoCot.date)}${autoCot.estimated?' · по графику публикаций':''}`:'Нет данных к моменту входа';
}
function selectShot(tf){
  activeShot=tf;
  $$('.shot').forEach(n=>n.classList.toggle('picked',n.dataset.tf===tf));
}
function showShot(tf,url){
  const target=$('#shot'+tf);
  if(!target)return;
  target.innerHTML=`<img alt="Скриншот ${tf}">${btn('zoom','Открыть',`data-tf="${tf}"`)}${btn('clearShot','×',`data-tf="${tf}" aria-label="Убрать ${tf}"`)}`;
  target.querySelector('img').src=url;
}
function acceptShot(file,tf){
  if(!file||!tf||busy)return;
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10485760){
    $('#error').textContent='Нужен PNG, JPEG или WebP до 10 МБ';return;
  }
  $('#error').textContent='';selectShot(tf);pending[tf]=file;removed.delete(tf);
  const url=URL.createObjectURL(file);urls.push(url);showShot(tf,url);
}
function previewPL(){
  const r=$('#outcome').value==='SL'?-1:$('#outcome').value==='TP'?+$('#rr').value:0;
  $$('.risk').forEach(row=>{
    const on=row.querySelector('input').checked,el=row.querySelector('[type=number]');
    el.disabled=!on;
    row.querySelector('output').innerHTML=on?colored(+el.value*r):'—';
  });
}
function tradeForm(id){
  editTrade=db.trades.find(t=>t.id===id);
  const t=editTrade||{asset:asset||assets[0],when:localStamp(),side:'Long',result:'TP',rr:2,risks:{[account||db.accounts[0].id]:1},tags:{},shots:{}};
  const current=t.id;
  pending={};removed=new Set();autoCot=null;
  dialog(current?'Сделка · '+esc(t.asset):'Новая сделка',`
  <div class="fields trade">
  <label>Актив<select id="symbol">${options(assets,t.asset)}</select></label>
  <label>Вход · Киев<input type="datetime-local" required id="when" value="${esc(t.when)}"></label>
  <label>Направление<select id="side">${options(['Long','Short'],t.side)}</select></label>
  <label>Итог<select id="outcome">${opts({TP:'TP · Тейк',SL:'SL · Стоп',BE:'BE · БУ'},t.result)}</select></label>
  <label>Плановый RR<input type="number" min="0.01" max="1000" step="0.01" required id="rr" value="${t.rr}"></label>
  <label>COT Narrative<select id="narrative">${options(moods,t.cot,'Без метки')}</select></label></div>
  <div class="caption"><small id="source"></small>${btn('auto','По данным COT')}</div>
  <h3>Счета и риск</h3>
  <div class="risks">${db.accounts.map(a=>`<div class="risk"><label><input type="checkbox" value="${esc(a.id)}" ${t.risks[a.id]?'checked':''}>${esc(a.name)}</label>
  <input type="number" min="0.01" max="100" required step="0.01" value="${t.risks[a.id]||1}" aria-label="Риск ${esc(a.name)}">% <output></output></div>`).join('')}</div>
  ${Object.keys(t.risks).length>1?'<p>Условия сделки общие для отмеченных счетов. Сними галочку, чтобы убрать сделку с конкретного счёта.</p>':''}
  <h3>Скриншоты и факторы</h3><p>Выбери таймфрейм и нажми Ctrl + V, перетащи картинку или загрузи файл. Все поля ниже необязательны.</p>
  <div class="shots">${timeframes.map(tf=>`<div class="shot" data-tf="${tf}"><b>${tf}</b><div class="image" id="shot${tf}">${btn('upload','＋ Скриншот',`data-tf="${tf}"`)}</div>
    <select aria-label="Фактор ${tf}" id="tag${tf}">${options(factors,t.tags[tf],'Без фактора')}</select></div>`).join('')}</div>
  <input type="file" id="picker" hidden accept="image/jpeg,image/png,image/webp">
  <label>Комментарий<textarea rows="2" id="note" maxlength="4000">${esc(t.note)}</textarea></label>`,saveTrade);
  previewPL();selectShot('1M');
  if(!current)updateCot();
  else $('#source').textContent=t.cotDate?'Сохранено по отчёту '+fullDate(t.cotDate):'Сохранённая метка';
  $('#symbol').onchange=$('#when').onchange=updateCot;
  $('#narrative').onchange=()=>{autoCot=null;$('#source').textContent='Выбрано вручную'};
  modal.querySelector('form').oninput=previewPL;
  $('#picker').onchange=e=>{acceptShot(e.target.files[0],activeShot);e.target.value=''};
  $$('.shot').forEach(n=>{
    const tf=n.dataset.tf;
    n.onpointerdown=()=>selectShot(tf);n.addEventListener('focusin',()=>selectShot(tf));
    n.ondragover=e=>{e.preventDefault();selectShot(tf)};
    n.ondrop=e=>{e.preventDefault();acceptShot(e.dataTransfer.files[0],tf)};
    if(!t.shots[tf])return;
    if(preview)return showShot(tf,t.shots[tf]);
    $('#shot'+tf).textContent='Загрузка…';
    storage.download(t.shots[tf]).then(({data,error})=>{
      if(!n.isConnected||pending[tf]||removed.has(tf))return;
      if(error){$('#shot'+tf).textContent='Ошибка загрузки';return}
      const url=URL.createObjectURL(data);urls.push(url);showShot(tf,url);
    });
  });
}
async function saveTrade(){
  const risks={},tags={},shots={...editTrade?.shots},old=[],uploaded=[];
  for(const row of $$('.risk')){
    const box=row.querySelector('input');
    if(box.checked)risks[box.value]=+row.querySelector('[type=number]').value;
  }
  if(!Object.keys(risks).length)throw Error('Выбери хотя бы один счёт');
  const t={id:editTrade?.id||crypto.randomUUID(),when:$('#when').value,asset:$('#symbol').value,side:$('#side').value,result:$('#outcome').value,rr:+$('#rr').value,cot:$('#narrative').value,note:$('#note').value.trim(),risks,tags,shots};
  t.cotDate=autoCot?.date||(editTrade&&t.cot===editTrade.cot&&t.asset===editTrade.asset&&t.when===editTrade.when?editTrade.cotDate:null);
  try{
    for(const tf of timeframes){
      const tag=$('#tag'+tf).value;
      if(tag)tags[tf]=tag;
      if(!removed.has(tf)&&!pending[tf])continue;
      if(shots[tf])old.push(shots[tf]);
      delete shots[tf];
      if(pending[tf]){shots[tf]=await uploadShot(pending[tf]);uploaded.push(shots[tf])}
    }
  }catch(e){await removeShots(uploaded).catch(()=>{});throw e}
  const trades=editTrade?db.trades.map(x=>x.id===t.id?t:x):[...db.trades,t];
  try{await commitData({...db,trades})}
  catch(err){if(err.code==='23505'||err.message.startsWith('Данные изменились'))await removeShots(uploaded).catch(()=>{});throw err}
  if(account&&!risks[account])account=Object.keys(risks)[0];
  if(asset&&asset!==t.asset)asset='';
  if(selectedSetup&&selectedSetup!==setupName(t))selectedSetup='';
  if(!periodRows().some(row=>row.id===t.id))period='all';
  month=t.when.slice(0,7);
  if(page==='accounts')page='trades';
  await removeShots(old).catch(()=>setTimeout(()=>notify('Сделка записана. Старый снимок остался в закрытом хранилище.'),300));
}
modal.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
modal.onclose=()=>{
  if(modal.open)return;
  urls.forEach(u=>URL.revokeObjectURL(u));urls=[];activeShot=null;modal.innerHTML='';
};
photo.onclick=()=>photo.close();
document.addEventListener('paste',e=>{
  const file=e.clipboardData?.files[0];
  if(modal.open&&activeShot&&file){e.preventDefault();acceptShot(file,activeShot)}
});
root.onchange=e=>{
  const v=e.target.value;
  switch(e.target.id){
    case 'account': account=v;break;
    case 'month': if(v)month=v;break;
    case 'period': period=v;break;
    case 'from':from=v;if(to&&from>to)to=v;break;
    case 'to':to=v;if(to&&from>to)from=v;break;
    case 'by':by=v;break;
    case 'asset':asset=v;selectedSetup='';break;
    case 'curveSetup':selectedSetup=v;break;
    case 'minimum':minimum=Math.max(1,Math.floor(+v));break;
    case 'sort':sort=v;break;
    default:return;
  }
  render();
};
document.addEventListener('click',async e=>{
  const target=e.target.closest('[data-action]');if(!target||busy)return;
  const {action,id,tf,date,tab}=target.dataset;
  try{
    switch(action){
      case 'login':return await login();
      case 'reload':history.replaceState(null,'',location.pathname);return location.reload();
      case 'logout':unwrap(await client.auth.signOut({scope:'local'}));return location.replace(location.pathname);
      case 'demo':preview=true;db=demoData();history.replaceState(null,'',location.pathname+'#demo');break;
      case 'refresh':await refreshJournal();return notify('Данные обновлены');
      case 'tab':
        page=tab;
        if(!preview && (page==='analytics'||location.hash==='#analytics')){
          history.replaceState(null,'',location.pathname+(page==='analytics'?'#analytics':''));
        }
        break;
      case 'snapshot':return showSnapshots();
      case 'rolling':rollingSize=Number(target.dataset.key);break;
      case 'simLength':simulationLength=Number(target.dataset.key);break;
      case 'resample':simulationSeed=(simulationSeed+1009)>>>0;break;
      case 'chartUnit':chartUnit=target.dataset.key;break;
      case 'chartMode':chartMode=target.dataset.key;break;
      case 'prev':case 'next':month=shifted(action==='prev'?-1:1);break;
      case 'day':return dialog(fullDate(date),table(periodRows().filter(t=>t.when.startsWith(date)&&(page==='overview'||!asset||t.asset===asset))));
      case 'all':page='trades';asset='';layout='table';break;
      case 'table':case 'calendar':layout=action;break;
      case 'addAccount':case 'editAccount':return editAccount(id);
      case 'selectAccount':account=id;page='overview';break;
      case 'edit':case 'new':return tradeForm(id);
      case 'close':return modal.close();
      case 'auto':return updateCot();
      case 'upload':selectShot(tf);return $('#picker').click();
      case 'clearShot':
        removed.add(tf);delete pending[tf];
        $('#shot'+tf).innerHTML=btn('upload','＋ Скриншот',`data-tf="${tf}"`);return;
      case 'zoom':$('#photo img').src=$('#shot'+tf+' img').src;return photo.showModal();
    }
    render();
  }catch(err){if($('#loginError'))$('#loginError').textContent=err.message;else notify(err.message)}
});
async function start(){
  if(location.hash==='#analytics')page='analytics';
  if(location.hash==='#demo'||location.protocol==='file:'){
    preview=true;db=demoData();render();
  }else{
    const sdk=document.createElement('script');
    sdk.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
    sdk.onload=()=>connect().catch(err=>loginScreen(err.message));
    sdk.onerror=()=>loginScreen('Не удалось загрузить модуль входа. Проверь соединение.');
    document.head.append(sdk);
  }
  if(location.protocol!=='file:'){
    try{
      const response=await fetch('./data/cot_data.json',{cache:'no-cache'});
      cotData=(await response.json()).data;
      if(modal.open&&$('#symbol')&&!editTrade&&!$('#narrative').value)updateCot();
    }catch{cotData={}}
  }
}
start();

