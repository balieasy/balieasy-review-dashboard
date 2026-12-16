import {addDays,calendarInterval,daysBetween,formatDay,intervalLabel,rangeLabel,validDate,type SeriesInterval} from './periods';
import {localDate} from './metrics';

export const metricNames={
  BUSINESS_IMPRESSIONS_MOBILE_MAPS:'Maps · ponsel',
  BUSINESS_IMPRESSIONS_DESKTOP_MAPS:'Maps · desktop',
  BUSINESS_IMPRESSIONS_MOBILE_SEARCH:'Search · ponsel',
  BUSINESS_IMPRESSIONS_DESKTOP_SEARCH:'Search · desktop',
  BUSINESS_DIRECTION_REQUESTS:'Permintaan rute',CALL_CLICKS:'Klik telepon',WEBSITE_CLICKS:'Klik situs',
};
export type Metric=keyof typeof metricNames;
export const metrics=Object.keys(metricNames) as Metric[];
export type Series=Partial<Record<Metric,Record<string,number>>>;
export type Report={id:string;series:Series;at:string;error?:string};
export type SearchTerm={term:string;value:number;limited:boolean};
export type KeywordPage={terms:SearchTerm[];next:string};
export const groups={
  maps:metrics.slice(0,2),search:metrics.slice(2,4),routes:[metrics[4]],calls:[metrics[5]],web:[metrics[6]]
};
export type Group=keyof typeof groups;
export const titles:Record<Group,string>={maps:'Tayangan Maps',search:'Tayangan Search',routes:'Permintaan rute',calls:'Klik telepon',web:'Klik situs'};
export const groupKeys=Object.keys(groups) as Group[];
export function period(start:string,end:string,now=new Date()){
  if(!validDate(start)||!validDate(end)||end<start||end>localDate(now.toISOString())||daysBetween(start,end)>731)
    throw Error('Pilih rentang 1–731 hari hingga hari ini.');
  const length=daysBetween(start,end);
  const previousStart=addDays(start,-length);
  return {start,end,previousStart,previousEnd:addDays(start,-1),length};
}
export function dailyUrl(id:string,start:string,end:string){
  const params=new URLSearchParams();
  metrics.forEach(metric=>params.append('dailyMetrics',metric));
  for(const [key,date] of [['start_date',start],['end_date',end]]){
    date.split('-').forEach((s,i)=>params.set('dailyRange.'+key+'.'+['year','month','day'][i],String(Number(s))));
  }
  return 'https://businessprofileperformance.googleapis.com/v1/'+id+':fetchMultiDailyMetricsTimeSeries?'+params;
}
type Dated={date?:{year:number;month:number;day:number};value?:string};
type Payload={multiDailyMetricTimeSeries?:{dailyMetricTimeSeries?:{dailyMetric:Metric;timeSeries?:{datedValues?:Dated[]}}[]}[]};
function count(value:unknown){
  const n=Number(value);
  if(!/^\d+$/.test(String(value))||!Number.isSafeInteger(n))throw Error('Nilai metrik Google tidak valid.');
  return n;
}
export function parseDaily(response:Payload,start:string,end:string):Series{
  const series:Series={};
  for(const group of response.multiDailyMetricTimeSeries||[]){
    for(const {dailyMetric:key,timeSeries} of group.dailyMetricTimeSeries||[]){
      if(!metrics.includes(key))continue;
      for(const point of timeSeries?.datedValues||[]){
        const d=point.date;
        if(!d)continue;
        const day=[d.year,String(d.month).padStart(2,'0'),String(d.day).padStart(2,'0')].join('-');
        if(day<start||day>end||!validDate(day))continue;
        // Google omits the value for zero, but a missing date is unknown.
        (series[key]??={})[day]=point.value===undefined?0:count(point.value);
      }
    }
  }
  return series;
}
type Keywords={searchKeywordsCounts?:{searchKeyword:string;insightsValue?:{value?:string;threshold?:string}}[];nextPageToken?:string};
export function parseTerms(body:Keywords):KeywordPage{
  const terms:SearchTerm[]=[];
  for(const row of body.searchKeywordsCounts||[]){
    const v=row.insightsValue;
    if(!row.searchKeyword||!v||(v.value===undefined&&v.threshold===undefined))continue;
    terms.push({term:row.searchKeyword,value:count(v.value??v.threshold),limited:v.value===undefined});
  }
  return {terms,next:body.nextPageToken||''};
}
export function datesFor(range:ReturnType<typeof period>){
  const dates=(start:string)=>Array.from({length:range.length},(_,i)=>addDays(start,i));
  return {current:dates(range.start),previous:dates(range.previousStart)};
}
export function totals(reports:Report[],range:ReturnType<typeof period>,key:Group,dates=datesFor(range)){
  const keys=groups[key];
  function window(labels:string[]){
    const days=labels.map(day=>{
      let sum=0,available=0;
      for(const r of reports)for(const k of keys){
        const n=r.series[k]?.[day];
        if(n!==undefined){sum+=n;available++;}
      }
      return {day,value:available?sum:null,available,complete:available>0&&available===keys.length*reports.length};
    });
    const available=days.reduce((s,x)=>s+x.available,0);
    return {days,value:available?days.reduce((s,x)=>s+(x.value??0),0):null,
      complete:available>0&&available===range.length*keys.length*reports.length};
  }
  const current=window(dates.current),previous=window(dates.previous);
  const delta=current.complete&&previous.complete&&previous.value?100*(current.value!-previous.value)/previous.value:null;
  return {...current,previous:previous.value,previousComplete:previous.complete,delta};
}

