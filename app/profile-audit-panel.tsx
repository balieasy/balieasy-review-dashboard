'use client';
import {Fragment,useEffect,useState} from 'react';
import {CheckCircle2,ChevronDown,ArrowUpRight,ShieldCheck,AlertCircle,ClipboardList,Clock3} from 'lucide-react';
import type {Location} from './metrics';
import {formatDay} from './periods';
import {level,age,type Action,type Audit} from './profile-audit';
import {locationMapLinks} from './location-map-links';
import {previewAudit} from './report-preview';
import {clientApi} from './client-api';
import ListPagination,{usePagination} from './list-pagination';
import {Run,stamp,fmt} from './report-controls';

const status=(a?:Audit)=>!a?'Belum diaudit':age(a.at,new Date())>=7?'Audit ulang':level(a.score);
const labels=['Optimal','Perlu optimasi','Prioritas','Data parsial','Audit ulang','Belum diaudit'];
const color=(s:string)=>s==='Optimal'?'green':s==='Prioritas'?'red':s==='Perlu optimasi'?'amber':'gray';
type OpenAction=(id:string,action:Action)=>void;

function Detail({a,l,onAction,demo}:{a:Audit;l:Location;onAction:OpenAction;demo:boolean}){
  const groups=[...new Set(a.checks.map(c=>c.group))];
  const link=locationMapLinks(l).external;
  return <div className="audit-detail">
    <div className="report-line"><b>Rincian pemeriksaan · {a.coverage}/100 poin dapat dinilai</b>
      {!demo&&<a className="text-button" href={link} target="_blank" rel="noreferrer">Lihat di Maps <ArrowUpRight size={14}/></a>}</div>
    {a.errors.map((e,i)=><p key={i} className="report-warning">{e}</p>)}
    <div className="audit-groups">{groups.map(group=>{
      const items=a.checks.filter(c=>c.group===group);
      const points=items.reduce((n,c)=>n+c.points,0);
      const earned=items.some(c=>c.pass===null)?'—':items.reduce((n,c)=>n+(c.pass?c.points:0),0);
      return <div key={group}><h4>{group}<span>{earned} / {points}</span></h4>
        {items.map(c=><div className="audit-check" key={c.title}>
          {c.pass===null?<Clock3 size={15}/>:c.pass?<CheckCircle2 className="positive" size={15}/>:<AlertCircle className="negative" size={15}/>}
          <div><strong>{c.title} · {c.points} poin</strong><p>{c.detail}</p>
          {c.pass===false&&(c.action==='maps'?(!demo&&<a className="text-button" href={link} target="_blank" rel="noreferrer">Periksa di Maps ↗</a>):
            (!demo||c.action==='reviews')&&<button className="text-button" onClick={()=>onAction(l.id,c.action)}>
              {c.action==='media'?'Kelola media':c.action==='posts'?'Buat postingan':'Lihat review'} →</button>)}</div>
        </div>)}</div>;
    })}</div>
    <section className="audit-notes"><b>Pemeriksaan tim cabang · di luar skor</b>
      <ul><li>Cocokkan nama dengan papan toko, pin dengan pintu masuk, serta jam buka dengan jadwal staf.</li>
      {a.alerts.map(note=><li key={note}>{note}</li>)}</ul>
      <button className="text-button" onClick={()=>onAction(l.id,'reviews')}>Periksa review lokasi →</button>
    </section>
    <b>Riwayat skor lengkap · 30 hari</b>
    <div className="audit-history">{a.history.length?a.history.map(h=><span key={h.day}>{formatDay(h.day)} <b>{h.score}</b></span>):'Belum ada audit lengkap.'}</div>
  </div>;
}

