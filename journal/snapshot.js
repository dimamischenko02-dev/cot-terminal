
const snapshotPeriods={month:'Месяц',quarter:'Квартал',half:'Полугодие',year:'Год'};
const periodSize={month:1,quarter:3,half:6,year:12};
function periodMonths(anchor,kind){
  const size=periodSize[kind],first=Math.floor((Number(anchor.slice(5,7))-1)/size)*size+1;
  return Array.from({length:size},(_,i)=>anchor.slice(0,4)+'-'+pad(first+i));
}
function snapshotTitle(keys){
  const year=keys[0].slice(0,4),m=Number(keys[0].slice(5,7))-1;
  if(keys.length===1)return monthNames[m]+' '+year;
  if(keys.length===12)return year+' год';
  return (keys.length===3?['I','II','III','IV'][m/3]+' квартал':(m?'II':'I')+' полугодие')+' '+year;
}
function snapshotData(opts){
  const keys=periodMonths(opts.anchor,opts.kind);
  const list=entries(db,opts.account).filter(t=>keys.includes(t.when.slice(0,7)));
  const days=new Map();
  for(const t of list){
    const key=t.when.slice(0,10);
    if(!days.has(key))days.set(key,{key,n:0,pnl:0});
    const item=days.get(key);item.n++;item.pnl+=t[opts.unit];
  }
  const daily=[...days.values()];
  return {keys,list,days,daily,total:stats(list)[opts.unit],positive:daily.filter(d=>d.pnl>1e-8).length,
    negative:daily.filter(d=>d.pnl< -1e-8).length,title:snapshotTitle(keys)};
}
function monthLayout(key){
  const [year,m]=key.split('-').map(Number);
  const offset=(new Date(Date.UTC(year,m-1,1)).getUTCDay()+6)%7;
  const length=new Date(Date.UTC(year,m,0)).getUTCDate();
  return {length,offset,weeks:Math.ceil((offset+length)/7)};
}
function drawSnapshot(canvas,options){
  const {keys,list,days,daily,total,positive,negative,title}=snapshotData(options);
  const {unit,account:id,hide}=options;
  const a=db.accounts.find(item=>item.id===id);
  const count=daily.length,neutral=count-positive-negative;
  const W=1440,H=keys.length===12?1370:keys.length===6?1150:keys.length===3?928:1220;
  canvas.width=W*2;canvas.height=H*2;
  const c=canvas.getContext('2d');c.scale(2,2);
  const fg='#f2f5fa',muted='#9caebf',line='#26333f',green='#46deaf',red='#ff7188';
  const toneOf=v=>v>1e-8?green:v< -1e-8?red:'#c3ccd7';
  const fmt=v=>unitLabel(Math.abs(v)<1e-8?0:v,unit);
  const plural=(n,one,few,many)=>n%100>=11&&n%100<=14?many:n%10===1?one:n%10>=2&&n%10<=4?few:many;
  function textAt(value,x,y,size,color=fg,weight=500,max=1320,align='left'){
    c.fillStyle=color;c.textAlign=align;c.textBaseline='middle';
    let fontSize=size;
    const font=()=>{c.font=`${weight} ${fontSize}px "Segoe UI",Arial,sans-serif`};
    font();
    let label=String(value);
    while(fontSize>13&&c.measureText(label).width>max){fontSize--;font()}
    if(c.measureText(label).width>max){
      while(label.length&&c.measureText(label+'…').width>max)label=label.slice(0,-1);
      label+='…';
    }
    c.fillText(label,x,y);
  }
  function box(x,y,w,h,r,fill,stroke){
    c.beginPath();c.roundRect(x,y,w,h,r);
    if(fill){c.fillStyle=fill;c.fill()}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=1.4;c.stroke()}
  }
  function rule(x,y,x1,y1){
    c.strokeStyle=line;c.lineWidth=1.4;c.beginPath();c.moveTo(x,y);c.lineTo(x1,y1);c.stroke();
  }
  const scale=daily.reduce((m,d)=>Math.max(m,Math.abs(d.pnl)),0)||1;
  function dayColor(day){
    if(!day)return '#0e141a';
    const alpha=.12+.29*Math.sqrt(Math.abs(day.pnl)/scale);
    return day.pnl>1e-8?`rgba(31,186,142,${alpha})`:day.pnl< -1e-8?`rgba(224,60,95,${alpha})`:'#232d38';
  }
  const background=c.createLinearGradient(0,0,0,H);
  background.addColorStop(0,'#111b21');background.addColorStop(.27,'#0a1016');background.addColorStop(1,'#080c11');
  c.fillStyle=background;c.fillRect(0,0,W,H);
  const accent=c.createLinearGradient(0,0,W,0);
  accent.addColorStop(0,'#163b34');accent.addColorStop(.35,green);accent.addColorStop(1,'#0a171b');
  c.fillStyle=accent;c.fillRect(0,0,W,4);
  for(const [x,y,h,b] of [[61,58,29,11],[72,48,30,5],[83,52,30,10]]){
    box(x,y,2,h,1,green);box(x-2.5,y+b,7,14,1,green);
  }
  textAt('DIZZY TERMINAL',102,68,19,fg,700);
  textAt(' /  Журнал трейдера'+(preview?'   ·   ДЕМО':''),279,68,18,muted);
  textAt(title,58,132,50,fg,700,660);
  const who=a?(hide?'Один счёт':a.name):`Все счета · ${db.accounts.length}`;
  const range=keys.length>1?monthNames[Number(keys[0].slice(5))-1]+' — '+monthNames[Number(keys.at(-1).slice(5))-1]+'  ·  ':'';
  textAt(range+who,60,187,20,muted,500,670);
  textAt('Результат за '+({month:'месяц',quarter:'квартал',half:'полугодие',year:'год'})[options.kind],W-60,68,19,muted,500,570,'right');
  textAt(fmt(total),W-56,143,73,toneOf(total),700,620,'right');
  box(60,234,1320,140,18,'#111920',line);
  rule(490,234,490,374);rule(930,234,930,374);
  textAt('Средний день',88,266,18,muted);
  textAt(count?fmt(total/count):'—',88,306,34,toneOf(total),650,370);
  textAt(`${count} ${plural(count,'торговый день','торговых дня','торговых дней')}`,88,346,17,muted);
  let angle=-Math.PI/2;
  for(const [n,color] of [[positive,green],[negative,red],[neutral,'#647384'],[count?0:1,'#283542']]){
    if(!n)continue;
    const arc=Math.PI*2*n/(count||1),gap=n===count||!count?0:Math.min(.05,arc*.16);
    c.beginPath();c.lineWidth=9;c.strokeStyle=color;c.arc(564,304,37,angle+gap/2,angle+arc-gap/2);c.stroke();angle+=arc;
  }
  textAt('Дней в плюсе',634,266,18,muted);
  textAt(count?number(100*positive/count,0)+'%':'—',634,306,34,fg,650);
  textAt(`${positive} из ${count} · в минусе ${negative}`,634,346,17,muted,500,265);
  textAt('Сделки',961,266,18,muted);
  textAt(list.length,961,306,34,fg,650,90);
  const tail=daily.slice(-15);
  tail.forEach((d,i)=>box(1056+i*19,299,14,14,4,toneOf(d.pnl)));
  textAt(count>15?'Последние 15 активных дней':'Активные дни по порядку',961,346,17,muted);
  if(keys.length===1){
    const key=keys[0],{length,offset,weeks}=monthLayout(key);
    const weekend=daily.some(d=>[0,6].includes(new Date(d.key+'T12:00Z').getUTCDay()));
    const columns=weekend?7:5,dx=1130/columns,dy=674/weeks;
    weekdays.slice(0,columns).forEach((v,j)=>textAt(v,60+(j+.5)*dx,423,18,muted,600,120,'center'));
    textAt('Неделя',1292,423,18,muted,600,142,'center');
    const weekly=[];
    for(let i=0;i<weeks;i++){
      const y=451+i*dy;
      const week={pnl:0,n:0};
      for(let j=0;j<columns;j++){
        const date=1+i*7+j-offset;
        const x=60+j*dx,w=dx-10,h=dy-10;
        if(date<1||date>length){box(x,y,w,h,11,'#0b1015');continue}
        const d=days.get(key+'-'+pad(date));
        box(x,y,w,h,11,dayColor(d),d?'#32404b':'#19232d');
        textAt(date,x+14,y+21,17,d?fg:muted);
        if(d){
          week.pnl+=d.pnl;week.n+=d.n;
          textAt(fmt(d.pnl),x+14,y+h*.51,weekend?20:23,toneOf(d.pnl),650,w-26);
          textAt(`${d.n} ${tradeWord(d.n)}`,x+14,y+h-19,16,muted,500,w-26);
        }
      }
      weekly.push(week);
    }
    const peak=weekly.reduce((m,w)=>Math.max(m,Math.abs(w.pnl)),0)||1;
    weekly.forEach((w,i)=>{
      const y=451+i*dy,h=dy-10;
      box(1200,y,180,h,11,'#10171e');
      textAt(w.n?fmt(w.pnl):'Нет сделок',1290,y+h*.31,19,w.n?toneOf(w.pnl):muted,600,155,'center');
      const bar=66*w.pnl/peak;
      rule(1223,y+h*.53,1357,y+h*.53);
      if(Math.abs(bar)>.01)box(1290+Math.min(0,bar),y+h*.53-3,Math.abs(bar),6,2,toneOf(w.pnl));
      textAt(`${w.n} ${tradeWord(w.n)}`,1290,y+h*.76,15,muted,500,160,'center');
    });
  }else{
    const cols=keys.length===12?4:3,lines=keys.length/cols;
    const dx=1334/cols,dy=(H-490)/lines;
    keys.forEach((key,i)=>{
      const x=60+i%cols*dx,y=405+Math.floor(i/cols)*dy,w=dx-14,h=dy-14;
      const {length,offset}=monthLayout(key);
      const monthly=daily.filter(d=>d.key.startsWith(key));
      const pnl=monthly.reduce((s,d)=>s+d.pnl,0),n=monthly.reduce((s,d)=>s+d.n,0);
      box(x,y,w,h,14,'#10171e',line);
      textAt(monthNames[+key.slice(5)-1],x+18,y+28,22,fg,650,w*.41);
      textAt(n?fmt(pnl):'—',x+w-18,y+28,21,toneOf(pnl),650,w*.50,'right');
      textAt(`${n} ${tradeWord(n)} · ${monthly.filter(d=>d.pnl>1e-8).length} дн. в плюсе`,x+18,y+58,15,muted);
      const cellW=(w-32)/7,cellH=(h-117)/6;
      weekdays.forEach((v,j)=>textAt(v,x+16+(j+.5)*cellW,y+86,14,muted,500,cellW,'center'));
      for(let day=1;day<=length;day++){
        const pos=offset+day-1,xx=x+16+pos%7*cellW,yy=y+101+Math.floor(pos/7)*cellH;
        const d=days.get(key+'-'+pad(day));
        box(xx+2,yy+2,cellW-4,cellH-4,5,dayColor(d));
        textAt(day,xx+cellW/2,yy+cellH/2,Math.min(17,cellH*.56),d?toneOf(d.pnl):'#8393a3',d?650:500,cellW-6,'center');
      }
    });
  }
  rule(60,H-74,W-60,H-74);
  const meta=unit==='usd'?'Сумма по счетам':unit==='r'?'Одна идея = одна сделка':'Средний риск на идею';
  textAt(`${a?'По сделкам счёта':meta}  ·  Без комиссий и свопов`,60,H-37,16,muted,500,800);
  const stamp=localStamp();
  textAt(`${fullDate(stamp)} · ${stamp.slice(11)} Киев`,W-60,H-37,16,muted,500,426,'right');
  canvas.setAttribute('aria-label',`${title}. ${who}. Результат ${fmt(total)}. Сделок ${list.length}.`);
}


