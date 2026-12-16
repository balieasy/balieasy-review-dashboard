import {accessToken, db, open, read, write} from './server';
import {googleFetch} from './google-fetch';
import {readAuditMedia} from './content-server';
import type {Location} from './metrics';
import {localDate,monthKey, previousMonth} from './metrics';
import {addDays,validDate} from './periods';
import {age,auditLocation,recordScore,type Audit,type BusinessInfo} from './profile-audit';
import {dailyUrl,metrics,parseDaily,parseTerms,period,reportChunks,type Series,type Snapshot,type Report} from './business-performance';

const auditKey=(id:string)=>'profile-audit:'+id;
async function get<T>(url:string,token:string,service:string):Promise<T>{
  const r=await googleFetch(url,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(18000)});
  if(!r.ok){
    if(r.status===403)throw Error(service+' tidak dapat diakses. Periksa aktivasi API di Google Cloud dan izin pengelola lokasi.');
    if(r.status===401)throw Error('Hubungkan ulang akun Google.');
    if(r.status===429)throw Error('Batas permintaan '+service+' tercapai. Coba lagi nanti.');
    throw Error(service+' tidak tersedia ('+r.status+'). Coba lagi nanti.');
  }
  return r.json() as Promise<T>;
}
async function locations(u:string){
  const all=await read<Location[]>(u,'locations')||[];
  return all.filter(l=>/^locations\/[a-zA-Z0-9_-]+$/.test(l.id)&&/^accounts\/[a-zA-Z0-9_-]+$/.test(l.account));
}
async function owned(u:string,id:string){
  const all=await locations(u),location=all.find(l=>l.id===id);
  if(!location)throw Error('Lokasi tidak tersedia di workspace ini.');
  return {location,all};
}
export async function savedAudits(u:string){
  const all=await locations(u);
  const ids=new Set(all.map(l=>l.id)),prefix=u+':'+auditKey('');
  const rows=await db().prepare('SELECT id,value FROM settings WHERE id>=? AND id<?').bind(prefix,prefix+'~').all<{id:string;value:string}>();
  const results:Audit[]=[],now=new Date();
  for(const row of rows.results){
    const audit=await open<Audit>(row.value);
    if(!ids.has(audit.id)||age(audit.at,now)>=30){
      await db().prepare('DELETE FROM settings WHERE id=? AND value=?').bind(row.id,row.value).run();
    }else {
      audit.history=audit.history.filter(h=>age(h.day+'T00:00:00Z',now)<30);
      results.push(audit);
    }
  }
  return results;
}
export async function runAudit(u:string,id:string){
  const {location,all}=await owned(u,id);
  const token=await accessToken(u);
  const mask='name,title,storefrontAddress,phoneNumbers,websiteUri,profile,categories,regularHours,specialHours,serviceItems,openInfo,metadata';
  const [profile,voice,media]=await Promise.allSettled([
    get<BusinessInfo>('https://mybusinessbusinessinformation.googleapis.com/v1/'+id+'?readMask='+mask,token,'Business Information API'),
    get<{hasVoiceOfMerchant?:boolean}>('https://mybusinessverifications.googleapis.com/v1/'+id+'/VoiceOfMerchantState',token,'Verifications API'),
    readAuditMedia(token,location.account+'/'+id),
  ]);
  const errors:string[]=[];
  for(const source of [profile,voice,media])if(source.status==='rejected')errors.push(source.reason.message||'Sumber Google tidak tersedia.');
  const inventory=media.status==='fulfilled'?media.value:null;
  if(inventory)errors.push(...Object.values(inventory.errors).filter(Boolean));
  const row=await db().prepare('SELECT value FROM snapshots WHERE user=? AND id=?').bind(u,u+':'+id).first<{value:string}>();
  const snapshot=row?await open<Location>(row.value):null;
  const target=snapshot?{...location,reviews:snapshot.reviews,rating:snapshot.rating,total:snapshot.total,coverage:snapshot.coverage,synced:snapshot.synced}:location;
  const audit=auditLocation(target,all,profile.status==='fulfilled'?profile.value:null,inventory,
    voice.status==='fulfilled'?voice.value.hasVoiceOfMerchant===true:null,errors);
  const previous=await read<Audit>(u,auditKey(id));
  recordScore(audit,previous);
  await owned(u,id);
  await write(u,auditKey(id),audit);
  return audit;
}

const service='Business Profile Performance API';
export async function dailyReport(u:string,id:string,start:string,end:string):Promise<Report>{
  const range=period(start,end);
  if(range.length>90)throw Error('Permintaan metrik terlalu panjang. Muat ulang dashboard.');
  await owned(u,id);
  const url=dailyUrl(id,range.previousStart,end);
  const response=await get<Parameters<typeof parseDaily>[0]>(url,await accessToken(u),service);
  return {id,at:new Date().toISOString(),series:parseDaily(response,range.previousStart,end)};
}
export async function keywordReport(u:string,id:string,month:string,pageToken=''){
  if(!validDate(month+'-01')||month>previousMonth(monthKey())||pageToken.length>2048)
    throw Error('Pilih bulan yang sudah berakhir.');
  await owned(u,id);
  const [year,m]=month.split('-');
  const q=new URLSearchParams({pageSize:'50'});
  for(const bound of ['start_month','end_month']){
    q.set('monthlyRange.'+bound+'.year',year);
    q.set('monthlyRange.'+bound+'.month',String(Number(m)));
  }
  if(pageToken)q.set('pageToken',pageToken);
  const url='https://businessprofileperformance.googleapis.com/v1/'+id+'/searchkeywords/impressions/monthly?'+q;
  return parseTerms(await get<Parameters<typeof parseTerms>[0]>(url,await accessToken(u),service));
}

