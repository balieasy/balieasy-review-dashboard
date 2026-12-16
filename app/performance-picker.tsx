'use client';
import {useEffect,useRef,useState} from 'react';
import {ChevronDown,MapPin,Search,X} from 'lucide-react';
import type {Location} from './metrics';
import {filterLocations,matchingLocations,toggleLocations} from './performance-locations';

type Props={purpose:'audit'|'performa';locations:Location[];ids:string[];onChange:(ids:string[])=>void};

export default function ReportLocationPicker({purpose,locations,ids,onChange}:Props){
  const [open,setOpen]=useState(false),[query,setQuery]=useState('');
  const [draft,setDraft]=useState<string[]>([]);
  const root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),input=useRef<HTMLInputElement>(null);
  const selected=filterLocations(locations,ids);
  const matches=matchingLocations(locations,query);
  const allMatched=matches.length>0&&matches.every(l=>draft.includes(l.id));
  const title=!ids.length?'Semua lokasi ('+locations.length+')':selected.length===1?selected[0].title:selected.length+' lokasi dipilih';
  useEffect(()=>{
    if(!open)return;
    input.current?.focus({preventScroll:true});
    const menu=root.current?.querySelector<HTMLElement>('.location-menu');
    const viewport=window.visualViewport;
    function fitMenu(){
      if(!menu)return;
      const height=viewport?.height??window.innerHeight;
      const below=height+(viewport?.offsetTop??0)-menu.getBoundingClientRect().top-12;
      const minimum=Math.min(300,Math.max(200,height-70));
      menu.style.maxHeight=Math.min(490,Math.max(minimum,below))+'px';
    }
    function showMenu(){
      fitMenu();
      menu?.scrollIntoView({block:'nearest',behavior:'instant'});
    }
    showMenu();
    window.addEventListener('scroll',fitMenu,{passive:true});
    window.addEventListener('resize',showMenu);
    viewport?.addEventListener('resize',showMenu);
    viewport?.addEventListener('scroll',fitMenu);
    function close(e:PointerEvent){if(!root.current?.contains(e.target as Node))setOpen(false);}
    document.addEventListener('pointerdown',close);
    return ()=>{
      window.removeEventListener('scroll',fitMenu);
      window.removeEventListener('resize',showMenu);
      viewport?.removeEventListener('resize',showMenu);
      viewport?.removeEventListener('scroll',fitMenu);
      document.removeEventListener('pointerdown',close);
    };
  },[open]);
  function finish(next?:string[]){
    if(next)onChange(next.length===locations.length?[]:next);
    setOpen(false);trigger.current?.focus();
  }
  return <div className="location-picker perf-picker" ref={root} onKeyDown={e=>{
    if(e.key==='Escape'&&open){e.preventDefault();finish();}
  }}>
    <button ref={trigger} type="button" className="location-trigger" aria-label={'Pilih lokasi '+purpose+' · '+title}
      aria-haspopup="dialog" aria-expanded={open} onClick={()=>{
        setQuery('');setDraft(ids.length?selected.map(l=>l.id):[]);setOpen(!open);
      }}><MapPin size={15}/><span>{title}</span><ChevronDown size={14}/></button>
    {open&&<div className="location-menu" role="dialog" aria-label="Pilih beberapa lokasi">
      <label className="location-search"><Search size={16}/><input ref={input} type="search" aria-label="Cari lokasi"
        placeholder="Cari area, nama bisnis, atau alamat…" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <div className="perf-picker-tools">
        <button type="button" disabled={!matches.length} onClick={()=>setDraft(toggleLocations(draft,matches,!allMatched))}>
          {allMatched?'Batalkan pilihan':query.trim()?'Pilih semua hasil':'Pilih semua'} ({matches.length})</button>
        <button type="button" disabled={!draft.length} onClick={()=>setDraft([])}>Kosongkan</button>
      </div>
      <div className="location-options">
        {matches.map(l=><label key={l.id} className="perf-option">
          <input type="checkbox" checked={draft.includes(l.id)} onChange={e=>setDraft(toggleLocations(draft,[l],e.target.checked))}/>
          <span>{l.title}{l.address&&<small>{l.address}</small>}</span>
        </label>)}
        {!matches.length&&<p>Tidak ada lokasi yang cocok. Pilihan sebelumnya tetap tersimpan.</p>}
      </div>
      <div className="perf-picker-footer">
        <button type="button" className="text-button" onClick={()=>finish([])}>Semua lokasi</button>
        <button type="button" className="button" onClick={()=>finish()}>Batal</button>
        <button type="button" className="button primary" disabled={!draft.length} onClick={()=>finish(draft)}>Terapkan ({draft.length})</button>
      </div>
    </div>}
    {!!ids.length&&!open&&<button className="perf-clear" type="button" aria-label="Kembali ke semua lokasi" title="Semua lokasi" onClick={()=>onChange([])}><X size={14}/></button>}
  </div>;
}
