
let rollingSize=10, simulationLength=50, simulationSeed=271827;
const simulationRuns=2000;
function rollingWinRates(rows,size){
  const values=[],decided=rows.filter(t=>t.result==='TP'||t.result==='SL');
  let wins=0;
  decided.forEach((t,i)=>{
    wins+=Number(t.result==='TP');
    if(i>=size)wins-=Number(decided[i-size].result==='TP');
    if(i>=size-1)values.push({rate:100*wins/size,when:t.when,wins});
  });
  return {values,total:decided.length};
}
function alignment(t){
  if(t.cot==='Neutral')return 'neutral';
  if(t.cot!=='Bullish'&&t.cot!=='Bearish')return 'missing';
  return ((t.side==='Long')===(t.cot==='Bullish'))?'with':'against';
}
function alignmentPanel(rows){
  const groups=[['with','По COT'],['against','Против COT'],['neutral','Нейтрально'],['missing','Без метки']];
  const rate=x=>x==null?'—':number(x,1)+'%';
  return `<section class="panel insight">
    <div class="panelHead"><h2>COT vs Trade</h2><small>Направление входа</small></div>
    <div class="scroll"><table aria-label="Соответствие направлению COT">
    <thead><tr><th>Сделки</th><th>Кол-во</th><th>WR</th><th>Ср. R</th><th>Итог R</th></tr></thead>
    <tbody>${groups.map(([key,title])=>{
      const s=stats(rows.filter(t=>alignment(t)===key));
      return `<tr><td>${title}</td><td>${s.n}</td><td>${rate(s.wr)}</td><td>${s.n?colored(s.ev,sign(s.ev)+number(s.ev)):'—'}</td><td>${s.n?colored(s.r,sign(s.r)+number(s.r)):'—'}</td></tr>`;
    }).join('')}</tbody></table></div>
    <p>По COT — Long при Bullish или Short при Bearish. В среднем результате учтены БУ, в винрейте только TP и SL.</p>
  </section>`;
}
function rollingPanel(rows){
  const {values,total}=rollingWinRates(rows,rollingSize);
  const end=values.at(-1);
  const x=i=>values.length===1?245:8+476*i/(values.length-1),y=v=>11+1.08*(100-v);
  const path=values.map((v,i)=>`${i?'L':'M'}${x(i)} ${y(v.rate)}`).join(' ');
  const format=t=>fullDate(t.when);
  return `<section class="panel insight"><div class="panelHead wrap"><h2>Скользящий винрейт</h2>
    ${switches({10:'10',20:'20',30:'30'},String(rollingSize),'rolling','Сделок в окне')}</div>
    ${end?`<div class="rolling-main"><b>${number(end.rate,1)}%</b><small>${end.wins} TP из ${rollingSize} последних сделок без БУ</small></div>
    <svg class="small-plot" viewBox="0 0 540 148" role="img" aria-label="Винрейт за последние ${rollingSize} сделок, сейчас ${number(end.rate,1)}%">
    <defs><linearGradient id="winShade" x2="0" y2="1"><stop stop-color="#80baff" stop-opacity=".22"/><stop offset="1" stop-color="#80baff" stop-opacity="0"/></linearGradient></defs>
    ${[0,25,50,75,100].map(p=>`<path d="M8 ${y(p)}H484" stroke="${p===50?'#536a7e':'#273441'}" stroke-dasharray="4 4"/><text x="537" y="${y(p)+4}" text-anchor="end">${p}%</text>`).join('')}
    <path d="${path} L${x(values.length-1)} 119 L${x(0)} 119 Z" fill="url(#winShade)"/>
    <path d="${path}" fill="none" stroke="#80baff" stroke-width="2" stroke-linejoin="round"/>
    ${values.map((v,i)=>`<circle cx="${x(i)}" cy="${y(v.rate)}" r="${i===values.length-1?4:5}" opacity="${i===values.length-1?1:0}" fill="#80baff"><title>${format(v)} · ${esc(v.when.slice(11))} · ${v.wins}/${rollingSize} · ${number(v.rate,1)}%</title></circle>`).join('')}
    <text x="8" y="142">${format(values[0])}</text>${values.length>1?`<text x="484" y="142" text-anchor="end">${format(end)}</text>`:''}
    </svg>`:`<div class="empty">Для первой точки нужны ${rollingSize} сделок с TP или SL. Сейчас ${total}.</div>`}
    <p>Каждая точка показывает долю тейков за ${rollingSize} сделок до этой даты включительно.</p>
  </section>`;
}

