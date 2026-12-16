'use client';
import {useEffect,useRef,useState} from 'react';
import type {Location} from './metrics';
import {RefreshCw} from 'lucide-react';
import {clientApi} from './client-api';
import {loadSeries,period} from './business-performance';

export const fmt=(n:number|null)=>n===null?'—':n.toLocaleString('id-ID',{maximumFractionDigits:1});
export const stamp=(iso?:string)=>iso?new Date(iso).toLocaleString('id-ID',{timeZone:'Asia/Makassar',dateStyle:'medium',timeStyle:'short'})+' WITA':'Belum diperiksa';

export function Run({locations,label,body,receive,disabled=false}:{
  locations:Location[];label:string;body:Record<string,string>;receive:(id:string,data:unknown,error:string)=>void;disabled?:boolean
}){
  const [progress,setProgress]=useState<number|null>(null);
  const [errors,setErrors]=useState<string[]>([]);
  const generation=useRef(0);
  useEffect(()=>()=>{generation.current++;},[]);
  async function start(){
    const run=++generation.current;
    setErrors([]);setProgress(0);
    for(const [i,l] of locations.entries()){
      try{
        const result=body.kind==='daily'
          ?await loadSeries(l.id,period(body.start,body.end),dates=>clientApi('reports',{kind:'daily',...dates,id:l.id}),()=>generation.current!==run)
          :await clientApi('reports',{...body,id:l.id});
        if(generation.current!==run)return;
        receive(l.id,result,'');
        if(result?.error){
          setErrors(old=>[...old,l.title+' — '+result.error]);
          if(/batas permintaan|hubungkan ulang|sesi dashboard/i.test(result.error))break;
        }
      }catch(error){
        if(generation.current!==run)return;
        const message=(error as Error).message;
        setErrors(old=>[...old,l.title+' — '+message]);
        receive(l.id,null,message);
        if(/batas permintaan|hubungkan ulang|sesi dashboard/i.test(message))break;
      }
      setProgress(i+1);
    }
    setProgress(null);
  }
  return <div className="report-run">
    <button className="button primary" onClick={start} disabled={disabled||progress!==null||!locations.length}>
      <RefreshCw size={15} className={progress!==null?'spin':''}/>{progress===null?label:progress+' / '+locations.length+' lokasi'}
    </button>
    {progress!==null&&<button className="button" onClick={()=>{generation.current++;setProgress(null);}}>Hentikan</button>}
    {errors.length>0&&<details open role="alert"><summary>{errors.length} lokasi terkendala saat dimuat</summary>{errors.map(e=><p key={e}>{e}</p>)}</details>}
  </div>;
}
