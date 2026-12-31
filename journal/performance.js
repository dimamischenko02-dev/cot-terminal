
let chartUnit='pct', chartMode='profit', selectedSetup='';
const units={pct:'%',r:'R',usd:'$'};
const modes={profit:'Доходность',drawdown:'Просадка'};

function analyticsRows(rows){
  return rows.filter(t=>(!asset||t.asset===asset)&&(!selectedSetup||setupName(t)===selectedSetup));
}

function analyticsFilters(){
  const setups=[...new Set(entries(db,account).filter(t=>!asset||t.asset===asset).map(setupName))].sort();
  if(selectedSetup&&!setups.includes(selectedSetup))setups.unshift(selectedSetup);
  return `<select id="asset" aria-label="Фильтр активов">${options(assets,asset,'Все активы')}</select>
    <select id="curveSetup" aria-label="Фильтр сетапов" title="${esc(selectedSetup||'Все сетапы')}">${options(setups,selectedSetup,'Все сетапы')}</select>`;
}

// Net P&L uses the same chronological trade list and risk basis as the dashboard.
function performanceSeries(rows,unit){
  const points=[{profit:0,drawdown:0}];
  let profit=0,peak=0,worst=0,trough=0,recovered=null;
  const round=v=>Math.round(v*1e8)/1e8;
  for(const trade of rows){
    profit=round(profit+trade[unit]);
    peak=Math.max(peak,profit);
    const drawdown=round(profit-peak);
    // If two separate declines tie, report recovery from the latest one.
    // Break-even trades at the trough still count toward time to recovery.
    if(drawdown<worst || (drawdown===worst && worst<0 && recovered!==null)){
      worst=drawdown;
      trough=points.length;
      recovered=null;
    }else if(worst<0&&drawdown===0&&recovered===null){
      recovered=points.length-trough;
    }
    points.push({profit,drawdown,trade});
  }
  return {points,profit,peak,worst,recovered};
}
function unitLabel(v,unit){
  return sign(v)+number(v,Math.abs(v)>0&&Math.abs(v)<.01?4:2)+(unit==='pct'?'':' ')+units[unit];
}
function switches(values,current,action,label){
  return `<nav class="curve-switch" aria-label="${label}">${Object.entries(values).map(([key,title])=>
    btn(action,title,`data-key="${key}" aria-pressed="${key===current}"`,key===current?'chosen':'')).join('')}</nav>`;
}
function performancePanel(rows){
  const isDD=chartMode==='drawdown';
  const {profit,peak,worst,recovered,points}=performanceSeries(rows,chartUnit);
  const metric=(name,value)=>`<div><small>${name}</small><b>${value}</b></div>`;
  const fmt=v=>colored(v,unitLabel(v,chartUnit));
  const recovery=!worst?'Без просадки':recovered===null?'Ещё не восстановлена':`${recovered} ${tradeWord(recovered)}`;
  return `<section class="panel curve-panel">
    <div class="panelHead wrap"><h2>${isDD?'Просадка от максимума':'Кривая доходности'}</h2>
      <div class="curve-actions">${switches(modes,chartMode,'chartMode','Вид графика')}${switches(units,chartUnit,'chartUnit','Единицы графика')}</div>
    </div>
    ${!rows.length?'<div class="empty">По этим фильтрам нет сделок</div>':`
      <div class="curve-metrics">
        ${metric(isDD?'Текущая просадка':'За период',fmt(isDD?points.at(-1).drawdown:profit))}
        ${metric('Пиковый результат',unitLabel(peak,chartUnit))}
        ${metric('Макс. просадка',fmt(worst))}
        ${metric('Восстановление после макс. просадки',recovery)}
      </div>
      <div id="performanceChart" tabindex="0" role="group" aria-label="${modes[chartMode]} по сделкам. Стрелки выбирают точку, Enter открывает сделку."></div>
      <div class="curve-note"><span>По порядку входа · Нажми на точку, чтобы открыть сделку</span>
        <span>${isDD?(chartUnit==='pct'?'Отставание от пика в % начального баланса':'Отставание от пика за период'):'Отсчёт от нуля в начале периода'}</span>
      </div>`}
  </section>`;
}
function tradeWord(n){
  return n%100>=11&&n%100<=14?'сделок':n%10===1?'сделка':n%10>=2&&n%10<=4?'сделки':'сделок';
}
let curveObserver;
function mountPerformance(rows){
  curveObserver?.disconnect();
  const host=$('#performanceChart');
  if(!host||!rows.length)return;
  const unit=chartUnit,mode=chartMode;
  const {points,profit}=performanceSeries(rows,unit);
  const n=rows.length,values=points.map(p=>p[mode]);
  const color=mode==='drawdown'||profit<0?'#ff7d8d':'#46deaf';
  let previousWidth=0;
  function paint(){
    const width=host.clientWidth;
    if(!width||width===previousWidth)return;
    previousWidth=width;
    const mobile=width<580;
    const height=mobile?226:262;
    const lo=values.reduce((a,b)=>Math.min(a,b),0),hi=values.reduce((a,b)=>Math.max(a,b),0);
    const rawStep=(hi-lo||1)/4;
    const base=10**Math.floor(Math.log10(rawStep));
    const step=base*[1,1.25,1.5,2,2.5,3,4,5,6,8,10].find(k=>k>=rawStep/base);
    let min=Math.floor(lo/step)*step,max=Math.ceil(hi/step)*step;
    if(min===max){min=-2*step;max=2*step}
    const count=Math.round((max-min)/step);
    const decimals=Math.max(0,Math.min(8,2-Math.floor(Math.log10(step))));
    const axis=v=>Number(v.toFixed(decimals)).toLocaleString('ru-RU',{maximumFractionDigits:decimals})+(unit==='pct'?'':' ')+units[unit];
    const ticks=Array.from({length:count+1},(_,i)=>max-step*i);
    const margin=Math.max(52,...ticks.map(v=>axis(v).length*7.1+13));
    const left=8,right=Math.max(left+50,width-margin),top=15,bottom=height-32;
    const x=i=>left+(right-left)*i/n;
    const y=v=>top+(max-v)*(bottom-top)/(max-min);
    const line=values.map((v,i)=>`${i?'L':'M'}${x(i).toFixed(2)} ${y(v).toFixed(2)}`).join(' ');
    const labels=Math.min(n,Math.max(2,Math.floor((right-left)/134)));
    const sameDay=rows[0].when.slice(0,10)===rows.at(-1).when.slice(0,10);
    const labelAt=i=>sameDay?esc(rows[i-1].when.slice(11,16)):fullDate(rows[i-1].when);
    host.innerHTML=`<svg viewBox="0 0 ${width} ${height}" aria-hidden="true" style="--curve:${color}">
      <defs><linearGradient id="curveFill" x1="0" x2="0" y1="${mode==='drawdown'?1:0}" y2="${mode==='drawdown'?0:1}">
      <stop stop-color="${color}" stop-opacity=".29"/><stop offset="1" stop-color="${color}" stop-opacity=".015"/></linearGradient></defs>
      ${ticks.map(v=>`<path d="M${left} ${y(v)} H${right}" stroke="${Math.abs(v)<step*.001?'#4a5967':'#25323d'}" stroke-dasharray="${Math.abs(v)<step*.001?'none':'3 5'}"/><text x="${width-1}" y="${y(v)+4}" text-anchor="end">${axis(v)}</text>`).join('')}
      <path d="${line} L${right} ${y(0)} H${left} Z" fill="url(#curveFill)"/>
      <path d="${line}" stroke="${color}" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round" fill="none"/>
      ${values.map((v,i)=>n<=24||i===n?`<circle cx="${x(i)}" cy="${y(v)}" r="${i===n?4:2.7}" fill="${color}"/>`:'').join('')}
      ${Array.from({length:labels},(_,k)=>{
        const i=labels===1?n:1+Math.round(k*(n-1)/(labels-1));
        const labelX=x(i);
        if(i!==n && right-labelX<113)return '';
        return `<text x="${labelX}" y="${height-6}" text-anchor="${i===n?'end':labelX-left<38?'start':'middle'}">${labelAt(i)}</text>`;
      }).join('')}
      <g class="guide" visibility="hidden"><path stroke="#a1b1c3" stroke-dasharray="3 3" d="M0 ${top}V${bottom}"/><circle r="5" stroke="#10161d" stroke-width="2" fill="${color}"/></g>
      </svg><div class="point-info" role="status" hidden></div>`;
    const guide=host.querySelector('.guide'),info=host.querySelector('.point-info');
    let current=n;
    const hide=()=>{guide.setAttribute('visibility','hidden');info.hidden=true};
    function inspect(i){
      current=i;
      const p=points[i],t=p.trade;
      guide.setAttribute('visibility','visible');
      guide.setAttribute('transform',`translate(${x(i)} 0)`);
      guide.querySelector('circle').setAttribute('cy',y(values[i]));
      info.innerHTML=t?`<b>${esc(t.asset)} · ${esc(t.side)} · ${esc(t.result)}</b>
        <small>${fullDate(t.when)} · ${esc(t.when.slice(11,16))} · № ${i}</small>
        <div>Сделка ${colored(t[unit],unitLabel(t[unit],unit))}</div>
        <div>Итог ${colored(p.profit,unitLabel(p.profit,unit))}</div>
        <div>Просадка ${colored(p.drawdown,unitLabel(p.drawdown,unit))}</div>`:'Начало периода · 0'+units[unit];
      info.hidden=false;
      const boxX=x(i)+info.offsetWidth+15>width?x(i)-info.offsetWidth-14:x(i)+14;
      info.style.left=Math.max(0,Math.min(width-info.offsetWidth,boxX))+'px';
      info.style.top=Math.max(0,Math.min(height-info.offsetHeight,y(values[i])-info.offsetHeight/2))+'px';
    }
    const index=e=>Math.min(n,Math.max(0,Math.round((e.clientX-host.getBoundingClientRect().left-left)*n/(right-left))));
    const open=i=>{if(i>0&&!busy){hide();tradeForm(points[i].trade.id)}};
    host.onpointermove=e=>inspect(index(e));
    host.onpointerleave=hide;
    host.onblur=hide;
    host.onclick=e=>{if(e.clientX-host.getBoundingClientRect().left<=right+6)open(index(e))};
    host.onkeydown=e=>{
      if(e.key==='Escape')return hide();
      if(e.key==='Enter')return open(current);
      const next={ArrowLeft:current-1,ArrowRight:current+1,Home:0,End:n}[e.key];
      if(next!==undefined){e.preventDefault();inspect(Math.max(0,Math.min(n,next)))}
    };
  }
  paint();
  curveObserver=new ResizeObserver(paint);
  curveObserver.observe(host);
}

