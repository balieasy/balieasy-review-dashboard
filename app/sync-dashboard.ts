import type {Location} from './metrics';
import type {Snapshot} from './business-performance';

type Input={
  locations:Location[]; reviews:boolean; refresh:boolean;
  request:(path:string,body:Record<string,unknown>)=>Promise<unknown>;
  progress:(message:string)=>void;
  receive:(snapshot:Snapshot)=>void;
};

// One job per workspace, independent of the page, chart controls and location filter.
export async function syncDashboard({locations,reviews,refresh,request,progress,receive}:Input){
  const errors:string[]=[];
  let reviewed=0,reviewFailed=0,processed=0,performanceFailed=0,cursor=0,halt=false;
  const count=locations.length;
  function notify(){
    progress((reviews?'Review '+reviewed+'/'+count+' · ':'')+'Performa '+processed+'/'+count+' lokasi');
  }
  async function syncReviews(){
    if(!reviews)return;
    for(const l of locations){
      try{await request('sync',{id:l.id});}
      catch(e){reviewFailed++;errors.push(l.title+' — review gagal dimuat. '+(e as Error).message);}
      reviewed++;notify();
    }
  }
  async function syncPerformance(){
    while(cursor<count&&!halt){
      const l=locations[cursor++];
      let message='';
      try{
        const snapshot=await request('reports',{kind:'performance',id:l.id,refresh}) as Snapshot;
        if(snapshot.id!==l.id)throw Error('Lokasi dalam laporan berbeda.');
        receive(snapshot);
        message=snapshot.error||snapshot.keywordError||'';
      }catch(e){message=(e as Error).message;}
      if(message){
        performanceFailed++;
        errors.push(l.title+' — '+message);
        halt=halt||/batas permintaan|hubungkan ulang|sesi dashboard/i.test(message);
      }
      processed++;notify();
    }
  }
  notify();
  await Promise.all([syncReviews(),syncPerformance(),syncPerformance()]);
  if(processed<count)errors.push((count-processed)+' lokasi belum diperbarui.');
  return {reviewed:reviewed-reviewFailed,performance:processed-performanceFailed,errors};
}
