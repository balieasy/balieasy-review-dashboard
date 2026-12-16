import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';

const db=new DatabaseSync(':memory:');
db.exec(readFileSync('drizzle/0000_open_loki.sql','utf8').replaceAll('--> statement-breakpoint',''));
const DB={
  prepare(sql){
    const q=db.prepare(sql);let args=[];
    return {bind(...v){args=v;return this;},async first(){return q.get(...args)||null;},
      async all(){return {results:q.all(...args)};},async run(){return q.run(...args);}};
  },
  async batch(queries){return Promise.all(queries.map(q=>q.run()));}
};
const u='workspace:test',id='locations/1',now=new Date().toISOString();
globalThis.testEnv={DB,DATA_ENCRYPTION_KEY:Buffer.alloc(32,5).toString('base64'),GOOGLE_LOGIN_CLIENT_ID:'test',GOOGLE_LOGIN_CLIENT_SECRET:'fake'};
globalThis.identity={userId:u};
await build({stdin:{contents:`
  export * from './app/reports-server';
  export * from './app/business-performance';
  export * from './app/sync-dashboard';
  export * from './app/performance-locations';
  export * from './app/profile-audit';
  export {write,seal,read,disconnect} from './app/server';
  export {GET,POST} from './app/api/reports/route';
`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',outfile:'.sites-runtime/tests/reports.mjs',
plugins:[{name:'mock',setup(b){
  b.onResolve({filter:/^(cloudflare:workers|.*chatgpt-auth)$/},a=>({path:a.path,namespace:'test'}));
  b.onLoad({filter:/.*/,namespace:'test'},a=>({contents:a.path==='cloudflare:workers'?'export const env=globalThis.testEnv;':'export async function getChatGPTUser(){return globalThis.identity;}'}));
}}]});
const s=await import('../.sites-runtime/tests/reports.mjs');
const l={id,account:'accounts/1',address:'Example Street 1',title:'Demo',reviews:[],total:0,rating:0};
const snap={...l,synced:now,total:1,rating:5,reviews:[{rating:5,comment:'Good',created:now,replied:true}]};
await s.write(u,'locations',[l]);
await s.write(u,'token',{accessToken:'test',refreshToken:'test',expires:Date.now()+3600000});
db.prepare('INSERT INTO snapshots(id,user,value,updated) VALUES(?,?,?,?)').run(u+':'+id,u,await s.seal(snap),Date.now());
const info={
  title:l.title,storefrontAddress:{addressLines:[l.address]},phoneNumbers:{primaryPhone:'demo'},
  categories:{primaryCategory:{displayName:'example'}},regularHours:{periods:[{}]},
  websiteUri:'https://example.org/?utm_source=g&utm_medium=o&utm_campaign=c',
  profile:{description:'demo'},serviceItems:[{}]
};
const start='2024-03-01',end='2024-03-01',range=s.period(start,end);
assert.equal(range.previousStart,'2024-02-29');
assert.throws(()=>s.period('2024-02-30',end));
assert.throws(()=>s.period('2022-01-01',end));
const twoYears=s.period('2023-01-01','2024-12-31');
assert.equal(twoYears.length,731);
const days=s.datesFor(twoYears).current.map(day=>({day,value:1,complete:true,available:1}));
for(const interval of Object.keys(s.intervals)){
  const bars=s.chartBars(days,interval);
  assert.equal(bars.reduce((n,b)=>n+b.value,0),731);
  assert.equal(bars[0].start,'2023-01-01');
  assert.equal(bars.at(-1).end,'2024-12-31');
}
assert.deepEqual(s.chartBars(days,'year').map(b=>[b.label,b.value,b.partial]),[['2023',365,false],['2024',366,false]]);
assert.equal(s.chartBars(days,'month')[13].value,29);
assert.equal(s.chartBars(days,'quarter')[4].label,'Q1 2024');
assert.equal(s.chartBars(days,'quarter')[4].value,91);
const weeks=s.chartBars(days.slice(0,10),'week');
assert.deepEqual(weeks.map(b=>[b.value,b.partial]),[[1,true],[7,false],[2,true]]);
const partialDays=[{...days[0],value:null,complete:false},{...days[1],value:0},{...days[2],value:3}];
assert.equal(s.chartBars(partialDays,'month')[0].complete,false);
assert.equal(s.chartBars(partialDays,'month')[0].value,3);
assert.deepEqual(s.chartBars(partialDays,'day').map(x=>x.value),[null,0,3]);
for(const length of [1,90,91,180,365,366,731]){
  const r=s.period(days[0].day,days[length-1].day);
  const chunks=s.reportChunks(r);
  assert.equal(chunks.length,Math.ceil(length/90));
  const combined=chunks.reverse().flatMap(c=>{
    const p=s.period(c.start,c.end),dates=s.datesFor(p);
    assert.ok(p.length<=90);
    return [...dates.previous,...dates.current];
  });
  assert.deepEqual(combined,[...s.datesFor(r).previous,...s.datesFor(r).current]);
}
assert.throws(()=>s.period(start,'2099-01-01'));
const daily={multiDailyMetricTimeSeries:[{dailyMetricTimeSeries:s.metrics.map((dailyMetric,i)=>({dailyMetric,timeSeries:{datedValues:[
  {date:{year:2024,month:2,day:29},value:'10'},{date:{year:2024,month:3,day:1},value:i===5?undefined:'15'}
]}}))}]};
let voiceStatus=200,performanceStatus=200;
const calls=[];
globalThis.fetch=async(input,init)=>{
  assert.equal(init.redirect,'manual');
  assert.equal(init.method||'GET','GET');
  const url=new URL(input),p=url.pathname;
  calls.push(url);
  if(p.endsWith('/VoiceOfMerchantState'))return Response.json({hasVoiceOfMerchant:true},{status:voiceStatus});
  if(p.endsWith('/media'))return Response.json({mediaItems:[{mediaFormat:'PHOTO',createTime:now},{mediaFormat:'VIDEO',createTime:now}]});
  if(p.endsWith('/localPosts'))return Response.json({localPosts:[{state:'LIVE',createTime:now}]});
  if(p.endsWith('/monthly'))return Response.json({searchKeywordsCounts:[
    {searchKeyword:'first',insightsValue:{value:'17'}},{searchKeyword:'small',insightsValue:{threshold:'15'}}
  ],nextPageToken:'more'});
  if(p.endsWith(':fetchMultiDailyMetricsTimeSeries'))return Response.json(daily,{status:performanceStatus});
  assert.equal(p,'/v1/'+id);
  return Response.json(info);
};
const post=(body,origin='https://example.org')=>s.POST(new Request('https://example.org/api/reports',{method:'POST',headers:{origin},body:JSON.stringify(body)}));
assert.equal((await post({kind:'audit',id},'https://untrusted.invalid')).status,400);
assert.equal((await post({kind:'audit',id:'locations/2'})).status,400);
globalThis.identity=null;
assert.equal((await s.GET()).status,400);
globalThis.identity={userId:u};
await s.weeklyAudit('test',Date.parse('2024-03-01T01:00:00Z'));
await s.weeklyAudit('test',Date.parse('2024-02-29T01:05:00Z'));
assert.equal(calls.length,0);
await s.weeklyAudit('test',Date.parse('2024-02-29T01:00:00Z'));
assert.equal(calls.length,4);
const [full]=await (await s.GET()).json();
assert.equal(full.score,100,JSON.stringify(full.errors));
assert.equal(full.checks.length,16);
assert.equal(full.history.length,1);
assert.equal((await s.savedAudits('workspace:other')).length,0);
assert.ok(!db.prepare('SELECT value FROM settings WHERE id=?').get(u+':profile-audit:'+id).value.includes('Demo'));
// A manual audit must leave the other location and its stored history untouched.
const other={...l,id:'locations/2',title:'Second branch',address:'Other Street 2'};
const otherReport={...full,id:other.id,at:new Date(Date.now()-3600000).toISOString()};
await s.write(u,'locations',[l,other]);
await s.write(u,'profile-audit:'+other.id,otherReport);
const beforeSingle=calls.length;
const again=await (await post({kind:'audit',id})).json();
assert.equal(again.id,id);
assert.equal(calls.length-beforeSingle,4);
assert.ok(calls.slice(beforeSingle).every(url=>url.pathname.split('/locations/')[1]?.split('/')[0]==='1'));
assert.deepEqual(await s.read(u,'profile-audit:'+other.id),otherReport);
assert.equal((await s.savedAudits(u)).length,2);
await s.write(u,'locations',[l]);
assert.equal((await s.savedAudits(u)).length,1);
console.log('PASS manual audit contacts only the requested branch and preserves other reports');
assert.equal(again.history.length,1);
voiceStatus=403;
const partial=await s.runAudit(u,id);
assert.equal(partial.score,null);
assert.equal(partial.coverage,95);
assert.equal(partial.history.length,1);
assert.match(partial.errors[0],/Verifications API/);
const stale=s.auditLocation({...snap,synced:'2020-01-01'},[l,{...l,id:'locations/3'}],{...info,websiteUri:'https://example.org'},{
  media:[],posts:[{state:'REJECTED',createTime:now}],errors:{}
},true,[]);
assert.equal(stale.coverage,85);
assert.equal(stale.score,null);
assert.ok(stale.alerts.some(x=>x.includes('pin')));
assert.equal(stale.checks.find(x=>x.title.includes('UTM')).pass,false);
assert.equal(stale.checks.find(x=>x.title.includes('LIVE')).pass,false);
assert.equal(s.recordScore(stale,{history:[{day:'2020-01-01',score:100}]}).history.length,0);
assert.equal((await post({kind:'daily',id,start:twoYears.start,end:twoYears.end})).status,400);
const report=await (await post({kind:'daily',id,start,end})).json();
assert.deepEqual(calls.at(-1).searchParams.getAll('dailyMetrics'),s.metrics);
assert.equal(calls.at(-1).searchParams.get('dailyRange.start_date.day'),'29');
assert.equal(s.totals([report],range,'maps').delta,50);
assert.equal(s.totals([report],range,'calls').value,0);
assert.equal(s.totals([report,{series:{}}],range,'web').delta,null);
assert.equal(s.totals([{series:{}}],range,'web').value,null);
const changes=s.highlights(['maps','calls','web'].map((key,i)=>({title:key,stats:s.totals(i===2?[]:[report],range,key)})));
assert.equal(changes.count,2);
assert.equal(changes.up.change,10);
assert.equal(changes.down.change,-10);
const page=await s.keywordReport(u,id,'2024-03','a+b');
assert.equal(calls.at(-1).searchParams.get('pageToken'),'a+b');
assert.equal(calls.at(-1).searchParams.get('monthlyRange.start_month.month'),'3');
assert.deepEqual(page.terms.map(t=>t.limited),[false,true]);
assert.equal(page.next,'more');
await assert.rejects(s.keywordReport(u,id,'2099-09'));
const sampleLocations=[{id:'a',title:'eSIM Canggu',address:'Kayutulang No. 36'},{id:'b',title:'Visa Canggu',address:'Batu Bolong'},{id:'c',title:'eSIM Ubud',address:'Hanoman'}];
assert.deepEqual(s.matchingLocations(sampleLocations,'CANGGU esim').map(x=>x.id),['a']);
assert.deepEqual(s.matchingLocations(sampleLocations,'no 36').map(x=>x.id),['a']);
let ids=s.toggleLocations([],s.matchingLocations(sampleLocations,'canggu'),true);
ids=s.toggleLocations(ids,s.matchingLocations(sampleLocations,'esim'),true);
assert.deepEqual(ids,['a','b','c']);
ids=s.toggleLocations(ids,s.matchingLocations(sampleLocations,'visa'),false);
assert.deepEqual(s.filterLocations(sampleLocations,ids).map(x=>x.id),['a','c']);
assert.equal(s.filterLocations(sampleLocations,[]).length,3);
const fetched=[],results=[];
const run=await s.syncDashboard({locations:sampleLocations,reviews:true,refresh:true,
  progress:()=>{},receive:r=>results.push(r.id),request:async (path,body)=>{
    fetched.push(path+body.id);
    if(path==='sync'&&body.id==='a')throw Error('offline');
    return {id:body.id};
  }});
assert.deepEqual(fetched.sort(),['reportsa','reportsb','reportsc','synca','syncb','syncc']);
assert.deepEqual(results.sort(),['a','b','c']);
assert.equal(run.reviewed,2);
assert.equal(run.performance,3);
assert.equal((await post({kind:'performance',id:'locations/99',refresh:false})).status,400);
const regularFetch=globalThis.fetch;
let requests=0;
globalThis.fetch=async(url,init)=>{
  if(!url.includes('fetchMultiDaily'))return regularFetch(url,init);
  requests++;
  const q=new URL(url).searchParams;
  const date=Object.fromEntries(['year','month','day'].map(k=>[k,Number(q.get('dailyRange.end_date.'+k))]));
  return Response.json({multiDailyMetricTimeSeries:[{dailyMetricTimeSeries:[
    {dailyMetric:'CALL_CLICKS',timeSeries:{datedValues:[{date,value:'0'}]}},
    {dailyMetric:'WEBSITE_CLICKS',timeSeries:{datedValues:[{date,value:'3'}]}}
  ]}]});
};
const cached=await (await post({kind:'performance',id,refresh:false})).json();
assert.equal(requests,9);
assert.equal(cached.keywords.terms[0].term,'first');
assert.equal(Object.keys(cached.series.CALL_CLICKS).length,9);
assert.equal(Object.values(cached.series.CALL_CLICKS)[0],0);
assert.ok(!db.prepare('SELECT value FROM settings WHERE id=?').get(u+':performance:'+id).value.includes('first'));
assert.deepEqual(await (await post({kind:'performance',id,refresh:false})).json(),cached);
assert.equal(requests,9);
const refreshed=await s.performanceSnapshot(u,id,true);
assert.equal(requests,10);
assert.deepEqual(refreshed.series,cached.series);
await assert.rejects(s.performanceSnapshot('workspace:other',id,true));
assert.equal(requests,10);
globalThis.fetch=regularFetch;
performanceStatus=429;
const fallback=await s.performanceSnapshot(u,id,true);
assert.match(fallback.error,/Batas permintaan/);
assert.deepEqual(fallback.series,cached.series);
console.log('PASS unified sync, search, multi-select, encrypted performance cache and fallback');
await assert.rejects(s.dailyReport(u,id,start,end),/Batas permintaan/);
await s.write(u,'profile-audit:'+id,{...full,at:'2020-01-01T00:00:00Z'});
assert.deepEqual(await s.savedAudits(u),[]);
assert.equal(await s.read(u,'profile-audit:'+id),null);
await s.write(u,'profile-audit:'+id,full);
await s.write(u,'token',null);
await s.disconnect(u);
assert.equal(await s.read(u,'performance:'+id),null);
assert.equal(await s.read(u,'profile-audit:'+id),null);
db.close();
console.log('PASS reports: audit, schedule, visibility, history, partial data, daily metrics, keywords and cleanup');
