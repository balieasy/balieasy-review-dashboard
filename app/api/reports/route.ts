import {endpoint,json,sameOrigin,user} from '../../server';
import {performanceSnapshot,dailyReport,keywordReport,runAudit,savedAudits} from '../../reports-server';
import {z} from 'zod';

const base=z.object({id:z.string().min(1).max(200)});
const input=z.discriminatedUnion('kind',[
  base.extend({kind:z.literal('audit')}),
  base.extend({kind:z.literal('performance'),refresh:z.boolean()}),
  base.extend({kind:z.literal('daily'),start:z.string().length(10),end:z.string().length(10)}),
  base.extend({kind:z.literal('keywords'),month:z.string().length(7),pageToken:z.string().max(2048).optional()}),
]);
export const dynamic='force-dynamic';
export async function GET(){
  return endpoint(async()=>json(await savedAudits(await user())));
}
export async function POST(request:Request){
  return endpoint(async()=>{
    sameOrigin(request);
    const u=await user();
    const body=await request.text();
    if(body.length>4096)throw Error('Permintaan terlalu besar.');
    const parsed=input.safeParse(JSON.parse(body));
    if(!parsed.success)throw Error('Parameter laporan tidak valid.');
    const args=parsed.data;
    switch(args.kind){
      case 'audit':return json(await runAudit(u,args.id));
      case 'performance':return json(await performanceSnapshot(u,args.id,args.refresh));
      case 'daily':return json(await dailyReport(u,args.id,args.start,args.end));
      case 'keywords':return json(await keywordReport(u,args.id,args.month,args.pageToken));
    }
  });
}
