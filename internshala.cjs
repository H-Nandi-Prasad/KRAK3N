'use strict';
const {postedFromUrl}=require('./lib.js');
const {advertised,accepts,roleMatch,employment}=require('./filters.cjs');
const site='https://internshala.com';
const cache=new Map();
const active=new Map();
const agent='KrakenJobSearch/1.0 (+https://github.com/H-Nandi-Prasad/KRAK3N)';
const pathPattern=/^\/(?:job|internship)\/detail\/[a-zA-Z0-9%+_.~-]*\d{10}\/?$/;
const text=s=>String(s??'').replace(/<\s*(?:br|\/p|\/li)\b[^>]*>/gi,'\n').replace(/<[^>]{0,1000}>/g,' ')
  .replace(/&amp;/g,'&').replace(/&nbsp;|&#160;/g,' ').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'")
  .replace(/&#(?:8377|x20B9);/gi,'₹').replace(/[ \t]+/g,' ').replace(/\s*\n\s*/g,'\n').trim();
async function publicPage(path) {
  if(cache.get(path)?.until>Date.now())return cache.get(path).value;
  if(active.has(path))return active.get(path);
  const pending=(async()=>{
    const res=await fetch(site+path,{headers:{'User-Agent':agent},redirect:'error',signal:AbortSignal.timeout(7800)});
    if(!res.ok)throw Error('Search page unavailable');
    const value=await res.text();
    if(cache.size>=24)cache.delete(cache.keys().next().value);
    cache.set(path,{value,until:Date.now()+300000});
    return value;
  })();
  active.set(path,pending);
  try{return await pending;}finally{active.delete(path);}
}
function cards(html) {
  const result=[];
  for(const part of html.split(/\bid=["']individual_internship_\d+["']/i).slice(1,61)){
    const card=part.slice(0,14000);
    const ref=card.match(/\bdata-href=["']([^"']+)["']/i)?.[1];
    if(!pathPattern.test(ref))continue;
    const title=text(card.match(/<a[^>]*\bclass=["']job-title-href["'][^>]*>([\s\S]*?)<\/a>/i)?.[1]);
    const company=text(card.match(/<p[^>]*\bclass=["']company-name["'][^>]*>([\s\S]*?)<\/p>/i)?.[1]);
    if(!title||!company)continue;
    const location=text(card.match(/class=["'][^"']*\blocations\b[^"']*["'][^>]*>([\s\S]{0,1400}?)<\/(?:div|p)>/i)?.[1]);
    const pay=text(card.match(/<span[^>]*class=["'](?:stipend|mobile)["'][^>]*>([\s\S]{0,180}?)<\/span>/i)?.[1]);
    const skills=[...card.matchAll(/class=["']job_skill["']>([^<]+)/g)].map(x=>text(x[1])).join(', ');
    const excerpt=text(card.match(/class=["']about_job["'][\s\S]{0,300}?class=["']text["']>([\s\S]{0,600}?)<\/div>/)?.[1]);
    const experience=text(card.match(/ic-16-briefcase[^>]*><\/i>\s*<span>([^<]+)/)?.[1]);
    const url=site+ref;
    result.push({source:'internshala',title,company,location,pay,comp:advertised(pay),skills,excerpt,
      experience,ref,url,postedAt:postedFromUrl(url),kind:ref.startsWith('/internship/')?'Internship':'Job'});
  }
  return result;
}
function posting(html){
  for(const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
    let j;
    try{j=JSON.parse(m[1]);}catch{continue;}
    if(j?.['@type']!=='JobPosting')continue;
    const kind=String(j.employmentType||'').replaceAll('_',' ').toLowerCase();
    const jd=text(j.description).slice(0,30000);
    const deadline=/^\d{4}-\d\d-\d\d/.test(j.validThrough)?j.validThrough.slice(0,10):'';
    return {jd,kind,deadline,postedAt:Date.parse(j.datePosted)||null};
  }
  throw Error('No current posting details');
}
async function details(ref) {
  if(typeof ref!=='string'||!pathPattern.test(ref))throw Error('Invalid job path');
  return posting(await publicPage(ref));
}
async function listings(p,cityMatches) {
  const [page,start]=p.internCursor?p.internCursor.split(':').map(Number):[p.page,0];
  const sections=p.type==='any'?['jobs','internships']:p.type==='intern'?['internships']:['jobs'];
  const pages=await Promise.allSettled(sections.map(async section=>{
    const path='/'+section+'/keywords-'+encodeURIComponent(p.q.toLowerCase())+'/'+(page>1?'page-'+page+'/':'');
    const html=await publicPage(path);
    if(!html.includes('internship_list_container')&&!html.includes('individual_internship_')&&!/no (?:matching )?(?:jobs|internships)/i.test(html))
      throw Error('Listing format unavailable');
    const rows=cards(html).filter(j=>roleMatch(j.title,p.q)&&cityMatches(j.location,p.city));
    const more=html.includes('/page-'+(page+1)+'/');
    return {rows,more};
  }));
  const ok=pages.filter(r=>r.status==='fulfilled').map(r=>r.value);
  if(!ok.length)throw Error('Internshala unavailable');
  let rows=ok.flatMap(v=>v.rows);
  let note=ok.length<pages.length?'Some results unavailable':'';
  let more=ok.some(v=>v.more),cursor=more?(page+1)+':0':null,unknown=0;
  if(['full','part','contract'].includes(p.type)){
    // Search cards only distinguish jobs and internships. Confirm the schedule from posted metadata.
    const eligible=rows.filter(j=>accepts(j.comp,p.filter));
    if(!start&&p.filter)unknown=rows.filter(j=>!j.comp||j.comp.currency!==p.filter.currency).length;
    const shortlist=eligible.slice(start,start+6);
    if(eligible.length>start+6){
      more=true;
      cursor=page+':'+(start+6);
    }
    const verified=[];
    for(let offset=0;offset<shortlist.length;offset+=2) {
      const batch=await Promise.allSettled(shortlist.slice(offset,offset+2).map(async j=>{
        const d=await details(j.ref);
        if(employment(d.kind,j.title)===p.type)verified.push({...j,...d,excerpt:''});
      }));
      if(batch.every(v=>v.status==='rejected')){note='Could not verify job types for some listings';break;}
    }
    if(!note&&shortlist.length)note='Job type checked on posting pages';
    rows=verified;
  }
  return {rows,more,note,unknown,internCursor:cursor};
}
module.exports={listings,details,cards,posting};
