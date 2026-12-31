const assets=['XAUUSD','EURUSD','GBPUSD','NASDAQ'], timeframes=['1M','1W','1D','4H','1H','15M','5M'];
const factors=['Fractal Raid','FVG Test','Both'], moods=['Bullish','Bearish','Neutral'];
const pad=n=>String(n).padStart(2,'0');
function localStamp(date=new Date(),zone='Europe/Kyiv'){
  const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date);
  const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
  return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;
}
function release(row){
  if(row.publishedAt && Number.isFinite(Date.parse(row.publishedAt))) return localStamp(new Date(row.publishedAt));
  const holidays={'2026-12-30':'2027-01-04','2027-06-16':'2027-06-21','2027-11-10':'2027-11-15','2027-11-24':'2027-11-29','2027-12-22':'2027-12-27'};
  const day=new Date(row.d+'T00:00:00Z');
  const delay=({1:2,2:3,3:2})[day.getUTCDay()];
  if(!delay)return null;
  day.setUTCDate(day.getUTCDate()+delay);
  const d=holidays[row.d]||day.toISOString().slice(0,10);
  if(d==='2026-12-25')return null;
  const ref=new Date(d+'T20:30:00Z');
  const h=Number(localStamp(ref,'America/New_York').slice(11,13));
  return localStamp(new Date(+ref+(15-h)*3600000));
}
function narrative(data,asset,when){
  const key=['XAU','EUR','GBP','NDX'][assets.indexOf(asset)];
  const rows=(data?.[key]||[]).filter(r=>/^\d{4}-\d\d-\d\d$/.test(r.d)&&r.d<=when.slice(0,10))
    .sort((a,b)=>b.d.localeCompare(a.d)).slice(0,12).map(r=>({...r,at:release(r)})).filter(r=>r.at&&r.at<=when);
  const [a,b]=rows;
  if(!b||Date.parse(when.slice(0,10))-Date.parse(a.d)>12*864e5 || Date.parse(a.d)-Date.parse(b.d)>12*864e5)return null;
  const net=r=>r.g?.[2]?.[3];
  if(![net(a),net(b)].every(Number.isFinite))return null;
  const delta=net(a)-net(b);
  return {value:delta>0?'Bullish':delta<0?'Bearish':'Neutral',date:a.d,estimated:!a.publishedAt||!b.publishedAt};
}
function entries(db,account=''){
  return db.trades.filter(t=>!account||Object.hasOwn(t.risks,account)).map(t=>{
    const r=t.result==='TP'?t.rr:t.result==='SL'?-1:0;
    const risks=Object.entries(t.risks).filter(([id])=>!account||id===account);
    const risk=risks.reduce((s,[,v])=>s+v,0)/risks.length;
    const usd=risks.reduce((s,[id,v])=>s+(db.accounts.find(a=>a.id===id)?.balance||0)*v*r/100,0);
    return {...t,r,risk,pct:r*risk,usd};
  }).sort((a,b)=>a.when.localeCompare(b.when));
}
function stats(list){
  let tp=0,sl=0,risk=0,rr=0,pct=0,usd=0,r=0,w=0,l=0,wins=0,losses=0,gain=0,loss=0,peak=0,dd=0;
  const curve=[0],n=list.length;
  for(const t of list){
    risk+=t.risk;rr+=t.rr;pct+=t.pct;usd+=t.usd;r+=t.r;
    peak=Math.max(peak,pct);dd=Math.max(dd,peak-pct);curve.push(pct);
    if(t.result==='TP'){tp++;gain+=t.pct;wins=Math.max(wins,++w);l=0}
    else if(t.result==='SL'){sl++;loss-=t.pct;losses=Math.max(losses,++l);w=0}
    else {w=l=0}
  }
  return {n,tp,sl,be:n-tp-sl,wr:tp+sl?100*tp/(tp+sl):null,risk:n?risk/n:null,rr:n?rr/n:null,r,pct,usd,dd,curve,wins,losses,pf:loss?gain/loss:gain?Infinity:null,ev:n?r/n:null};
}
const monthNames='Январь Февраль Март Апрель Май Июнь Июль Август Сентябрь Октябрь Ноябрь Декабрь'.split(' ');
const weekdays='Пн Вт Ср Чт Пт Сб Вс'.split(' ');
function setupTags(t){return timeframes.filter(tf=>t.tags[tf]).map(tf=>tf+' '+t.tags[tf])}
function setupName(t){return setupTags(t).join(' → ')||'Без факторов'}
function groupRows(rows,by){
  const groups=new Map();
  for(const t of rows){
    const tags=setupTags(t);
    const h=+t.when.slice(11,13);
    const keys={asset:[t.asset],side:[t.side],cot:[t.cot||'Без метки'],setup:[setupName(t)],factor:tags,count:[String(tags.length)],weekday:[weekdays[(new Date(t.when.slice(0,10)+'T12:00Z').getUTCDay()+6)%7]],hour:[pad(h)+':00'],month:[t.when.slice(0,7)],session:[h<8?'Азия':h<15?'Европа':h<22?'США':'Поздняя']}[by];
    for(const k of keys){if(!groups.has(k))groups.set(k,[]);groups.get(k).push(t)}
  }
  return [...groups].map(([name,x])=>({name,...stats(x)}));
}
function demoData(){
  const accounts=['The5ers','FTMO','FundingPips','Personal'].map((name,i)=>({id:'a'+i,name,balance:[10000,10000,50000,25000][i]}));
  const trades=[],today=localStamp().slice(0,10);
  let seed=324;
  function rand(n){seed=(seed*16807)%2147483647;return seed%n}
  for(let i=150;i>=0;i--){
    const d=new Date(Date.parse(today)-i*864e5);
    if([0,6].includes(d.getUTCDay())||rand(7)===0)continue;
    const risks={};
    for(const a of accounts)if(rand(5)>0)risks[a.id]=rand(3)?0.5:1;
    if(!Object.keys(risks).length)risks.a0=1;
    const tags=[{'1D':factors[1],'4H':factors[0],'1H':factors[0]},{'1W':factors[0],'4H':factors[2],'1H':factors[1]},{'4H':factors[0],'1H':factors[1],'15M':factors[0]},{'1D':factors[0],'4H':factors[1],'1H':factors[0]}][rand(4)];
    trades.push({id:'t'+i,risks,asset:assets[rand(4)],side:rand(2)?'Long':'Short',rr:2+rand(85)/100,result:['SL','TP','SL','TP','BE','SL','TP','SL'][rand(8)],when:d.toISOString().slice(0,10)+'T'+pad(8+rand(12))+':'+pad(rand(12)*5),tags,shots:{},cot:moods[rand(3)],note:''});
  }
  return {accounts,trades};
}
