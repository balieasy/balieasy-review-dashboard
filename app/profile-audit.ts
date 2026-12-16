import { localDate, type Location } from './metrics';
import { daysBetween, formatDay } from './periods';
import type { ContentInventory } from './content-performance-model';
import { insightClassification } from './review-insights';

export type BusinessInfo = {
  title?: string; storefrontAddress?: {addressLines?:string[]}; websiteUri?:string;
  phoneNumbers?:{primaryPhone?:string}; profile?:{description?:string};
  categories?:{primaryCategory?:{displayName?:string; name?:string}};
  serviceItems?:unknown[]; regularHours?:{periods?:unknown[]}; specialHours?:{specialHourPeriods?:unknown[]};
  metadata?:{duplicateLocation?:string;hasGoogleUpdated?:boolean};
  openInfo?:{status?:string};
};
export type Action = 'media'|'posts'|'reviews'|'maps';
export type Check = {
  group:string; title:string; points:number; pass:boolean|null; detail:string; action:Action;
};
export type Audit = {
  id:string; at:string; checks:Check[]; alerts:string[]; errors:string[];
  score:number|null; coverage:number; history:{day:string;score:number}[];
};
export const level = (score:number|null)=>score===null?'Data parsial':score>=85?'Optimal':score>=65?'Perlu optimasi':'Prioritas';
export const age = (date:string,now:Date)=>daysBetween(localDate(date),localDate(now.toISOString()))-1;

function neighbors(location:Location, all:Location[]){
  const normalize=(s:string)=>s.toLowerCase().replace(/\b(jalan|jl)\b/g,'').replace(/[^a-z0-9]/g,'');
  const address=normalize(location.address);
  return all.filter(other=>{
    if(other.id===location.id)return false;
    if(address.length>=8 && normalize(other.address)===address)return true;
    const a=location.mapPoint,b=other.mapPoint;
    return a&&b&&Math.hypot(a.latitude-b.latitude,(a.longitude-b.longitude)*Math.cos(a.latitude*Math.PI/180))*111320<30;
  }).map(l=>l.title);
}

