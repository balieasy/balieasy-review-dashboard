'use client';
import {useCallback,useEffect,useMemo,useState} from 'react';
import {ArrowUpDown,ChevronRight,MapPin,Search} from 'lucide-react';
import {localDate,monthKey,previousMonth,type Location} from './metrics';
import {addDays,rangeLabel} from './periods';
import {chartBars,datesFor,intervalBounds,intervals,type PerformanceInterval,groupKeys,highlights,period,titles,totals,type Group,type KeywordPage,type Snapshot,type Report} from './business-performance';
import ListPagination,{usePagination} from './list-pagination';
import {clientApi} from './client-api';
import {previewReport} from './report-preview';
import {stamp,fmt} from './report-controls';

function Keywords({location,demo,snapshot,cache}:{location:Location;demo:boolean;snapshot?:Snapshot;cache:Map<string,KeywordPage>}){
  const latest=previousMonth(monthKey());
  const [month,setMonth]=useState(latest);
  const [data,setData]=useState<KeywordPage>(),[error,setError]=useState(''),[busy,setBusy]=useState(true);
  const fetchPage=useCallback(async(next='')=>{
    const key=[location.id,month,next].join('|');
    if(!demo&&month===latest&&!next){
      if(snapshot?.keywords)return snapshot.keywords;
      throw Error(snapshot?.keywordError||'Kata pencarian belum tersedia. Gunakan Sinkronkan semua.');
    }
    const saved=cache.get(key);
    if(!demo&&saved)return saved;
    const page:KeywordPage=demo?{terms:['esim bali','sim card near me','telkomsel bali','balieasy'].map((term,i)=>({term,value:[172,82,47,15][i],limited:i===3})),next:''}
        :await clientApi('reports',{kind:'keywords',id:location.id,month,pageToken:next});
    if(!demo)cache.set(key,page);
    return page;
  },[demo,location.id,month,cache,snapshot,latest]);
  useEffect(()=>{
    let live=true;
    fetchPage().then(page=>{if(live){setData(page);setError('');}}).catch(e=>{if(live)setError(e.message);})
      .finally(()=>{if(live)setBusy(false);});
    return ()=>{live=false;};
  },[fetchPage]);
  async function load(next=''){
    setBusy(true);setError('');
    try{
      const page=await fetchPage(next);
      setData(old=>({terms:[...(next&&old?old.terms:[]),...page.terms],next:page.next}));
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  const pager=usePagination(data?.terms||[],month);
  return <section className="panel">
    <div className="panel-head"><div><h2>Kata pencarian bulanan</h2>
      <p>Bulan penuh, terpisah dari periode grafik. Tanda &lt; menunjukkan batas dari Google.</p></div>
      <input type="month" disabled={busy} value={month} max={latest} aria-label="Bulan kata pencarian" onChange={e=>{if(e.target.value&&e.target.value<=latest&&e.target.value!==month){setBusy(true);setData(undefined);setError('');setMonth(e.target.value);}}}/></div>
    {pager.items.map(t=><div key={t.term} className="report-term"><Search size={14}/><span>{t.term}</span><b>{t.limited?'< ':''}{fmt(t.value)}</b></div>)}
    {busy&&<p className="report-inset">Memuat kata pencarian…</p>}
    {error&&<p role="alert" className="report-warning">{error} {(data?.next||month!==latest)&&<button className="text-button" onClick={()=>load(data?.next)}>Coba lagi</button>}</p>}
    {!busy&&!error&&!data?.terms.length&&<p className="report-inset">Belum ada kata pencarian yang dilaporkan Google untuk bulan ini.</p>}
    {data?.next&&<button className="button report-inset" disabled={busy} onClick={()=>load(data.next)}>Muat kata lainnya</button>}
    {!!data?.terms.length&&<ListPagination pager={pager} label="kata pencarian"/>}
  </section>;
}

type Range=ReturnType<typeof period>;
type Props={locations:Location[];demo:boolean;onSelect:(id:string)=>void;reports:Record<string,Snapshot>;busy:boolean;keywordCache:Map<string,KeywordPage>};
const summarize=(reports:Report[],range:Range,dates:ReturnType<typeof datesFor>)=>Object.fromEntries(groupKeys.map(k=>[k,totals(reports,range,k,dates)])) as Record<Group,ReturnType<typeof totals>>;

function Results({locations,demo,onSelect,range,interval,reports,busy,keywordCache}:{range:Range;interval:PerformanceInterval}&Props){
  const dates=useMemo(()=>datesFor(range),[range]);
  const [active,setActive]=useState<Group>('maps'),[sort,setSort]=useState<Group>('maps'),[asc,setAsc]=useState(false);
  const available=useMemo(()=>locations.map(l=>demo?previewReport(l,range.previousStart,range.end):
    reports[l.id]||{id:l.id,at:'',series:{}} as Report),[locations,demo,range,reports]);
  const loaded=available.filter(r=>Object.values(r.series).some(values=>dates.current.some(date=>values[date]!==undefined)));
  const pending=busy&&!demo&&available.some(r=>!r.at);
  const stats=useMemo(()=>summarize(available,range,dates),[available,range,dates]);
  const list=useMemo(()=>locations.map((l,i)=>({l,report:available[i],stats:summarize([available[i]],range,dates)})).sort((a,b)=>{
    const x=a.stats[sort].value,y=b.stats[sort].value;
    return x===y?a.l.title.localeCompare(b.l.title,'id'):x===null?1:y===null?-1:(x-y)*(asc?1:-1);
  }),[available,range,locations,sort,asc,dates]);
  const pager=usePagination(list,sort+asc+locations.map(l=>l.id).join(','));
  const chart=stats[active],unit=intervals[interval].unit;
  const bars=useMemo(()=>chartBars(chart.days,interval),[chart,interval]);
  const max=Math.max(1,...bars.map(b=>b.value??0));
  const wide=bars.length>12;
  const trends=highlights(list.map(x=>({title:x.l.title,stats:x.stats[active]})));
  const peak=chart.complete?bars.filter(b=>!b.partial&&b.value).sort((a,b)=>b.value!-a.value!)[0]:null;
  const earliest=loaded.map(r=>r.at).sort()[0];
  return <>
    <div className="report-line">
      <div><h2>{rangeLabel(range.start,range.end)}</h2>
        <p>Pembanding {rangeLabel(range.previousStart,range.previousEnd)} · {loaded.length}/{locations.length} lokasi dengan data</p>
        {earliest&&<p>Performa diperbarui paling awal {stamp(earliest)}</p>}
      </div>
    </div>
    {!loaded.length?<section className="panel report-blank">
      <MapPin size={28}/><h2>{pending?'Memuat performa lokasi…':'Belum ada data untuk periode ini'}</h2>
      <p>{pending?'Grafik akan muncul otomatis setelah data diterima.':available.some(r=>r.at)?'Coba rentang tanggal lain. Riwayat mengikuti data yang tersedia dari Google.':'Gunakan Sinkronkan semua di bagian atas halaman untuk memuat review dan performa.'}</p>
    </section>:<>
      <div className="report-cards five">{groupKeys.map(k=>{
        const s=stats[k];
        return <button key={k} aria-pressed={active===k} className="panel" onClick={()=>setActive(k)}>
          <span>{titles[k]}</span><strong>{fmt(s.value)}</strong>
          <small className={s.delta===null?'':s.delta>=0?'positive':'negative'}>
            {s.value===null?'Tidak tersedia':!s.complete?'Data parsial':s.delta===null?'Tanpa pembanding':(s.delta>0?'+':'')+fmt(s.delta)+'%'}
          </small>
        </button>;
      })}</div>
      <section className="panel">
        <div className="panel-head"><div><h2>{titles[active]} per {unit}</h2>
          <p>Pilih kartu di atas untuk mengganti metrik. Periode sebelumnya {fmt(chart.previous)}{!chart.previousComplete&&chart.previous!==null?' (parsial)':''}.</p></div>
        </div>
        {(peak||trends.count>0)&&<div className="report-findings">
          {peak&&<div><strong>{interval==='day'?'Hari':unit[0].toUpperCase()+unit.slice(1)+' penuh'} tertinggi</strong><b>{peak.label}</b><span>{fmt(peak.value)} {titles[active].toLowerCase()}</span></div>}
          {[trends.up,trends.down].map(item=>item&&<div key={item.change}>
            <strong>{locations.length===1?'Perubahan':item.change>0?'Kenaikan terbesar':'Penurunan terbesar'}</strong>
            <b>{item.title}</b><span className={item.change>0?'positive':'negative'}>{item.change>0?'+':''}{fmt(item.change)} · {fmt(item.from)} → {fmt(item.to)}</span>
          </div>)}
          {trends.count>0&&!trends.up&&!trends.down&&<div><strong>Perubahan</strong><b>Jumlah tetap</b></div>}
        </div>}
        {trends.count>0&&locations.length>1&&<p className="report-inset">Perubahan jumlah {titles[active].toLowerCase()} dihitung dari {trends.count} lokasi dengan data lengkap di kedua periode.</p>}
        <div className="report-chart" aria-label={titles[active]+' per '+unit}>
          <div><span>{fmt(max)}</span><span>0</span></div>
          <div className="report-scroll" key={interval}>
            <div className="report-bars" style={{minWidth:bars.length*(wide?16:74)}}>
              {bars.map((p,i)=>{
                const text=p.dates+' · '+fmt(p.value)+(p.value!==null&&!p.complete?' (data parsial)':'');
                const tick=interval==='quarter'||interval==='year'||interval==='month'?p.label:p.start.slice(8)+'/'+p.start.slice(5,7);
                return <button type="button" key={p.start} aria-label={text} title={text}
                  className={p.value===null?'missing':!p.complete?'incomplete':p.partial?'clipped':''}>
                  <span style={{height:p.value?Math.max(0.8,p.value/max*100)+'%':'0'}}/>
                  {(!wide||i%6===2)&&<small>{tick}{p.partial?'*':''}</small>}
                  <em>{text}</em>
                </button>;
              })}
            </div>
          </div>
        </div>
        <div className="chart-ends">
          {interval==='week'&&<span>Senin–Minggu</span>}
          {bars.some(b=>b.partial)&&<span>* Hanya tanggal dalam rentang pilihan.</span>}
          {bars.some(b=>!b.complete)&&<span>Arsir menunjukkan data parsial. Abu-abu berarti data tidak tersedia.</span>}
        </div>
        <p className="report-inset">Tayangan menjumlahkan ponsel dan desktop. Satu pelanggan bisa tercatat di kedua perangkat. Klik telepon tidak menjamin panggilan tersambung. Tanda — berarti belum tersedia. Total parsial hanya menjumlahkan data yang diterima.</p>
      </section>
      <section className="panel"><div className="panel-head"><div><h2>Interaksi per lokasi</h2>
        <p>Pilih lokasi untuk melihat kata pencarian bulanan. Angka bertanda * belum lengkap.</p></div></div>
        <div className="table-scroll"><table><thead><tr><th>Lokasi</th>
          {groupKeys.map(k=><th key={k} aria-sort={sort===k?(asc?'ascending':'descending'):'none'}><button onClick={()=>{setSort(k);setAsc(sort===k?!asc:false);}}>{titles[k]} <ArrowUpDown size={11}/></button></th>)}
        </tr></thead><tbody>{pager.items.map(({l,report,stats:s})=><tr key={l.id}>
          <td><button onClick={()=>onSelect(l.id)}>{l.title} <ChevronRight size={14}/></button><small>{report.error||(!report.at?'Belum dimuat':stamp(report.at))}</small></td>
          {groupKeys.map(k=><td key={k}>{fmt(s[k].value)}{s[k].value!==null&&!s[k].complete?'*':''}</td>)}
        </tr>)}</tbody></table></div>
        <ListPagination pager={pager} label="performa profil"/>
      </section>
    </>}
    {locations.length===1&&!pending&&<Keywords key={locations[0].id} location={locations[0]} demo={demo} snapshot={reports[locations[0].id]} cache={keywordCache}/>}
  </>;
}
export default function PerformanceInsights(props:Props){
  const today=localDate(new Date().toISOString()),yesterday=addDays(today,-1);
  const [interval,setIntervalChoice]=useState<PerformanceInterval>('day');
  const yearStart=(Number(yesterday.slice(0,4))-1)+'-01-01';
  const [preset,setPreset]=useState('30'),[start,setStart]=useState(addDays(today,-30)),[end,setEnd]=useState(yesterday);
  const range=useMemo(()=>{try{return period(start,end);}catch{return null;}},[start,end]);
  return <div className="reports">
    <div className="report-tools">
      <label>Periode <select aria-label="Periode performa" value={preset} onChange={e=>{
        const n=e.target.value;setPreset(n);
        if(n==='years'){setStart(yearStart);setEnd(yesterday);}
        else if(n==='months'){setStart((Number(today.slice(0,4))-1)+today.slice(4,7)+'-01');setEnd(addDays(today.slice(0,7)+'-01',-1));}
        else if(n!=='custom'){setStart(addDays(today,-Number(n)));setEnd(yesterday);}
      }}>{['7','30','90'].map(n=><option key={n} value={n}>{n} hari hingga kemarin</option>)}<option value="months">12 bulan penuh terakhir</option>
        <option value="years">Tahun lalu hingga kemarin</option><option value="custom">Rentang manual</option></select></label>
      {preset==='custom'&&<><label>Mulai <input type="date" max={end||today} value={start} onChange={e=>setStart(e.target.value)}/></label>
        <label>Sampai <input type="date" min={start} max={today} value={end} onChange={e=>setEnd(e.target.value)}/></label></>}
    </div>
    <div className="performance-interval" role="group" aria-label="Interval grafik">
      {(Object.keys(intervals) as PerformanceInterval[]).map(key=><button type="button" key={key}
        aria-pressed={interval===key} onClick={()=>setIntervalChoice(key)}>{intervals[key].label}</button>)}
    </div>
    {range&&interval!=='day'&&end<=intervalBounds(start,interval).end&&
      <p>Rentang ini hanya mencakup satu {intervals[interval].unit}. <button className="text-button" onClick={()=>{
        setPreset('years');setStart(yearStart);setEnd(yesterday);
      }}>Lihat sejak awal tahun lalu →</button></p>}
    {range?<Results {...props} range={range} interval={interval}/>:<p role="alert" className="report-warning">Pilih 1–731 hari hingga hari ini.</p>}
  </div>;
}
