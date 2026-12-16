'use client';
import {useCallback,useEffect,useMemo,useState} from 'react';
import {ArrowUpDown,ChevronRight,MapPin,Search} from 'lucide-react';
import {localDate,monthKey,previousMonth,type Location} from './metrics';
import {addDays,formatDay,rangeLabel} from './periods';
import {groupKeys,highlights,period,titles,totals,type Group,type KeywordPage,type Report} from './business-performance';
import ListPagination,{usePagination} from './list-pagination';
import {clientApi} from './client-api';
import {previewReport} from './report-preview';
import {Run,stamp,fmt} from './report-controls';

function Keywords({location,demo}:{location:Location;demo:boolean}){
  const latest=previousMonth(monthKey());
  const [month,setMonth]=useState(latest);
  const [data,setData]=useState<KeywordPage>(),[error,setError]=useState(''),[busy,setBusy]=useState(true);
  const fetchPage=useCallback(async(next='')=>{
    const page:KeywordPage=demo?{terms:['esim bali','sim card near me','telkomsel bali','balieasy'].map((term,i)=>({term,value:[172,82,47,15][i],limited:i===3})),next:''}
        :await clientApi('reports',{kind:'keywords',id:location.id,month,pageToken:next});
    return page;
  },[demo,location.id,month]);
  useEffect(()=>{
    let live=true;
    fetchPage().then(page=>{if(live)setData(page);}).catch(e=>{if(live)setError(e.message);})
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
      <p>Bulan penuh, terpisah dari grafik harian. Tanda &lt; menunjukkan batas dari Google.</p></div>
      <input type="month" disabled={busy} value={month} max={latest} aria-label="Bulan kata pencarian" onChange={e=>{if(e.target.value&&e.target.value<=latest&&e.target.value!==month){setBusy(true);setData(undefined);setError('');setMonth(e.target.value);}}}/></div>
    {pager.items.map(t=><div key={t.term} className="report-term"><Search size={14}/><span>{t.term}</span><b>{t.limited?'< ':''}{fmt(t.value)}</b></div>)}
    {busy&&<p className="report-inset">Memuat kata pencarian…</p>}
    {error&&<p role="alert" className="report-warning">{error} <button className="text-button" onClick={()=>load(data?.next)}>Coba lagi</button></p>}
    {!busy&&!error&&!data?.terms.length&&<p className="report-inset">Belum ada kata pencarian yang dilaporkan Google untuk bulan ini.</p>}
    {data?.next&&<button className="button report-inset" disabled={busy} onClick={()=>load(data.next)}>Muat kata lainnya</button>}
    {!!data?.terms.length&&<ListPagination pager={pager} label="kata pencarian"/>}
  </section>;
}

type Range=ReturnType<typeof period>;
type Props={locations:Location[];demo:boolean;onSelect:(id:string)=>void};
const summarize=(reports:Report[],range:Range)=>Object.fromEntries(groupKeys.map(k=>[k,totals(reports,range,k)])) as Record<Group,ReturnType<typeof totals>>;

function Results({locations,demo,onSelect,range}:{range:Range}&Props){
  const [reports,setReports]=useState<Record<string,Report>>({});
  const [active,setActive]=useState<Group>('maps'),[sort,setSort]=useState<Group>('maps'),[asc,setAsc]=useState(false);
  const available=useMemo(()=>locations.map(l=>demo?previewReport(l,range.previousStart,range.end):
    reports[l.id]||{id:l.id,at:'',series:{}} as Report),[locations,demo,range,reports]);
  const loaded=available.filter(r=>Object.keys(r.series).length>0);
  const stats=useMemo(()=>summarize(available,range),[available,range]);
  const list=useMemo(()=>locations.map((l,i)=>({l,report:available[i],stats:summarize([available[i]],range)})).sort((a,b)=>{
    const x=a.stats[sort].value,y=b.stats[sort].value;
    return x===y?a.l.title.localeCompare(b.l.title,'id'):x===null?1:y===null?-1:(x-y)*(asc?1:-1);
  }),[available,range,locations,sort,asc]);
  const pager=usePagination(list,sort+asc+locations.map(l=>l.id).join(','));
  const chart=stats[active],max=Math.max(1,...chart.days.map(r=>r.value||0));
  const trends=highlights(list.map(x=>({title:x.l.title,stats:x.stats[active]})));
  const peak=chart.complete&&chart.value?chart.days.find(day=>day.value===max):null;
  const earliest=loaded.map(r=>r.at).sort()[0];
  return <>
    <div className="report-line">
      <div><h2>{rangeLabel(range.start,range.end)}</h2>
        <p>Pembanding {rangeLabel(range.previousStart,range.previousEnd)} · {loaded.length}/{locations.length} lokasi dengan data</p>
        {earliest&&<p>Pemeriksaan terlama {stamp(earliest)}</p>}
      </div>
      {!demo&&<Run key={locations.map(l=>l.id).join(',')} locations={locations} label={loaded.length?'Perbarui performa':'Ambil data Google'}
        body={{kind:'daily',start:range.start,end:range.end}}
        receive={(id,result,error)=>setReports(old=>({...old,[id]:result as Report||{id,at:'',series:{},error}}))}/>}
    </div>
    {!loaded.length?<section className="panel report-blank">
      <MapPin size={28}/><h2>{available.some(r=>r.at||r.error)?'Belum ada data untuk periode ini':'Lihat interaksi pelanggan di Google'}</h2>
      <p>Pilih “Ambil data Google” untuk memuat tayangan, permintaan rute, klik telepon dan klik situs dari Business Profile Performance API.</p>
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
        <div className="panel-head"><div><h2>{titles[active]} per hari</h2>
          <p>Pilih kartu di atas untuk mengganti metrik. Periode sebelumnya {fmt(chart.previous)}{!chart.previousComplete&&chart.previous!==null?' (parsial)':''}.</p></div>
        </div>
        {(peak||trends.count>0)&&<div className="report-findings">
          {peak&&<div><strong>Hari tertinggi</strong><b>{formatDay(peak.day)}</b><span>{fmt(peak.value)} {titles[active].toLowerCase()}</span></div>}
          {[trends.up,trends.down].map(item=>item&&<div key={item.change}>
            <strong>{locations.length===1?'Perubahan':item.change>0?'Kenaikan terbesar':'Penurunan terbesar'}</strong>
            <b>{item.title}</b><span className={item.change>0?'positive':'negative'}>{item.change>0?'+':''}{fmt(item.change)} · {fmt(item.from)} → {fmt(item.to)}</span>
          </div>)}
          {trends.count>0&&!trends.up&&!trends.down&&<div><strong>Perubahan</strong><b>Jumlah tetap</b></div>}
        </div>}
        {trends.count>0&&locations.length>1&&<p className="report-inset">Perubahan jumlah {titles[active].toLowerCase()} dihitung dari {trends.count} lokasi dengan data lengkap di kedua periode.</p>}
        <div className="report-chart" aria-label={titles[active]}>
          <div><span>{fmt(max)}</span><span>0</span></div>
          <div className="report-bars">{chart.days.map(p=><button type="button" key={p.day}
            aria-label={formatDay(p.day)+' · '+fmt(p.value)} data-value={formatDay(p.day)+' · '+fmt(p.value)}
            className={p.value===null?'missing':''}><span style={{height:p.value===null?'0':Math.max(0.8,p.value/max*100)+'%'}}/></button>)}</div>
        </div>
        <div className="chart-ends"><span>{formatDay(range.start)}</span><span>{formatDay(range.end)}</span></div>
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
    {locations.length===1&&<Keywords key={locations[0].id} location={locations[0]} demo={demo}/>}
  </>;
}
export default function PerformanceInsights(props:Props){
  const today=localDate(new Date().toISOString()),yesterday=addDays(today,-1);
  const [preset,setPreset]=useState('30'),[start,setStart]=useState(addDays(today,-30)),[end,setEnd]=useState(yesterday);
  const range=useMemo(()=>{try{return period(start,end);}catch{return null;}},[start,end]);
  return <div className="reports">
    <div className="report-tools">
      <select aria-label="Periode performa" value={preset} onChange={e=>{
        const n=e.target.value;setPreset(n);
        if(n!=='custom'){setStart(addDays(today,-Number(n)));setEnd(yesterday);}
      }}>{['7','30','90'].map(n=><option key={n} value={n}>{n} hari hingga kemarin</option>)}<option value="custom">Rentang manual</option></select>
      {preset==='custom'&&<><label>Mulai <input type="date" max={end||today} value={start} onChange={e=>setStart(e.target.value)}/></label>
        <label>Sampai <input type="date" min={start} max={today} value={end} onChange={e=>setEnd(e.target.value)}/></label></>}
    </div>
    {range?<Results {...props} key={start+end} range={range}/>:<p role="alert" className="report-warning">Pilih 1–90 hari hingga hari ini.</p>}
  </div>;
}