export default function ProfileAuditPanel({all,locations,demo,onAction,busy}:{
  all:Location[]; locations:Location[];demo:boolean;onAction:OpenAction;busy:boolean
}){
  const [reports,setReports]=useState<Record<string,Audit>>(()=>demo?Object.fromEntries(all.map((l,i)=>[l.id,previewAudit(l,all,i)])):{});
  const [loading,setLoading]=useState(!demo),[error,setError]=useState('');
  const [filter,setFilter]=useState('Semua status'),[sort,setSort]=useState('low'),[expanded,setExpanded]=useState('');
  useEffect(()=>{
    let alive=true;
    if(demo)return;
    clientApi('reports').then((data:Audit[])=>{
      if(alive)setReports(Object.fromEntries(data.map(a=>[a.id,a])));
    }).catch(e=>{if(alive)setError(e.message);}).finally(()=>{if(alive)setLoading(false);});
    return ()=>{alive=false;};
  },[demo,all]);
  const results=locations.map(l=>({l,a:reports[l.id],label:status(reports[l.id])}));
  const valid=results.filter(x=>labels.indexOf(x.label)<3);
  const avg=valid.length?valid.reduce((sum,x)=>sum+x.a.score!,0)/valid.length:null;
  const list=results.filter(x=>filter==='Semua status'||x.label===filter).sort((x,y)=>
    sort==='title'?x.l.title.localeCompare(y.l.title,'id'):sort==='time'?(x.a?.at||'').localeCompare(y.a?.at||''):
      sort==='high'?(y.a?.score??-1)-(x.a?.score??-1):(x.a?.score??-1)-(y.a?.score??-1));
  const scope=locations.map(l=>l.id).join(',');
  const pager=usePagination(list,[scope,filter,sort].join('|'));
  return <div className="reports">
    <div className="report-line">
      <div><h2>Kesehatan profil</h2><p>Audit mingguan setiap Kamis mulai 09.00 WITA. Pemeriksaan tidak mengubah profil Google.</p></div>
      {!demo&&<Run key={scope} locations={locations} label="Jalankan audit sekarang" disabled={loading||busy} body={{kind:'audit'}}
        receive={(id,data)=>{if(data){setError('');setReports(prev=>({...prev,[id]:data as Audit}));}}}/>}
    </div>
    {error&&<div role="alert" className="report-warning">{error}</div>}
    <div className="report-cards">{[
      {name:'Skor rata-rata',n:fmt(avg),sub:valid.length+' dari '+locations.length+' audit lengkap',Icon:ClipboardList},
      {name:'Optimal',n:valid.filter(x=>x.label==='Optimal').length,sub:'85–100 poin',Icon:ShieldCheck},
      {name:'Perlu optimasi',n:valid.filter(x=>x.label==='Perlu optimasi').length,sub:'65–84 poin',Icon:Clock3},
      {name:'Prioritas',n:valid.filter(x=>x.label==='Prioritas').length,sub:'Di bawah 65 poin',Icon:AlertCircle}
    ].map(({name,n,sub,Icon})=><div className="panel" key={name}><span>{name}<Icon size={18}/></span><strong>{loading?'—':n}</strong><small>{sub}</small></div>)}</div>
    <details className="report-help"><summary>Bagaimana skor dihitung?</summary>
      <p>Skor ini menggunakan kriteria internal BaliEasy. Informasi bisnis 20 poin, kategori dan layanan 15, lokasi dan operasional 15, media 15, review 15, postingan 10, konversi 10. Target usia konten memakai hari kalender WITA. Skor parsial dan audit berumur 7 hari atau lebih tidak masuk rata-rata.</p>
    </details>
    <section className="panel">
      <div className="panel-head"><div><h2>Audit per lokasi</h2><p>{loading?'Memuat hasil…':(locations.length-valid.length)+' profil tanpa skor terbaru. Klik lokasi untuk melihat rincian.'}</p></div>
        <div className="report-tools">
          <select aria-label="Filter status audit" value={filter} onChange={e=>setFilter(e.target.value)}>{['Semua status',...labels].map(s=><option key={s}>{s}</option>)}</select>
          <select aria-label="Urutkan audit" value={sort} onChange={e=>setSort(e.target.value)}><option value="low">Skor terendah</option><option value="high">Skor tertinggi</option><option value="title">Nama lokasi</option><option value="time">Audit terlama</option></select>
        </div>
      </div>
      {!loading&&!valid.length&&!demo&&!Object.keys(reports).length&&<p className="report-inset">Klik “Jalankan audit sekarang” untuk memeriksa profil yang dipilih.</p>}
      {pager.items.map(({l,a,label})=>{
        const show=expanded===l.id;
        const failed=a?.checks.filter(c=>c.pass===false);
        return <Fragment key={l.id}>
          <button className="audit-row" disabled={!a} aria-expanded={show} onClick={()=>setExpanded(show?'':l.id)}>
            <span><b>{l.title}</b><small>{stamp(a?.at)}</small></span>
            <span className="audit-score"><b>{a?.score??'—'} / 100</b><progress value={a?.score??0} max="100"/></span>
            <span className={'pill '+color(label)}>{label}</span>
            <span>{a?failed?.length+' perbaikan · '+a.alerts.length+' catatan':'Menunggu audit'}</span><ChevronDown size={16}/>
          </button>
          {show&&a&&<Detail a={a} l={l} onAction={onAction} demo={demo}/>}
        </Fragment>;
      })}
      {!pager.items.length&&<p className="report-inset">Tidak ada profil dengan status ini.</p>}
      <ListPagination pager={pager} label="profil"/>
    </section>
  </div>;
}