export function highlights(rows:{title:string;stats:ReturnType<typeof totals>}[]){
  const changes=rows.flatMap(({title,stats})=>{
    if(!stats.complete||!stats.previousComplete||stats.value===null||stats.previous===null)return [];
    return [{title,change:stats.value-stats.previous,from:stats.previous,to:stats.value}];
  }).sort((a,b)=>b.change-a.change||a.title.localeCompare(b.title,'id'));
  const up=changes[0],down=changes.at(-1);
  return {count:changes.length,up:up?.change>0?up:null,down:down&&down.change<0?down:null};
}

export type PerformanceInterval=SeriesInterval|'year';
export const intervals:Record<PerformanceInterval,{label:string;unit:string}>={
  day:{label:'Harian',unit:'hari'},week:{label:'Mingguan',unit:'minggu'},
  month:{label:'Bulanan',unit:'bulan'},quarter:{label:'Kuartalan',unit:'kuartal'},year:{label:'Tahunan',unit:'tahun'}
};

type Bar={start:string;end:string;label:string;value:number|null;partial:boolean;complete:boolean};
export function intervalBounds(day:string,interval:PerformanceInterval){
  const year=day.slice(0,4);
  return interval==='year'?{start:year+'-01-01',end:year+'-12-31'}:calendarInterval(day,interval);
}
export function chartBars(days:ReturnType<typeof totals>['days'],interval:PerformanceInterval){
  const bars:Bar[]=[];
  let until='',first='';
  for(const point of days){
    const day=point.day,year=day.slice(0,4);
    if(day>until){
      const bounds=intervalBounds(day,interval);
      first=bounds.start;
      until=bounds.end;
      const label=interval==='year'?year:interval==='week'?'Pekan '+formatDay(first):intervalLabel(day,interval);
      bars.push({label,start:day,end:day,value:null,partial:false,complete:true});
    }
    const bar=bars[bars.length-1];
    bar.end=day;
    bar.partial=bar.start!==first||day!==until;
    bar.complete=bar.complete&&point.complete;
    if(point.value!==null)bar.value=(bar.value??0)+point.value;
  }
  return bars.map(b=>({...b,dates:rangeLabel(b.start,b.end)}));
}

// Each request returns the selected days plus the same number of preceding days.
// Walk backwards over the entire comparison window without overlap.
export function reportChunks(range:ReturnType<typeof period>){
  const chunks=[];
  let end=range.end;
  for(let left=range.length;left>0;left-=90){
    const n=Math.min(90,left);
    chunks.push({start:addDays(end,1-n),end});
    end=addDays(end,-2*n);
  }
  return chunks;
}

export async function loadSeries(id:string,range:ReturnType<typeof period>,
  fetchPart:(dates:{start:string;end:string})=>Promise<Report>,cancelled:()=>boolean){
  const result:Report={id,series:{},at:''};
  for(const dates of reportChunks(range)){
    if(cancelled())break;
    try{
      const part=await fetchPart(dates);
      if(!result.at)result.at=part.at;
      for(const metric of metrics){
        const data=part.series[metric];
        if(data)Object.assign(result.series[metric]??={},data);
      }
    }catch(error){
      if(!result.at)throw error;
      result.error='Data periode lama tidak lengkap. '+(error as Error).message;
      break;
    }
  }
  return result;
}