// ZIP store format: the PNG files are already compressed. No remote export service.
function snapshotZip(files){
  const encoder=new TextEncoder();
  const table=Uint32Array.from({length:256},(_,n)=>{
    for(let k=0;k<8;k++)n=(n>>>1)^((n&1)?0xedb88320:0);
    return n;
  });
  const data=[],directory=[];
  let offset=0,dirSize=0;
  const now=new Date();
  for(const [file,bytes] of files){
    const name=encoder.encode(file);
    let crc=0xffffffff;
    for(const byte of bytes)crc=(crc>>>8)^table[(crc^byte)&255];
    const header=new DataView(new ArrayBuffer(30));
    header.setUint32(0,0x04034b50,true);header.setUint16(4,20,true);
    header.setUint16(6,0x0800,true);
    header.setUint16(10,now.getHours()*2048+now.getMinutes()*32+(now.getSeconds()>>1),true);
    header.setUint16(12,(now.getFullYear()-1980)*512+(now.getMonth()+1)*32+now.getDate(),true);
    header.setUint32(14,~crc,true);
    header.setUint32(18,bytes.length,true);header.setUint32(22,bytes.length,true);
    header.setUint16(26,name.length,true);
    const entry=new DataView(new ArrayBuffer(46));
    entry.setUint32(0,0x02014b50,true);entry.setUint16(4,20,true);
    new Uint8Array(entry.buffer,6,26).set(new Uint8Array(header.buffer,4));
    entry.setUint32(42,offset,true);
    data.push(header.buffer,name,bytes);directory.push(entry.buffer,name);
    offset+=30+name.length+bytes.length;dirSize+=46+name.length;
  }
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);
  end.setUint32(12,dirSize,true);end.setUint32(16,offset,true);
  return new Blob([...data,...directory,end.buffer],{type:'application/zip'});
}
function saveSnapshotFile(blob,name){
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=name;document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function pngOf(canvas){
  return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Не удалось создать PNG')),'image/png'));
}
function showSnapshots(){
  const kind=periodSize[period]?period:'month';
  const choices=Object.fromEntries(db.accounts.map(a=>[a.id,a.name]));
  const anchor=period==='custom'&&to?to.slice(0,7):month;
  dialog('Снимок результатов',`<div class="shot-options">
    <label>Аккаунт<select id="snapAccount">${opts({'':'Все аккаунты',...choices},account)}</select></label>
    <label>Период<select id="snapPeriod">${opts(snapshotPeriods,kind)}</select></label>
    <label>Месяц внутри периода<input id="snapDate" type="month" value="${esc(anchor)}" min="1900-01" max="9999-12" required></label>
    <label>Единицы<select id="snapUnit">${opts({usd:'Доллары · $',pct:'Проценты · %',r:'Результат · R'},'usd')}</select></label>
    </div>
    <div class="shot-actions"><label><input type="checkbox" id="snapHide">Скрыть название счёта</label>
    <button type="button" id="snapBatch">Все счета + сводка · ZIP</button>
    <button type="button" class="primary" id="snapSave">Скачать PNG</button></div>
    <p id="snapNote" role="status"></p>
    <canvas id="snapCanvas" role="img"></canvas>
    <p>В снимок входят все сделки счёта за календарный период по Киеву. Фильтры актива и сетапа не применяются. Зелёный день — прибыль, красный — убыток, серый — нулевой итог.</p>`);
  const canvas=$('#snapCanvas'),date=$('#snapDate'),note=$('#snapNote');
  const options=()=>({account:$('#snapAccount').value,anchor:date.value,kind:$('#snapPeriod').value,unit:$('#snapUnit').value,hide:$('#snapHide').checked});
  function paint(){
    const valid=date.validity.valid&&/^\d{4}-(0[1-9]|1[0-2])$/.test(date.value);
    canvas.hidden=!valid;
    $('#snapSave').disabled=$('#snapBatch').disabled=!valid;
    if(!valid){note.textContent='Укажи месяц и год.';return}
    const o=options();
    drawSnapshot(canvas,o);
    note.textContent=canvas.getAttribute('aria-label')+(preview?' Демо-данные.':'');
  }
  modal.querySelectorAll('input,select').forEach(el=>el.addEventListener('change',paint));
  async function download(batch){
    if(busy)return;
    paint();if(canvas.hidden)return;
    const o=options(),keys=periodMonths(o.anchor,o.kind);
    const prefix='Dizzy-'+keys[0]+(keys.length>1?'_'+keys.at(-1):'')+'-'+o.unit;
    const fileName=id=>{
      const idx=db.accounts.findIndex(a=>a.id===id);
      const label=idx<0?'all':String(idx+1).padStart(2,'0')+(o.hide?'':'-'+db.accounts[idx].name.replace(/[^\p{L}\p{N}_-]+/gu,'_'));
      return `${prefix}-${label}.png`;
    };
    const controls=Array.from(modal.querySelectorAll('input,select,button'));
    busy=true;controls.forEach(el=>el.disabled=true);
    try{
      if(batch){
        const files=[],temp=document.createElement('canvas');
        for(const id of ['',...db.accounts.map(a=>a.id)]){
          note.textContent=`Подготовка снимков · ${files.length+1} из ${db.accounts.length+1}`;
          drawSnapshot(temp,{...o,account:id});
          files.push([fileName(id),new Uint8Array(await (await pngOf(temp)).arrayBuffer())]);
        }
        temp.width=temp.height=1;
        saveSnapshotFile(snapshotZip(files),prefix+'.zip');
      }else saveSnapshotFile(await pngOf(canvas),fileName(o.account));
      note.textContent=batch?'ZIP подготовлен. Внутри сводка и отдельный PNG каждого счёта.':'PNG подготовлен для скачивания.';
    }catch(err){note.textContent='Не удалось подготовить файл. Попробуй скачать один снимок.'}
    finally{busy=false;controls.forEach(el=>el.disabled=false)}
  }
  $('#snapSave').onclick=()=>download(false);
  $('#snapBatch').onclick=()=>download(true);
  paint();
}