// Empirical bootstrap: sample complete outcomes (including BEs and their recorded risk).
// Reuse the same sample on navigation; only resample when the user requests it.
function runSimulation(outcomes,horizon,runs,seed){
  if(!outcomes.length)return null;
  let state=seed>>>0;
  const random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296);
  const values=new Float64Array(runs),peaks=new Float64Array(runs),draws=new Float64Array(runs);
  const low=[0],mid=[0],high=[0];
  const percentile=(a,p)=>a[Math.floor((a.length-1)*p)];
  for(let step=1;step<=horizon;step++){
    for(let j=0;j<runs;j++){
      values[j]+=outcomes[Math.floor(random()*outcomes.length)];
      peaks[j]=Math.max(peaks[j],values[j]);
      draws[j]=Math.max(draws[j],peaks[j]-values[j]);
    }
    const ordered=values.slice().sort();
    low.push(percentile(ordered,.05));mid.push(percentile(ordered,.5));high.push(percentile(ordered,.95));
  }
  return {low,mid,high,loss:100*values.filter(x=>x< -1e-8).length/runs,dd95:percentile(draws.sort(),.95)};
}
let simulationCache;
function simulationPanel(rows){
  const header=`<div class="panelHead wrap"><h2>Monte Carlo</h2><div class="curve-actions">
    <span class="sim-horizon">Сделок в серии</span>
    ${switches({25:'25',50:'50',100:'100',200:'200'},String(simulationLength),'simLength','Длина серии')}
    ${btn('resample','↻ Пересчитать','','resample')}</div></div>`;
  if(rows.length<2)return `<section class="panel insight">${header}<div class="empty">Для сравнения сценариев нужны хотя бы две сделки. Сейчас ${rows.length}.</div></section>`;
  const outcomes=rows.map(t=>t.pct),key=JSON.stringify([simulationLength,simulationSeed,outcomes]);
  if(simulationCache?.key!==key)simulationCache={key,value:runSimulation(outcomes,simulationLength,simulationRuns,simulationSeed)};
  const {low,mid,high,loss,dd95}=simulationCache.value;
  let bottom=Math.min(...low),top=Math.max(...high);
  if(bottom===top){bottom=-1;top=1}
  const y=v=>12+162*(top-v)/(top-bottom),x=i=>7+542*i/simulationLength;
  const path=list=>list.map((v,i)=>`${i?'L':'M'}${x(i).toFixed(1)} ${y(v).toFixed(2)}`).join(' ');
  const area=path(high)+low.map((v,i)=>`L${x(i).toFixed(1)} ${y(v).toFixed(2)}`).reverse().join(' ')+'Z';
  const metric=(label,value)=>`<div><small>${label}</small><b>${value}</b></div>`;
  const badSample=rows.length<20||new Set(outcomes).size===1;
  return `<section class="panel insight mc">${header}
    <div class="mc-layout"><div>
    <svg class="small-plot" role="img" aria-label="Диапазон 5–95 перцентилей и медиана симуляций" viewBox="0 0 644 207">
    ${Array.from({length:5},(_,i)=>{const v=top-(top-bottom)*i/4;return `<path d="M7 ${y(v)}H549" stroke="#273441" stroke-dasharray="4 4"/><text x="640" y="${y(v)+4}" text-anchor="end">${number(v,1)}%</text>`}).join('')}
    <path d="M7 ${y(0)}H549" stroke="#637484"/>
    <path d="${area}" fill="#4ce4b4" fill-opacity=".13"/>
    ${[low,high].map(a=>`<path d="${path(a)}" stroke="#3a9f84" fill="none" stroke-dasharray="4 3"/>`).join('')}
    <path d="${path(mid)}" stroke="#46deaf" stroke-width="2.4" stroke-linejoin="round" fill="none"/>
    ${Array.from({length:6},(_,i)=>`<text x="${x(i*simulationLength/5)}" y="199" text-anchor="${i?'middle':'start'}">${i*simulationLength/5}</text>`).join('')}
    </svg>
    <div class="mc-key"><span>Медиана</span><span>5–95-й перцентили</span></div></div>
    <div class="mc-stats">
      ${metric('Медиана результата',colored(mid.at(-1)))}
      ${metric('Серий в минусе',number(loss,1)+'%')}
      ${metric('5-й перцентиль',colored(low.at(-1)))}
      ${metric('95-й перцентиль',colored(high.at(-1)))}
      ${metric('Макс. просадка · 95-й перцентиль',colored(dd95?-dd95:0))}
      ${metric('Сделок в выборке',rows.length)}
    </div></div>
    <p>${badSample?'<span class="sample-warn">Мало данных или одинаковые результаты. Оценки могут быть нестабильны.</span> ':''}2 000 серий по ${simulationLength} сделок. Для каждой сделки случайно повторяется результат в % из выборки, включая БУ. Риск от начального баланса, без сложного процента. Порядок и зависимость сделок не сохраняются. Это сценарии, а не прогноз.</p></section>`;
}
function extraInsights(rows){
  return `<div class="insight-pair">${rollingPanel(rows)}${alignmentPanel(rows)}</div>${simulationPanel(rows)}`;
}

