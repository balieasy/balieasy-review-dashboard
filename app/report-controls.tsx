'use client';
import {useEffect,useRef,useState} from 'react';
import type {Location} from './metrics';
import type {Audit} from './profile-audit';
import {clientApi} from './client-api';

export const fmt=(n:number|null)=>n===null?'—':n.toLocaleString('id-ID',{maximumFractionDigits:1});
export const stamp=(iso?:string)=>iso?new Date(iso).toLocaleString('id-ID',{timeZone:'Asia/Makassar',dateStyle:'medium',timeStyle:'short'})+' WITA':'Belum diperiksa';

type Progress={id:string;index:number;total:number};
export function useAuditRun(receive:(audit:Audit)=>void,preview?:(l:Location)=>Audit){
  const [progress,setProgress]=useState<Progress|null>(null);
  const [stopping,setStopping]=useState(false);
  const [errors,setErrors]=useState<string[]>([]);
  const [message,setMessage]=useState('');
  const active=useRef<{stop:boolean}|null>(null);
  useEffect(()=>()=>{active.current=null;},[]);

  async function start(targets:Location[]){
    if(active.current||!targets.length)return;
    // Keep the original targets even if the table is filtered or scores change mid-run.
    const job={stop:false};
    active.current=job;
    const total=targets.length;
    let done=0,partial=0;
    setMessage('');setErrors([]);setStopping(false);
    try{
      for(const [index,l] of targets.entries()){
        if(job.stop)break;
        setProgress({id:l.id,index,total});
        try{
          const audit:Audit=preview?preview(l):await clientApi('reports',{kind:'audit',id:l.id});
          if(active.current!==job)return;
          if(audit.id!==l.id)throw Error('Hasil audit tidak sesuai dengan lokasi yang diminta.');
          receive(audit);
          if(audit.score===null)partial++;
          done++;
        }catch(error){
          if(active.current!==job)return;
          const reason=(error as Error).message;
          setErrors(old=>[...old,l.title+' — '+reason]);
          if(/batas permintaan|hubungkan ulang|sesi dashboard/i.test(reason))break;
        }
      }
      if(done||job.stop){
        const subject=total===1?targets[0].title:done+' dari '+total+' lokasi';
        setMessage((preview?'Simulasi audit':'Audit')+(job.stop&&done<total?' dihentikan. ':' selesai. ')+subject+
          (partial?' · '+partial+' hasil parsial. Lihat rincian lokasi.':''));
      }
    }finally{
      if(active.current===job){active.current=null;setProgress(null);}
    }
  }
  function stop(){if(active.current){active.current.stop=true;setStopping(true);}}
  return {progress,errors,message,start,stop,stopping};
}
