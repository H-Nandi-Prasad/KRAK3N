'use strict';
const {sourceById,isPosting,parseTitle,postedFromUrl,canon}=require('./lib.js');
const https = value => {
  try { const u=new URL(value);return u.protocol==='https:' && !u.username && !u.password ? u.href : ''; }
  catch {return '';}
};
const plain = (value,n=30000) => String(value??'').slice(0,150000)
  .replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/<\s*(?:br|\/p|\/li|\/div|\/h\d)\b[^>]*>/gi,'\n')
  .replace(/<li\b[^>]*>/gi,'• ').replace(/<[^>]{0,1000}>/g,' ')
  .replace(/&nbsp;/gi,' ').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&amp;/gi,'&')
  .replace(/[ \t]+/g,' ').replace(/ *\n */g,'\n').replace(/\n{3,}/g,'\n\n').trim().slice(0,n);
const timestamp = x => Date.parse(x)||null;
const clean = s => String(s||'').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}+#]+/gu,' ').trim();
const intern = /\b(interns?|internship|apprentice|apprenticeship)\b/i;
const entry = /\b(new grad(?:uate)?|graduate|junior|trainee|fresher|entry[- ]level|associate|campus|early career|[a-z]+ I)\b/i;
function matches(title,q,type) {
  if (type==='intern' && !intern.test(title)) return false;
  if (type==='fresher' && (!entry.test(title)||intern.test(title))) return false;
  const words=clean(q).split(' ').filter(w=>w&&!/^(intern|internship|fresher|entry|level|jobs?|and|or|in|for|the|of)$/.test(w));
  return words.every(word=>clean(title).split(' ').some(t=>t===word || (word.length>3 && t.startsWith(word))));
}
const employers=['rubrik','stripe','mongodb','okta','groww','twilio','zscaler','databricks','netskope','celonis','samsara'];
const cities=/\b(india|bengaluru|bangalore|mumbai|delhi|pune|chennai|gurgaon|gurugram|hyderabad|noida|kolkata|ahmedabad|kochi|indore|jaipur|chandigarh|coimbatore)\b/i;
const alias=s=>clean(s).replace(/bengaluru/g,'bangalore').replace(/gurugram/g,'gurgaon');
const api='https://mcp.youth4work.com/api/v1/public/tools/';
const gh='https://boards-api.greenhouse.io/v1/boards/';
const cache=new Map();
async function json(url,options={},ttl=0) {
  const cached=cache.get(url);
  if (ttl && cached?.until>Date.now()) return cached.data;
  const response=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(10500)});
  if(!response.ok) throw Error('Provider HTTP '+response.status);
  const data=await response.json();
  if(data.error) throw Error('Provider error');
  if(ttl){
    if(cache.size>=50)cache.delete(cache.keys().next().value);
    cache.set(url,{until:Date.now()+ttl,data});
  }
  return data;
}
const post=(op,args)=>json(api+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args)});
async function india(p) {
  const data=await post('search_jobs',{query:p.q,page:p.page,...(p.city&&{city:p.city}),...(p.type==='intern'&&{type:'internship'})});
  const rows=data.results.filter(j=>p.type!=='fresher'||(!intern.test(j.title)&&(/^0\b/.test(j.experienceYears)||entry.test(j.title)))).map(j=>({
    source:'youth',ref:String(j.id),title:j.title,company:j.company,location:j.city,kind:j.type,
    pay:j.salaryLakhsPerYear ? j.salaryLakhsPerYear+' lakh INR / year':'',skills:plain(j.skills,800),
    experience:j.experienceYears,postedAt:timestamp(j.posted),url:j.url
  }));
  return {rows,more:data.hasMore};
}
async function remote(p) {
  const query=new URLSearchParams({q:p.q,page:p.page,...(p.country&&{country:p.country}),
    ...(p.type==='intern'&&{employment_type:'Intern'}),...(p.type==='fresher'&&{seniority:'Entry-level'})});
  const data=await json('https://himalayas.app/jobs/api/search?'+query);
  const rows=data.jobs.filter(j=>!j.expiryDate||j.expiryDate*1000>Date.now()).map(j=>({
    source:'himalayas',title:j.title,company:j.companyName,kind:j.employmentType,
    companyUrl:'https://himalayas.app/companies/'+encodeURIComponent(j.companySlug),
    location:'Remote · '+(j.locationRestrictions?.length?j.locationRestrictions.slice(0,4).join(', ')+(j.locationRestrictions.length>4?' + more':''):'Worldwide'),
    pay:j.minSalary||j.maxSalary ? [j.currency,[j.minSalary,j.maxSalary].filter(Boolean).join(' – '),j.salaryPeriod].filter(Boolean).join(' '):'',
    jd:plain(j.description||j.excerpt),experience:(j.seniority||[]).join(', '),updatedAt:j.pubDate*1000,
    expires:j.expiryDate*1000||null,sourceUrl:https(j.guid),url:j.applicationLink
  }));
  return {rows,more:data.jobs.length>0 && p.page*20<data.totalCount};
}
async function career(p) {
  const results=await Promise.allSettled(employers.map(async board=>{
    const data=await json(gh+board+'/jobs',{},600000);
    return data.jobs.filter(j=>{
      const loc=j.location?.name||'';
      if(p.city ? !alias(loc).includes(alias(p.city)) : p.country && !(p.country==='India'?cities.test(loc):alias(loc).includes(alias(p.country))))return false;
      return matches(j.title,p.q,p.type);
    }).map(j=>({title:j.title,company:j.company_name||board,url:j.absolute_url,location:j.location.name,
      source:'career',postedAt:timestamp(j.first_published),ref:board+'/'+j.id,deadline:j.application_deadline?.slice(0,10)||''}));
  }));
  const failed=results.filter(r=>r.status==='rejected').length;
  if(failed===employers.length) throw Error('Employer feeds unavailable');
  return {rows:results.flatMap(r=>r.value||[]).slice(0,150),note:failed?failed+' employer feeds unavailable':''};
}
async function boardSearch(id,p,key) {
  const platform=sourceById(id);
  const site=id==='internshala'?'site:internshala.com':id==='unstop'?'site:unstop.com':platform.site;
  const args=new URLSearchParams({q:[site,p.q,p.city,p.country,p.type==='intern'?'internship':p.type==='fresher'?'fresher':''].filter(Boolean).join(' '),count:'20',freshness:'pm'});
  const data=await json('https://api.search.brave.com/res/v1/web/search?'+args,{headers:{'X-Subscription-Token':key}});
  const rows=(data.web?.results||[]).filter(j=>isPosting(j.url,id)).map(j=>({
    ...parseTitle(plain(j.title,250),id),url:j.url,source:id,excerpt:plain(j.description,800),postedAt:postedFromUrl(j.url)
  }));
  return {rows};
}
async function search(input,key) {
  const role=plain(input.role,100),type=['intern','fresher','any'].includes(input.type)?input.type:'any';
  const country=/^(in|india)$/i.test(input.country)?'India':plain(input.country,64),city=plain(input.city,64);
  const q=type==='any'?role:role.replace(/\b(internship|intern|fresher)\b/gi,'').trim()||role;
  if(!q||!Array.isArray(input.sources))throw Error('Invalid query');
  const p={q,type,city,country,page:Math.min(50,Math.max(1,parseInt(input.page)||1))};
  const tasks=[],out={rows:[],reports:[],next:[]};
  const run=(source,fn)=>tasks.push((async()=>{
    try {
      const result=await fn();
      const rows=result.rows.filter(j=>https(j.url)&&j.title).map(j=>({...j,title:plain(j.title,240),company:plain(j.company,160),location:plain(j.location,180)}));
      out.rows.push(...rows);if(result.more && p.page<50)out.next.push(source);
      out.reports.push({source,count:rows.length,note:result.note||''});
    } catch {out.reports.push({source,note:'Unavailable. Retry later.',failed:true});}
  })());
  const use=s=>input.sources.includes(s);
  if(use('youth') && (!country||country==='India'))run('youth',()=>india(p));
  else if(use('youth'))out.reports.push({source:'youth',note:'India only'});
  if(use('himalayas'))run('himalayas',()=>remote(p));
  if(use('career')&&p.page===1)run('career',()=>career(p));
  let offset=0;
  for(const id of ['linkedin','naukri','indeed','internshala','unstop'])if(use(id)&&p.page===1){
    if(!key)out.reports.push({source:id,note:'Direct link only'});
    else{
      const wait=offset++*1150;
      run(id,async()=>{await new Promise(res=>setTimeout(res,wait));return boardSearch(id,p,key);});
    }
  }
  await Promise.all(tasks);
  out.rows.sort((a,b)=>Number(matches(b.title,q,'any'))-Number(matches(a.title,q,'any'))||((b.postedAt||b.updatedAt||0)-(a.postedAt||a.updatedAt||0)));
  out.rows=[...new Map(out.rows.map(j=>[canon(j.url),j])).values()];
  return out;
}
async function details({source,ref}) {
  if(source==='youth' && /^\d{1,12}$/.test(ref)){
    const data=await post('get_job',{job_id:Number(ref)});
    if(String(data.id)!==ref)throw Error('No listing');
    return {jd:plain(data.description||data.summary),companyUrl:https(data.companyUrl),website:https(data.companyWebsite),
      skills:plain(data.skills?.join?.(', ')||data.skills),how:plain(data.howToApply,500)};
  }
  const [board,id]=String(ref).split('/');
  if(source==='career'&&employers.includes(board)&&/^\d+$/.test(id)){
    const d=await json(gh+board+'/jobs/'+id);
    if(String(d.id)!==id)throw Error('No listing');
    return {jd:plain(d.content)};
  }
  throw Error('Unknown listing');
}
async function company({name}) {
  const term=clean(plain(name,150)).replace(/\s+(?:pvt|private|ltd|limited|inc|incorporated|corp|llc)\b/g,'').trim();
  if(term.length<2)return [];
  const params=new URLSearchParams({action:'query',format:'json',formatversion:'2',generator:'search',
    gsrsearch:term+' company',gsrlimit:'5',prop:'extracts|info',inprop:'url',exintro:'1',explaintext:'1',exsentences:'2',exlimit:'5'});
  const data=await json('https://en.wikipedia.org/w/api.php?'+params,
    {headers:{'User-Agent':'KrakenLocalJobTracker/1.0 (https://github.com/H-Nandi-Prasad/KRAK3N)'}},3600000);
  return (data.query?.pages||[]).filter(page=>page.extract&&(' '+clean(page.title)+' ').includes(' '+term+' '))
    .sort((a,b)=>a.index-b.index).slice(0,3)
    .map(p=>({title:p.title,text:p.extract,link:https(p.fullurl)}));
}
module.exports={search,details,matches,plain,https,company};
