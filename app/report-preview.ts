import type {Location} from './metrics';
import {localDate} from './metrics';
import {addDays} from './periods';
import {auditLocation} from './profile-audit';
import {metrics,type Report,type Series} from './business-performance';

export function previewAudit(l:Location,all:Location[],i:number){
  const now=new Date(),day=localDate(now.toISOString());
  const past=(n:number)=>addDays(day,-n)+'T00:00:00Z';
  const audit=auditLocation({...l,synced:now.toISOString(),total:l.reviews.length},all,{
    title:l.title,storefrontAddress:{addressLines:[l.address]},categories:{primaryCategory:{displayName:'Toko ponsel'}},
    websiteUri:i===4?'':'https://example.com',phoneNumbers:{primaryPhone:'demo'},profile:{description:i===3?'':'demo'},
    regularHours:{periods:[{}]},serviceItems:i%2?[]:[{}]
  },{
    version:1,checkedAt:now.toISOString(),errors:{media:'',posts:''},
    media:[{name:'photo',mediaFormat:'PHOTO',createTime:past(i*4)},{name:'video',mediaFormat:'VIDEO',createTime:past(i*11)}],
    posts:i%2?[]:[{name:'post',state:'LIVE',createTime:past(i*6)}]
  },true,[],now);
  audit.history=[21,14,7,0].map((n,j)=>({day:addDays(day,-n),score:Math.max(0,audit.score!-[12,8,4,0][j])}));
  return audit;
}

export function previewReport(l:Location,start:string,end:string):Report{
  const series:Series={};
  const offset=Number(l.id.split('-').at(-1))||0;
  metrics.forEach((key,k)=>{
    const values:Record<string,number>={};
    for(let day=start;day<=end;day=addDays(day,1)){
      const n=Date.parse(day)/86400000;
      const factor=1+Math.sin(n/3+offset)*0.21+Math.cos(n*0.73)*0.11+Math.sin(n/28)*0.18;
      values[day]=Math.round([86,24,66,19,12,6,15][k]*factor*(1-offset*0.14));
    }
    series[key]=values;
  });
  return {id:l.id,at:new Date().toISOString(),series};
}