// Split the weekly run into small Worker invocations. No public scheduler endpoint.
export async function weeklyAudit(workspace:string,time:number){
  if(!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(workspace))return;
  const u='workspace:'+workspace,now=new Date(time);
  const slot=(now.getUTCHours()-1)*12+Math.floor(now.getUTCMinutes()/5);
  if(slot<0||slot>=36||now.getUTCDay()!==4)return;
  const all=(await locations(u)).sort((a,b)=>a.id.localeCompare(b.id));
  if(slot===0)await savedAudits(u);
  for(let i=slot;i<all.length;i+=36)await runAudit(u,all[i].id);
}

// Keep dates once for all seven series. Null and zero have different meanings.
type CacheRow=Omit<Snapshot,'series'> & {rows:Record<string,(number|null)[]>;account:string};
function pack(series:Series){
  const rows:CacheRow['rows']={};
  metrics.forEach((k,i)=>{
    for(const [day,value] of Object.entries(series[k]||{})){
      (rows[day]??=Array(metrics.length).fill(null))[i]=value;
    }
  });
  return rows;
}
function unpack(cache:CacheRow,start:string):Snapshot{
  const {rows,id,month,at,historyAt,error,keywords,keywordError}=cache;
  const series:Series={};
  for(const [day,values] of Object.entries(rows)){
    if(day<start)continue;
    values.forEach((value,i)=>{if(value!==null)(series[metrics[i]]??={})[day]=value;});
  }
  return {id,month,at,historyAt,error,keywords,keywordError,series};
}
const dayMs=86400000;
export async function performanceSnapshot(u:string,id:string,refresh:boolean):Promise<Snapshot>{
  const {location}=await owned(u,id);
  const key='performance:'+id;
  const now=new Date(),at=now.toISOString(),today=localDate(at),month=previousMonth(monthKey(now));
  // The longest selector spans 731 days and has an equally long comparison.
  const range=period(addDays(today,-730),today,now);
  const saved=await read<CacheRow>(u,key);
  if(saved&&now.getTime()-Date.parse(saved.historyAt)>=30*dayMs){
    await db().prepare('DELETE FROM settings WHERE id=?').bind(u+':'+key).run();
  }
  const prior=saved&&saved.account===location.account&&now.getTime()-Date.parse(saved.historyAt)<30*dayMs
    ?unpack(saved,range.previousStart):null;
  if(!refresh&&prior&&localDate(prior.at)===today&&now.getTime()-Date.parse(prior.at)<900000)return prior;
  const renew=!prior||!!prior.error||now.getTime()-Date.parse(prior.historyAt)>=7*dayMs;
  const token=await accessToken(u);
  const result:Snapshot={id,at,month,historyAt:renew?at:prior.historyAt,series:{}};
  const chunks=reportChunks(range);
  for(const [i,part] of chunks.entries()){
    const first=period(part.start,part.end,now).previousStart;
    if(i>0&&!renew){
      // Older days cannot overlap with this refresh, even after midnight.
      for(const k of metrics)for(const [d,n] of Object.entries(prior.series[k]||{})){
        if(d<=part.end)(result.series[k]??={})[d]=n;
      }
      break;
    }
    try{
      const response=await get<Parameters<typeof parseDaily>[0]>(dailyUrl(id,first,part.end),token,service);
      const values=parseDaily(response,first,part.end);
      if(!Object.keys(values).length&&i>0)break;
      for(const k of metrics)if(values[k])Object.assign(result.series[k]??={},values[k]);
    }catch(e){
      const error=(e as Error).message;
      if(i===0){
        if(!prior||/403|izin pengelola|Hubungkan ulang/.test(error))throw e;
        return {...prior,error:'Menampilkan data sebelumnya. '+error};
      }
      // Google may reject requests beyond the available history.
      if(!error.includes('(400)'))result.error='Riwayat belum lengkap. '+error;
      if(prior){
        result.historyAt=prior.historyAt;
        for(const k of metrics)for(const [d,n] of Object.entries(prior.series[k]||{})){
          if(d<=part.end)(result.series[k]??={})[d]=n;
        }
      }
      break;
    }
  }
  if(prior?.month===month&&prior.keywords&&!refresh&&!renew){
    result.keywords=prior.keywords;
  }else if(!result.error?.includes('Batas permintaan')){
    try{result.keywords=await keywordReport(u,id,month);}
    catch(e){result.keywordError=(e as Error).message;}
  }
  const current=await owned(u,id);
  if(current.location.account!==location.account)throw Error('Akun lokasi berubah. Muat ulang dashboard.');
  const {series,...metadata}=result;
  const row:CacheRow={...metadata,account:location.account,rows:pack(series)};
  await write(u,key,row);
  return result;
}