export function auditLocation(l:Location, all:Location[], info:BusinessInfo|null, inventory:ContentInventory|null,
  voice:boolean|null, issues:string[], now=new Date()):Audit {
  const checks:Check[]=[], alerts:string[]=[], errors=[...issues];
  function check(group:string,title:string,points:number,pass:boolean|null,detail:string,action:Action='maps'){
    checks.push({group,title,points,pass,detail:pass===null?'Data belum tersedia.':detail,action});
  }
  const contact='Informasi bisnis', category='Kategori & layanan', hours='Lokasi & operasional';
  const known=(v:unknown)=>info===null?null:Boolean(v);
  const address=info?.storefrontAddress?.addressLines?.join(', ');
  const phone=info?.phoneNumbers?.primaryPhone, site=info?.websiteUri;
  const primary=info?.categories?.primaryCategory;
  check(contact,'Nama bisnis',4,known(info?.title?.trim()),info?.title||'Lengkapi nama sesuai papan toko.');
  check(contact,'Alamat toko',6,known(address?.trim()),address||'Periksa alamat jika menerima kunjungan.');
  check(contact,'Deskripsi',5,known(info?.profile?.description?.trim()),info?.profile?.description?'Deskripsi tersedia.':'Jelaskan produk dan layanan cabang.');
  check(contact,'Telepon utama',5,known(phone),phone?'Nomor terdaftar.':'Tambahkan nomor aktif cabang.');
  check(category,'Kategori utama',10,known(primary?.name||primary?.displayName),primary?.displayName||primary?.name||'Pilih kategori sesuai kegiatan utama.');
  check(category,'Daftar layanan',5,known(info?.serviceItems?.length),info?.serviceItems?.length?info.serviceItems.length+' layanan':'Periksa layanan yang dapat ditambahkan untuk kategori ini.');
  check(hours,'Jam reguler',10,known(info?.regularHours?.periods?.length),info?.regularHours?.periods?.length?'Jadwal tersedia.':'Isi jam buka dan tutup.');
  check(hours,'Kendali profil Google',5,voice,voice?'Google mengonfirmasi akses pengelolaan.':'Periksa verifikasi dan status profil di Google.');
  if(info&&!info.specialHours?.specialHourPeriods?.length)alerts.push('Konfirmasi jam khusus sebelum libur atau upacara adat.');
  if(info?.metadata?.duplicateLocation) alerts.push('Google menandai kemungkinan duplikat. Periksa di Google.');
  if(info?.metadata?.hasGoogleUpdated) alerts.push('Tinjau pembaruan informasi dari Google.');
  if(info?.openInfo?.status?.startsWith('CLOSED'))alerts.push('Google mencatat lokasi tutup. Konfirmasi status toko.');
  const nearby=neighbors(l,all);
  if(nearby.length)alerts.push('Alamat sama atau pin berdekatan dengan '+nearby.join(', ')+'. Pastikan identitas toko berbeda.');
  const media=inventory&&!inventory.errors.media?inventory.media:null;
  const posts=inventory&&!inventory.errors.posts?inventory.posts.filter(p=>p.state==='LIVE'):null;
  function activity(title:string,dates:(string|undefined)[]|undefined,points:number,target:number,action:Action){
    const valid=dates?.filter((s):s is string=>!!s&&Date.parse(s)>0&&Date.parse(s)<=now.getTime())
      .map(d=>localDate(d)).sort().at(-1);
    const days=valid?daysBetween(valid,localDate(now.toISOString()))-1:null;
    const pass=!dates?null:!dates.length?false:days===null?null:days<target;
    check(action==='posts'?'Postingan':'Foto & video',title,points,pass,
      (valid?formatDay(valid)+' · '+days+' hari lalu':'Belum ada')+' · target '+target+' hari',action);
  }
  activity('Foto terakhir',media?.filter(m=>m.mediaFormat==='PHOTO').map(m=>m.createTime),10,14,'media');
  activity('Video terakhir',media?.filter(m=>m.mediaFormat==='VIDEO').map(m=>m.createTime),5,30,'media');
  activity('Postingan LIVE terakhir',posts?.map(p=>Date.parse(p.updateTime||'')>Date.parse(p.createTime||'')?p.updateTime:p.createTime||p.updateTime),10,14,'posts');
  const recent=l.reviews.filter(r=>{const days=age(r.created,now);return days>=0&&days<30;});
  const pending=l.reviews.filter(r=>!r.replied).length;
  const reliable=!!l.synced&&Date.parse(l.synced)>=now.getTime()-7*86400000&&l.coverage?.matches!==false&&l.reviews.length===l.total;
  if(!reliable)errors.push('Review belum lengkap atau lebih dari 7 hari. Sinkronkan review lalu jalankan ulang audit.');
  const reputation='Review & reputasi';
  check(reputation,'Rating minimal 4,5',5,reliable?l.total>0&&l.rating>=4.5:null,l.total?l.rating.toLocaleString('id-ID')+' / 5':'Belum ada review.','reviews');
  check(reputation,'Review 30 hari terakhir',5,reliable?recent.length>0:null,recent.length+' review baru','reviews');
  check(reputation,'Balasan review',5,reliable?pending===0:null,pending?pending+' belum dibalas':'Tidak ada antrean.','reviews');
  const complaints=recent.filter(r=>insightClassification(r).polarity==='concern');
  if(complaints.length)alerts.push(complaints.length+' review perlu ditinjau dalam 30 hari terakhir berdasarkan rating atau kata kunci.');
  let website:URL|undefined;
  try{if(site)website=new URL(site);}catch{ /* Invalid website is a finding. */ }
  const secure=website?.protocol==='https:'&&!website.username&&!website.password;
  check('Konversi','Website HTTPS',7,known(secure),secure?website!.hostname:'Periksa link HTTPS cabang.');
  const tagged=secure&&['utm_source','utm_medium','utm_campaign'].every(k=>website!.searchParams.get(k)?.trim());
  check('Konversi','Pelacakan UTM',3,known(tagged),tagged?'Parameter kampanye tersedia.':'Pertimbangkan tautan UTM khusus cabang.');
  const coverage=checks.reduce((sum,c)=>sum+(c.pass===null?0:c.points),0);
  const earned=checks.reduce((sum,c)=>sum+(c.pass?c.points:0),0);
  return {id:l.id,at:now.toISOString(),checks,alerts,errors,coverage,score:coverage===100?earned:null,history:[]};
}

export function recordScore(result:Audit,prior?:Audit|null){
  const day=localDate(result.at);
  result.history=(prior?.history||[]).filter(h=>daysBetween(h.day,day)<=30&&h.day<=day);
  if(result.score!==null)result.history=[...result.history.filter(h=>h.day!==day),{day,score:result.score}];
  return result;
}
