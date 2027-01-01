'use strict';
{
/* ---------- small tools ---------- */
const $ = s => document.querySelector(s), main = $('#main'), sheet = $('#sheet');
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const put = v => v instanceof Raw ? v.s : Array.isArray(v) ? v.map(put).join('') : v === false || v == null ? '' : esc(v);
/* Every value placed in h`` is escaped unless it is itself h`` */
const h = (s, ...v) => new Raw(s.reduce((a, x, i) => a + x + (i < v.length ? put(v[i]) : ''), ''));
const date = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(new Date(t).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
const ago = t => { const d = Math.round((fromYmd(ymd()) - fromYmd(ymd(t))) / DAY); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 31 ? d + ' days ago' : date(t); };
const due = s => { const d = Math.round((fromYmd(s) - fromYmd(ymd())) / DAY); return d < 0 ? `${-d} day${d === -1 ? '' : 's'} late` : d === 0 ? 'today' : d === 1 ? 'tomorrow' : date(fromYmd(s)); };
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const ext = u => safeUrl(u)?.href || '';
const tEl = $('#toast'); let toastT; const toast = m => { const t = tEl; t.textContent = m; t.className = 'on'; if (sheet.open) sheet.append(t); else document.body.append(t); clearTimeout(toastT); toastT = setTimeout(() => t.className = '', 4500); };
const copy = async t => { try { await navigator.clipboard.writeText(t); toast('Copied'); } catch { toast('Your browser blocked copying. Select the text and copy it.'); } };

/* ---------- state ---------- */
const STAGES = [
  ['saved','Interested / saved'],['planning','Planning to apply'],['applied','Applied'],
  ['assessment','Assessment scheduled'],['assessment_done','Assessment completed'],
  ['shortlisted','Shortlisted'],['interview','Interview scheduled'],['interview_done','Interview completed'],
  ['waiting','Waiting for response'],['offer','Offer received'],['accepted','Accepted'],
  ['rejected','Rejected'],['withdrawn','Withdrawn'],['closed','Closed']
];
const stageName = id => STAGES.find(s => s[0] === id)?.[1] || id;
const TYPES = {any:'All jobs',intern:'Internship',full:'Full-time',part:'Part-time',contract:'Contract',fresher:'Entry level'};
const DATES = {any:'Any time','24h':'Last 24 hours','3d':'Last 3 days','7d':'Last 7 days','14d':'Last 14 days','30d':'Last 30 days'};
const SORTS = {relevant:'Most relevant',recent:'Most recent',salary_high:'Highest salary',salary_low:'Lowest salary',deadline:'Application deadline',experience:'Required experience'};
const OPS = {gt:'Greater than',lt:'Less than'};
const PERIODS = {monthly:'Per month',annual:'Per year',lpa:'Lakhs per year'};
const MONEY = {INR:'INR · ₹',USD:'USD · $',EUR:'EUR · €',GBP:'GBP · £',CAD:'CAD',AUD:'AUD'};
const payFields=['op','amount','currency','period'];
const payDefaults={op:'any',amount:'',currency:'INR',period:'monthly'};
function payString(p){
  if(!p.op||p.op==='any'||p.amount==null||p.amount==='')return '';
  return [OPS[p.op],p.currency,Number(p.amount).toLocaleString(p.currency==='INR'?'en-IN':'en-US'),PERIODS[p.period]?.toLowerCase()].join(' ');
}
function updatePay(){
  if(!$('#f-op'))return;
  const type=$('#f-type').value;
  $('#pay-name').textContent=type==='intern'?'Stipend':type==='any'?'Salary or stipend':'Salary';
  const lpa=$('#f-currency').value==='INR';
  $('#f-period').querySelector('option[value=lpa]').disabled=!lpa;
  if(!lpa&&$('#f-period').value==='lpa')$('#f-period').value='annual';
  const greater=$('#f-op').value==='gt';
  $('#pay-help').textContent=greater?'Enter an amount to show only postings whose minimum pay is higher.':'Enter an amount to show only postings whose maximum pay is lower.';
  if($('#f-amount').value)$('#pay-help').textContent+=' Equal or undisclosed pay is excluded.';
  filterResults();
}
const VIEWS = { find: 'Find', today: 'Today', track: 'Applications', companies:'Companies', resumes: 'Resumes', setup: 'Setup' };
const BASE = { ...payDefaults, name: '', about: '', role: '', location: 'India', city:'', type: 'any', date:'any', sort:'relevant', target: 10, followDays: 7, sources: SOURCES.map(s => s.id) };
const S = { searches:[],companies:[],company:'',companyFilter:'',jobs: [], resumes: [], me: { ...BASE }, view: '', stage: 'all', trackRole: '', q: '', open: '', busy: {}, sure: '', ready: false };
const job = id => S.jobs.find(j => j.id === id);
const resume = id => S.resumes.find(r => r.id === id) || S.resumes.find(r => r.id === S.me.resumeId) || S.resumes[0];

const snapshot = () => ({app:'job-desk',at:Date.now(),me:S.me,jobs:S.jobs,resumes:S.resumes,companies:S.companies,searches:S.searches});
async function persist() {
  try { await workspace.persist(snapshot()); return true; }
  catch { toast('Changes have not been saved. Check the message above.'); return false; }
}
function saveJob(id, patch) {
  const j = job(id);
  if (!j) return;
  Object.assign(j, patch);
  return persist();
}
function saveMe(patch) { Object.assign(S.me,patch); return persist(); }
const logged = (j, text) => [...(j.log || []), { at: Date.now(), text }].slice(-60);

async function addJob(x, stage = 'saved') {
  const url = ext(x.url);
  if (x.url && !url) { toast('Use an http or https link.'); return ''; }
  const dup = S.jobs.find(j => url && j.url ? canon(j.url) === canon(url) : same(j, x) && low(j.location) === low(x.location));
  if (dup) { toast('Already in your applications'); return dup.id; }
  const id = crypto.randomUUID();
  const j = { title: x.title || 'Untitled role', company: x.company || '', location: x.location || '', url, source: x.source || sourceOf(url)?.id || 'other', role: x.role || x.title || '', pay: x.pay || '', postedAt: x.postedAt || null, deadline: x.deadline || '', jd: x.jd || '', notes: '', contact: '', email: x.email || '', ref: x.ref || '', stage: 'saved', addedAt: Date.now(), log: [{ at: Date.now(), text: 'Added' }] };
  for(const k of ['website','companyUrl','sourceUrl','kind','skills','experience','updatedAt','expires','how','excerpt'])if(x[k])j[k]=x[k];
  S.jobs.push({ ...j, id });
  if (stage !== 'saved') setStage(id, stage);
  else await persist();
  return id;
}
function setStage(id, stage) {
  const j = job(id); if (!j || j.stage === stage) return;
  const p = { stage, log: logged(j, 'Moved to ' + stageName(stage)) };
  if (!['saved','planning','closed'].includes(stage) && !j.appliedAt) p.appliedAt = Date.now();
  if (stage === 'applied') Object.assign(p, { nextAt: ymd(Date.now() + S.me.followDays * DAY), nextWhat: 'Follow up' });
  if (['interview','interview_done','offer','accepted','rejected'].includes(stage)) { p.repliedAt = j.repliedAt || Date.now(); p.nextAt = ''; p.nextWhat = ''; }
  if (stage === 'closed' || stage === 'saved') Object.assign(p, { nextAt: '', nextWhat: '' });
  if (stage === 'saved') Object.assign(p,{appliedAt:null,repliedAt:null});
  saveJob(id, p); render();
  if (stage === 'applied') toast('Marked as applied. Follow-up set for ' + date(fromYmd(p.nextAt)) + '.');
}

const companyKey=name=>String(name||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
const related=name=>S.jobs.filter(j=>companyKey(name)===companyKey(j.company));
const profile=name=>S.companies.find(c=>companyKey(c.name)===companyKey(name))||{};
function companyPanel(name){
  const records=related(name);
  const p=profile(name);
  const website=p.website||records.find(j=>ext(j.website))?.website||'';
  const source=records.find(j=>ext(j.companyUrl))?.companyUrl;
  const places=[...new Set(records.map(j=>j.location).filter(Boolean))];
  const skills=[...new Set(records.flatMap(j=>String(j.skills||'').split(',')).map(s=>s.trim()).filter(Boolean))];
  return h`<section class="grid company-panel"><div>
    <h2>${name}</h2><p class="dim">${plural(records.length,'role')} tracked · ${records.filter(j=>j.appliedAt).length} applied · ${records.filter(j=>j.stage==='offer').length} offers</p></div>
    <div class="row links">${outside(website,'Employer website')}${outside(source,'Company profile')}${outside('https://www.linkedin.com/search/results/companies/?keywords='+encodeURIComponent(name),'Find on LinkedIn')}${outside('https://www.google.com/search?q='+encodeURIComponent(name+' careers'),'Careers search')}</div>
    ${places.length>0&&h`<p><b>Locations in your postings</b> · ${places.join(' / ')}</p>`}
    ${skills.length>0&&h`<p><b>Skills listed</b> · ${skills.slice(0,20).join(', ')}</p>`}
    ${companyLookup(name)}
    <h3>Applications</h3><ul class="list">${records.map(j=>h`<li><div><h3><button data-act="open" data-id="${j.id}">${j.title}</button></h3><small>${[j.location,j.nextAt&&'Next step '+due(j.nextAt)].filter(Boolean).join(' · ')}</small></div>${stageSel(j)}</li>`)}</ul>
    <label>Company website<input id="company-site" type="url" data-chg="companyProfile" data-k="website" value="${website}" placeholder="https://"></label>
    <label>Company notes<textarea id="company-notes" data-chg="companyProfile" data-k="notes" placeholder="Contacts, research or questions for the interview">${p.notes}</textarea></label>
    <small>These notes are shared across jobs with the same company name.</small>
    </section>`;
}
function showCompanies(){
  const names=[...new Map(S.jobs.filter(j=>j.company?.trim()).map(j=>[companyKey(j.company),j.company.trim()])).values()].sort((a,b)=>a.localeCompare(b));
  const filtered=names.filter(n=>companyKey(n).includes(companyKey(S.companyFilter)));
  if(!filtered.includes(S.company))S.company=filtered[0]||'';
  return h`<section class="field band"><h1>Companies</h1><p>${names.length} ${names.length===1?'employer':'employers'} in your applications</p></section>
    <div class="band employers"><aside class="grid"><label>Find a company<input type="search" id="company-filter" value="${S.companyFilter}" placeholder="Search saved companies"></label>
    <div class="directory">${filtered.map(n=>h`<button class="alt" data-act="company" data-name="${n}" aria-pressed="${n===S.company}">${n}<span>${related(n).length}</span></button>`)}</div></aside>
    ${S.company?companyPanel(S.company):h`<section class="grid"><h2>${names.length?'No matching employers':'No companies yet'}</h2><p>Save a job with a company name to see its details here.</p><div><a class="btn" href="#find">Find jobs</a></div></section>`}</div>`;
}
function companyLookup(name){
  return h`<div class="research grid"><div><button class="alt" data-act="research" data-name="${name}">Look up on Wikipedia</button> <span class="links">${outside('https://en.wikipedia.org/wiki/Special:Search?search='+encodeURIComponent(name),'Search directly')}</span></div>
    <small>Searches for the company name only. Check that the article describes the right employer.</small>
    <div class="grid" aria-live="polite"></div></div>`;
}
async function research(button){
  const results=button.closest('.research').lastElementChild;
  results.textContent='Looking up company…';button.disabled=true;
  try{
    const list=await request('company',{name:button.dataset.name});
    results.innerHTML=put(list.length?h`${list.map(item=>h`<div><h3>${outside(item.link,item.title)}</h3><p>${item.text}</p></div>`)}
      <small>Excerpts by Wikipedia contributors · ${outside('https://creativecommons.org/licenses/by-sa/4.0/','CC BY-SA 4.0')}</small>`:'No close name matches. Try the employer website or LinkedIn.');
  }catch{results.textContent='The lookup service is unavailable. Use Search directly to open Wikipedia.';}
  finally{button.disabled=false;}
}
const sameQuery=(a,b)=>['role','location','city','type'].every(k=>a[k]===b[k]) && a.sources.join()===b.sources.join() && payString(a)===payString(b);
function pinned(){
  return h`<div class="grid">
    ${found&&!found.busy&&h`<div><button class="alt" data-act="pin">${S.searches.some(s=>sameQuery(s,found.query))?'Remove saved search':'Save this search'}</button></div>`}
    ${S.searches.length>0&&h`<h2>Saved searches</h2><small>Choose a search to run it again. New marks results you have not seen in that saved search.</small>
    ${S.searches.map((p,i)=>h`<div class="saved-query"><button class="alt" data-act="repeat" data-i="${i}"><b>${p.role}</b><small>${[TYPES[p.type],p.city,p.location,payString(p)].filter(Boolean).join(' · ')}</small></button><button class="link" data-act="unpin" data-i="${i}" aria-label="Remove search for ${p.role}">Remove</button></div>`)}`}
  </div>`;
}
function remember(current){
  const pin=S.searches.find(s=>sameQuery(s,current.query));
  if(!pin)return;
  const seen=new Set(pin.seen);
  const pay=krakenFilters.parseFilter(current.query);
  for(const j of current.rows){
    if(!krakenFilters.accepts(j.comp,pay))continue;
    const id=hash(canon(j.url));
    if(!seen.has(id))j.fresh=true;
    seen.add(id);
  }
  pin.seen=[...seen].slice(-1500);
  persist();
}
const extras={
  research,
  employer:()=>{
    S.company=job(S.open).company.trim();
    S.companyFilter='';
    sheet.close();
    location.hash='companies';
    render();
    scrollTo(0,0);
  },
  company:e=>{S.company=e.dataset.name;render();},
  pin:()=>{
    const query=found.query;
    if(S.searches.some(s=>sameQuery(s,query)))S.searches=S.searches.filter(s=>!sameQuery(s,query));
    else {
      const limit=krakenFilters.parseFilter(query);
      const seen=found.rows.filter(j=>krakenFilters.accepts(j.comp,limit)).map(j=>hash(canon(j.url)));
      S.searches.unshift({...query,seen});
    }
    persist();render();
  },
  unpin:e=>{S.searches.splice(Number(e.dataset.i),1);persist();render();},
  repeat:e=>{
    if(found?.busy)return toast('Wait for this search to finish.');
    const pin={...payDefaults,...S.searches[e.dataset.i]};
    const {role,type,city,location,sources}=pin;
    for(const k of payFields)$('#f-'+k).value=pin[k];
    if(pin.op==='any')$('#f-op').value='gt';
    for(const [k,v] of Object.entries({role,type,city,loc:location}))$('#f-'+k).value=v;
    for(const box of document.querySelectorAll('input[name=platform]'))box.checked=sources.includes(box.value);
    scrollTo(0,0);return runSearch();
  },
  done:e=>{
    const j=job(e.dataset.id);
    saveJob(j.id,{nextAt:'',nextWhat:'',log:logged(j,'Completed '+(j.nextWhat||'next step'))});render();
  }
};

const preview=$('#preview');
let found=null;
async function request(method,body) {
  const response=await fetch('/'+method,{method:'POST',headers:{'X-Job-Desk':'local','Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!response.ok)throw Error('Unavailable');
  return response.json();
}
function outside(link,label){
  return ext(link)?h`<a href="${ext(link)}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`:'';
}
function info(j){
  const named=(String(j.jd||'').match(/(?:^|\n)\s*company name\s*:\s*([^\n;]{2,100})/i)||[])[1];
  const conflict=named&&j.company&&low(named)!==low(j.company);
  return h`<div class="meta">
    ${outside(j.sourceUrl||j.url,platformName(j))}
    ${[j.kind,j.experience && (j.source==='youth'?j.experience+' years':j.experience),j.pay,j.postedAt?'Posted '+date(j.postedAt):j.updatedAt?'Updated '+date(j.updatedAt):'',j.deadline?'Deadline '+j.deadline:''].filter(Boolean).map(v=>h`<span>${v}</span>`)}
  </div>
  ${conflict&&h`<p class="warn">The description names ${named}, while the listing shows ${j.company}. Verify the employer before applying.</p>`}
  ${j.skills && h`<p><b>Skills</b> · ${j.skills}</p>`}
  ${j.excerpt && h`<p>${j.excerpt}</p><small>Posting excerpt. Check the original listing.</small>`}
  ${j.how && h`<small>${j.how}</small>`}
  ${j.company && h`<div class="row links">${outside(j.website,'Employer website')}${outside(j.companyUrl,'Company profile')}${outside('https://www.linkedin.com/search/results/companies/?keywords='+encodeURIComponent(j.company),'Find on LinkedIn')}${outside('https://www.google.com/search?q='+encodeURIComponent(j.company+' careers'),'Research '+j.company)}</div>`}`;
}
function detail(j){
  preview.innerHTML=put(h`<div class="shead"><div><h2>${j.title}</h2><p>${[j.company,j.location].filter(Boolean).join(' · ')}</p></div><button class="alt" data-act="dismiss">Close</button>
    <div class="row" style="grid-column:1/-1"><button data-act="keep"${new Raw(j.loading?" disabled":"")} data-i="${found.rows.indexOf(j)}">${saved(j)?'View application':'Save job'}</button><a class="btn alt" href="${ext(j.url)}" target="_blank" rel="noopener noreferrer">Open posting ↗</a></div></div>
    <div class="sbody"><section>${why(j)}${info(j)}<h2>Job description</h2>
    ${j.loading?h`<p class="busy">Loading from the employer…</p>`:j.jd?h`<pre class="out">${j.jd}</pre>`:h`<p>Open the posting for the full description. You can paste it into a saved job.</p>`}
    ${scamSigns(j.jd).map(s=>h`<small class="warn">Check before applying. This posting ${s}.</small>`)}
    </section>${j.company&&h`<section><h2>About ${j.company}</h2>${companyLookup(j.company)}</section>`}</div>`);
}
const saved=j=>S.jobs.find(k=>k.url && canon(k.url)===canon(j.url));
function formPay(){
  const pay=Object.fromEntries(payFields.map(k=>[k,$('#f-'+k).value]));
  if(pay.op==='any'||!pay.amount)return {...pay,op:'any',amount:''};
  return {...pay,amount:String(Number(pay.amount))};
}
function readFilters(){
  const role=$('#f-role').value.trim(),location=$('#f-loc').value.trim(),city=$('#f-city').value.trim();
  const sources=[...document.querySelectorAll('input[name=platform]:checked')].map(e=>e.value);
  return {role,location,city,type:$('#f-type').value,date:$('#f-date')?.value||'any',sort:$('#f-sort')?.value||'relevant',sources,...formPay()};
}
async function runSearch(){
  const query=readFilters();
  if(!query.role||!query.sources.length)return toast('Enter a role and choose at least one platform.');
  if(!$('#f-amount').reportValidity())return;
  try{krakenFilters.parseFilter(query);}catch{return toast('Check the pay amount and period.');}
  for(const el of main.querySelectorAll('[data-t]'))delete el.dataset.t;
  const current=found={query,rows:[],reports:[],page:0,busy:true,provider:'',filter:'',hidden:new Set(),sort:query.sort||'relevant'};
  // No profile, saved jobs or previous searches are used to discover postings.
  await fetchPage(current);
}
async function fetchPage(current) {
  current.busy=true;current.error='';render();
  try{
    const {role,location,city,type,sources}=current.query;
    // Keep a transient set of role matches so edits to pay never require a new request.
    const data=await request('search',{role,country:location,city,type,date:current.query.date||'any',sources:current.next||sources,page:current.page+1,internCursor:current.internCursor});
    if(current!==found)return;
    current.page++;
    current.next=data.next;current.internCursor=data.internCursor;
    const seen=new Set(current.rows.map(j=>canon(j.url)));
    for(const j of data.rows)if(!seen.has(canon(j.url))) {current.rows.push(j);seen.add(canon(j.url));}
    for(const r of data.reports){
      const prev=current.reports.find(x=>x.source===r.source);
      if(prev)Object.assign(prev,r);else current.reports.push(r);
    }
    current.rows.sort((a,b)=>a.match.rank-b.match.rank);
    remember(current);
  }catch{current.error='Search failed. Check the launcher and retry.';}
  finally{current.busy=false;if(S.view==='find'&&current===found)render();}
}
function platformName(j){
  if(j.source!=='career')return srcName(j.source);
  const host=safeUrl(j.url)?.hostname;
  if(host==='jobs.smartrecruiters.com')return 'SmartRecruiters';
  if(host==='jobs.lever.co')return 'Lever';
  return j.ref?'Greenhouse':srcName(j.source);
}
function why(j){
  return j.match?.reason&&h`<small class="why">${j.match.reason}</small>`;
}
function salaryValue(j) {
  if(!j.comp||(!Number.isFinite(j.comp.lo)&&!Number.isFinite(j.comp.hi)))return null;
  return Number.isFinite(j.comp.lo)?j.comp.lo:Number.isFinite(j.comp.hi)?j.comp.hi:null;
}
function experienceValue(j) {
  const text=String(j.experience||'');
  const m=text.match(/(\d+)/);
  return m?Number(m[1]):-1;
}
function sortRows(rows,sort) {
  const copy=[...rows];
  if(sort==='recent')return copy.sort((a,b)=>(b.postedAt||b.updatedAt||0)-(a.postedAt||a.updatedAt||0));
  if(sort==='salary_high')return copy.sort((a,b)=>(salaryValue(b)??-1)-(salaryValue(a)??-1));
  if(sort==='salary_low')return copy.sort((a,b)=>(salaryValue(a)??Number.MAX_SAFE_INTEGER)-(salaryValue(b)??Number.MAX_SAFE_INTEGER));
  if(sort==='deadline')return copy.sort((a,b)=>(a.deadline||'9999').localeCompare(b.deadline||'9999'));
  if(sort==='experience')return copy.sort((a,b)=>experienceValue(a)-experienceValue(b));
  return copy.sort((a,b)=>(a.match?.rank??99)-(b.match?.rank??99)||((b.postedAt||b.updatedAt||0)-(a.postedAt||a.updatedAt||0)));
}
function showRow(j,i){
  return h`<li data-i="${i}"><div class="result"><h3><button data-act="peek" data-i="${i}">${j.title}</button></h3>
    <p>${[j.company,j.location].filter(Boolean).join(' · ')}</p>
    ${why(j)}
    <div class="meta">${j.fresh&&h`<b>New</b>`}${outside(j.sourceUrl||j.url,platformName(j))}${[j.kind,j.postedAt?'Posted '+ago(j.postedAt):j.updatedAt?'Updated '+ago(j.updatedAt):''].filter(Boolean).map(t=>h`<span>${t}</span>`)}</div>
    </div><div class="pay-result"><strong>${j.pay||'Pay not listed'}</strong><div class="row"><button class="alt" data-act="peek" data-i="${i}">${saved(j)?'Saved':'Details'}</button><button class="link" data-act="copyJob" data-i="${i}">Copy link</button><button class="link" data-act="hideJob" data-i="${i}">Hide</button></div></div></li>`;
}
function filterResults(){
  if(!found||!$('#matches'))return;
  const input=readFilters(), f=found;
  const {role,city,type,location,sources}=f.query;
  const stale=role!==input.role||city!==input.city||type!==input.type||location!==input.location||f.query.date!==input.date||sources.join()!==input.sources.join();
  $('#search-changed').hidden=!stale;
  $('#result-area').hidden=stale;
  if(stale)return;
  let invalid=!$('#f-amount').validity.valid;
  const pay=formPay();
  let limit;
  try{limit=krakenFilters.parseFilter(pay);}catch{invalid=true;}
  if(!invalid)Object.assign(f.query,pay);
  const q=($('#filter-results')?.value||'').toLowerCase().trim();
  f.filter=$('#filter-results')?.value||'';
  const counts=new Map();
  let missing=0, total=0;
  for(let i=0;i<f.rows.length;i++){
    const j=f.rows[i], name=platformName(j);
    if(!counts.has(name))counts.set(name,0);
    if(invalid||!([j.title,j.company,j.location,j.skills,j.match?.reason].join(' ').toLowerCase().includes(q)))continue;
    if(!krakenFilters.accepts(j.comp,limit)){
      if(!j.comp||j.comp.currency!==limit.currency||(pay.op==='gt'?j.comp.lo:j.comp.hi)==null)missing++;
      continue;
    }
    total++;counts.set(name,counts.get(name)+1);
  }
  let indexed=[];
  for(let i=0;i<f.rows.length;i++){
    const j=f.rows[i], name=platformName(j);
    if(f.hidden?.has(canon(j.url)))continue;
    if((j.title+' '+j.company+' '+j.location+' '+j.skills+' '+(j.match?.reason||'')).toLowerCase().includes(q) &&
      krakenFilters.accepts(j.comp,limit) && (!f.provider||name===f.provider))indexed.push({j,i});
  }
  indexed=sortRows(indexed.map(x=>x.j),f.query.sort||'relevant').map(j=>({j,i:f.rows.indexOf(j)}));
  const visible=indexed.map(x=>showRow(x.j,x.i));
  $('#matches').innerHTML=put(visible);
  $('#result-count').textContent=f.busy&&!visible.length?'Searching…':visible.length+(visible.length===1?' match':' matches');
  $('#pay-applied').textContent=invalid?'Check the amount':payString(pay);
  $('#pay-unknown').textContent=missing?missing+' '+(missing===1?'posting omitted':'postings omitted')+' without comparable pay in '+pay.currency+'.':'';
  $('#platform-tabs').innerHTML=put([['',total],...[...counts].sort(([a],[b])=>a.localeCompare(b))].map(([name,n])=>
    h`<button class="chip" data-act="sourceOnly" data-name="${name}" aria-pressed="${name===f.provider}">${name||'All platforms'} ${n}</button>`));
  const noMatches=$('#no-matches');
  noMatches.hidden=!!(visible.length||f.busy||f.error);
  const linksOnly=f.reports.length&&f.reports.every(r=>r.note==='Direct link only');
  noMatches.textContent=invalid?'Enter a non-negative amount with up to two decimals.':
    linksOnly?'Selected boards only offer direct links here. Open one below or include a live feed.':
    f.rows.length?'No postings meet all the selected filters. Try another platform or adjust the amount.':
    f.next?.length?'No matches in the pages checked so far. Load more or open another board below.':'No matching postings returned by the selected feeds. Other boards may have openings.';
  const save=$('[data-act=pin]');
  if(save){
    save.disabled=invalid;
    save.textContent=S.searches.some(p=>sameQuery(p,f.query))?'Remove saved search':'Save this search';
  }
}
function showFind(){
  const f=found, m=f?.query||BASE,links=liveLinks(m.role,m.city||m.location,m.type,30);
  const boards=m.role?SOURCES.filter(x=>m.sources.includes(x.id)&&links[x.id]):[];
  const selector=s=>h`<label class="ck"><input type="checkbox" name="platform" data-chg="platform" value="${s.id}"${new Raw(m.sources.includes(s.id)?' checked':'')}>${s.name}</label>`;
  const live=['internshala','youth','himalayas','career'];
  return h`<section class="field band discover"><h1>Find jobs</h1>
    <form id="search-form" data-sub="search" autocomplete="off">
    <div class="searchform"><label>Role or keyword<input id="f-role" maxlength="100" required placeholder="Enter a job role" value="${m.role}"></label>
    <label>Job type<select id="f-type" data-chg="pay">${opts(TYPES,m.type)}</select></label>
    <label>Country<input id="f-loc" maxlength="64" placeholder="Any country" value="${m.location}"></label>
    <label>City (optional)<input id="f-city" maxlength="64" value="${m.city||''}"></label>
    <label>Date posted<select id="f-date" data-chg="pay">${opts(DATES,m.date||'any')}</select></label>
    <label>Sort results<select id="f-sort" data-chg="sort">${opts(SORTS,m.sort||'relevant')}</select></label>
    <button type="submit">Search jobs</button></div>
    <details><summary>Choose platforms · ${m.sources.length} selected</summary>
      <h3>Live results</h3><div class="stat">${live.map(id=>selector(sourceById(id)))}</div>
      <small>Internshala and Youth4work cover India. Leave City blank for remote jobs on Himalayas.</small>
      <h3>External searches</h3><div class="stat">${SOURCES.filter(s=>!live.includes(s.id)).map(selector)}</div>
      <small>Open these sites directly or configure indexed web search in Setup.</small>
    </details>
    </form></section>
    <section class="pay-panel">
      <div class="payform">
        <label><span id="pay-name">Salary or stipend</span><select id="f-op" data-chg="pay">${opts(OPS,m.op==='lt'?'lt':'gt')}</select></label>
        <label>Amount<input type="number" min="0" max="9999999999" step="0.01" id="f-amount" inputmode="decimal" placeholder="Any amount" value="${m.amount}" form="search-form" autocomplete="off"></label>
        <label>Currency<select id="f-currency" data-chg="pay">${opts(MONEY,m.currency)}</select></label>
        <label>Pay period<select id="f-period" data-chg="pay">${opts(PERIODS,m.period)}</select></label>
        <button class="link" data-act="clearPay">Clear pay</button>
      </div>
      <small id="pay-help"></small>
    </section>
    ${f&&h`<p class="band" id="search-changed" hidden>Search again to load postings for your new role, location or platforms.</p>`}
    <div id="result-area" class="band split"><section class="grid">
    ${!f?h`<h2>Search across platforms</h2><p>Enter a role to see live postings from Internshala, Youth4work, Himalayas and employer career pages. Select a platform in the results to narrow the list.</p>`:h`
    <h2>${f.query.role} · <span id="result-count" role="status"></span></h2>
    <div class="meta">${[TYPES[f.query.type],f.query.city,f.query.location].filter(Boolean).map(x=>h`<span>${x}</span>`)}<b id="pay-applied"></b></div>
    ${f.error&&h`<p class="warn">${f.error}</p>`}
    <div id="platform-tabs" class="chips" role="group" aria-label="Filter by hiring platform"></div>
    ${f.rows.length>0&&h`<label>Filter these results<input id="filter-results" value="${f.filter||''}" type="search" placeholder="Company, location or skill"></label>`}
    <small id="pay-unknown"></small>
    <ul class="list" id="matches"></ul>
    <p id="no-matches" hidden></p>
    ${f.busy&&h`<p role="status" class="busy">Checking platforms…</p>`}
    ${!f.busy&&f.next?.length>0&&h`<button class="alt" data-act="more">Load more</button>`}`}
    </section><aside class="grid">
    ${pinned()}
    ${f?.reports.length>0&&h`<h2>Platform status</h2><ul class="steps report">${f.reports.map(r=>h`<li><b>${srcName(r.source)}</b><span>${r.note||'Checked'}</span></li>`)}</ul>`}
    ${boards.length>0 && h`<h2>Open job boards</h2><small>External searches use your role. Confirm type and pay on the site.</small>
    ${boards.map(s=>h`<a class="btn alt" href="${links[s.id]}" target="_blank" rel="noopener noreferrer">${s.name} ↗</a>`)}`}
    </aside></div>`;
}

const findActions={
  copyJob:e=>copy(found.rows[Number(e.dataset.i)].url),
  hideJob:e=>{
    const j=found.rows[Number(e.dataset.i)];
    found.hidden||(found.hidden=new Set());
    found.hidden.add(canon(j.url));
    filterResults();
    toast('Job hidden from this search');
  },
  sourceOnly:e=>{found.provider=e.dataset.name;filterResults();},
  clearPay:()=>{
    const amount=$('#f-amount');amount.value='';amount.dataset.t=1;
    updatePay();amount.focus();
  },
  more:()=>fetchPage(found),
  dismiss:()=>preview.close(),
  peek:async e=>{
    const j=found.rows[e.dataset.i];
    if(saved(j))return openJob(saved(j).id);
    j.loading=!!(j.ref&&!j.jd);
    detail(j);preview.showModal();preview.scrollTop=0;
    if(j.loading){
      const active=preview.firstChild;
      try{Object.assign(j,await request('details',{source:j.source,ref:j.ref}));if(j.jd)j.excerpt='';}catch{}
      j.loading=false;
      if(preview.open&&preview.firstChild===active)detail(j);
    }
  },
  keep:async e=>{
    const j=found.rows[e.dataset.i];
    if(j.loading)return;
    preview.close();
    const id=await addJob({...j,role:found.query.role});
    render();if(id)openJob(id);
  }
};

async function pdfText(file) {
  const pdfjs = await import('./vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdfjs/pdf.worker.min.mjs';
  const pdf = await pdfjs.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise;
  let out = '';
  try {
    for (let n=1;n<=Math.min(pdf.numPages,10);n++) {
      const c = await (await pdf.getPage(n)).getTextContent();
      let y = null;
      for (const i of c.items) {
        if (!i.str) continue;
        if (y!==null && Math.abs(i.transform[5]-y)>3) out+='\n';
        out+=i.str+(i.hasEOL?'\n':' '); y=i.transform[5];
      }
      out+='\n';
    }
    return out.replace(/[ \t]+/g,' ').trim().slice(0,60000);
  } finally { await pdf.destroy(); }
}
async function upload(file) {
  if (!file || S.busy.upload || !S.ready) return;
  if (file.size>10000000) return toast('Choose a PDF under 10 MB.');
  if (await file.slice(0,5).text()!=='%PDF-') return toast('Choose a valid PDF.');
  S.busy.upload=true; render();
  try {
    const text=await pdfText(file).catch(()=>'');
    const r={id:crypto.randomUUID(),name:file.name.replace(/\.pdf$/i,''),text,size:file.size,pdf:await asBase64(file),addedAt:Date.now()};
    S.resumes.push(r);
    if (S.resumes.length===1) S.me.resumeId=r.id;
    if (await persist()) toast(text ? 'Résumé saved. Check the extracted text.' : 'PDF saved. Paste its text manually.');
  } finally { delete S.busy.upload; render(); }
}
/* ---------- views ---------- */
const title = j => h`${j.title}${j.company ? ', ' + j.company : ''}`;
const srcName = id => sourceById(id)?.name || 'Added by you';
const opts = (o, v) => Object.entries(o).map(([k, n]) => h`<option value="${k}"${new Raw(k === v ? ' selected' : '')}>${n}</option>`);
const stageSel = (j,prefix='st') => h`<select data-chg="stage" data-id="${j.id}" id="${prefix}-${j.id}" aria-label="Status of ${j.title}">${opts(Object.fromEntries(STAGES), j.stage)}</select>`;
function actions() {
  const t = ymd(), out = [];
  for (const j of S.jobs) {
    if (j.meetAt && j.meetAt.slice(0, 10) >= t && j.stage === 'interview') out.push({ j, k: 0, at: j.meetAt, what: `Interview ${due(j.meetAt.slice(0, 10))}, ${j.meetAt.slice(11, 16)}`, act: 'Prepare' });
    else if (j.nextAt && j.stage!=='closed' && j.nextAt <= t) out.push({ j, k: 1, at: j.nextAt, what: `${j.nextWhat || 'Next step'} due ${due(j.nextAt)}`, act: 'Open' });
    else if (j.stage === 'saved') out.push({ j, k: j.deadline && j.deadline >= t ? 2 : 3, at: j.deadline || String(1e14 - j.addedAt), what: j.deadline ? (j.deadline < t ? 'Deadline passed' : `Apply, closes ${due(j.deadline)}`) : 'Saved, not applied yet', act: 'Apply' });
  }
  return out.sort((a, b) => a.k - b.k || (a.at < b.at ? -1 : 1));
}
const V = {
  today() {
    const a = actions(), mon = new Date(); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - (mon.getDay() + 6) % 7);
    const upcoming=S.jobs.filter(j=>j.nextAt>ymd()&&j.stage!=='closed').sort((a,b)=>a.nextAt.localeCompare(b.nextAt));
    const sent = S.jobs.filter(j => j.appliedAt), week = sent.filter(j => j.appliedAt >= mon).length, rep = sent.filter(j => j.repliedAt).length, t = Math.max(1, S.me.target);
    const by = SOURCES.map(s => { const x = sent.filter(j => j.source === s.id); return { n: s.name, all: x.length, r: x.filter(j => j.repliedAt).length }; }).filter(x => x.all);
    return h`<section class="field band"><div class="hero"><div class="big">${a.length}</div><div class="grid"><h1>${a.length === 1 ? 'next step waiting' : 'next steps waiting'}</h1><p>${week} of ${S.me.target} applications sent this week. ${sent.length ? `${rep} of ${plural(sent.length, 'application')} got a reply.` : ''}</p><div class="row"><a class="btn" href="#find">Find jobs</a><a class="btn alt" href="#track">View applications</a></div></div></div></section>
    <div class="band split"><section class="grid">${S.jobs.length ? h`<h2>Do these next</h2>${a.length ? h`<ul class="list">${a.slice(0, 12).map(x => h`<li><div><h3><button data-act="open" data-id="${x.j.id}">${title(x.j)}</button></h3><div class="meta"><b>${x.what}</b><span>${srcName(x.j.source)}</span></div></div><div class="row">${x.k === 1 && h`<button class="alt" data-act="snooze" data-id="${x.j.id}">In 3 days</button><button class="alt" data-act="done" data-id="${x.j.id}">Done</button>`}<button data-act="open" data-id="${x.j.id}">${x.act}</button></div></li>`)}</ul>${a.length > 12 && h`<a href="#track">See all applications</a>`}` : h`<p>All clear. Search for new postings, or message someone at a company you have applied to.</p>`}` : h`<h2>Get started</h2><ul class="steps"><li><div><h3>Select a role and location</h3><small>Open searches on job boards and save interesting roles here.</small></div><a class="btn alt" href="#find">Find jobs</a></li><li><div><h3>Add a résumé</h3><small>Attach a local PDF to a draft email.</small></div><a class="btn alt" href="#resumes">Resumes</a></li><li><div><h3>Restore a backup</h3><small>Bring over your saved applications and profile.</small></div><a class="btn alt" href="#setup">Setup</a></li></ul>`}</section>
    <aside class="grid" style="align-content:start"><h2>This week</h2><div class="bar"><span>Applications sent</span><b>${week} / ${S.me.target}</b><i><b style="width:${Math.min(100, week / t * 100)}%"></b></i></div>
    ${by.length > 0 && h`<h2>Your replies by platform</h2>${by.map(x => h`<div class="bar"><span>${x.n}</span><b>${x.r} of ${x.all}</b><i><b style="width:${x.r / x.all * 100}%"></b></i></div>`)}`}
    ${upcoming.length>0&&h`<h2>Upcoming follow-ups</h2><ul class="list">${upcoming.map(j=>h`<li><div><h3><button data-act="open" data-id="${j.id}">${title(j)}</button></h3><small>${j.nextWhat||'Next step'} · ${due(j.nextAt)}</small></div></li>`)}</ul>`}
    <h2>Application status</h2><ul class="steps">${STAGES.map(([id,label])=>h`<li><span>${label}</span><b>${S.jobs.filter(j=>j.stage===id).length}</b></li>`)}</ul><a href="#setup">Back up your data</a></aside></div>`;
  },
  find: showFind, companies:showCompanies,
  track() {
    const roles = [...new Map(S.jobs.map(j => [slug(j.role), j.role])).values()].filter(Boolean), q = S.q.toLowerCase(), base = S.jobs.filter(j => (!S.trackRole || slug(j.role) === S.trackRole) && (!q || [j.title, j.company, j.location, j.notes, j.role, j.skills, j.contact].join(' ').toLowerCase().includes(q)));
    const rows = base.filter(j => q || S.stage==='all' || j.stage === S.stage).sort((a, b) => (a.nextAt || '9') < (b.nextAt || '9') ? -1 : (a.nextAt || '9') > (b.nextAt || '9') ? 1 : b.addedAt - a.addedAt);
    return h`<section class="field band"><h1>${plural(S.jobs.length, 'application')}</h1><div class="chips" role="group" aria-label="Status" style="margin-top:20px"><button class="chip" aria-pressed="${!q&&S.stage==='all'}" data-act="stage" data-v="all">All ${base.length}</button>${STAGES.map(([id, n]) => h`<button class="chip" aria-pressed="${!q && S.stage === id}" data-act="stage" data-v="${id}">${n} ${base.filter(j => j.stage === id).length}</button>`)}</div></section>
    <section class="band grid"><div class="g2"><label>Role<select id="t-role" data-chg="trackRole">${opts({ '': 'All roles', ...Object.fromEntries(roles.map(r => [slug(r), r])) }, S.trackRole)}</select></label><label>Search all statuses<input id="t-q" type="search" data-inp="q" value="${S.q}" placeholder="Company, title or note"></label></div>
    ${rows.length ? h`<ul class="list">${rows.map(j => h`<li><div><h3><button data-act="open" data-id="${j.id}">${title(j)}</button></h3><div class="meta">${j.location && h`<span>${j.location}</span>`}<span>${srcName(j.source)}</span><span>${j.appliedAt ? 'Applied ' + ago(j.appliedAt) : 'Saved ' + ago(j.addedAt)}</span>${j.nextAt && h`<b class="${j.nextAt < ymd() ? 'warn' : ''}">${j.nextWhat || 'Next step'} ${due(j.nextAt)}</b>`}${j.meetAt && j.stage === 'interview' && h`<b>${date(new Date(j.meetAt))}, ${j.meetAt.slice(11, 16)}</b>`}</div></div>${stageSel(j)}</li>`)}</ul>` : h`<p>${q ? 'Nothing matches that search.' : S.jobs.length ? 'Nothing at this stage.' : 'Search for jobs or add a posting directly.'}</p><div class="row"><a class="btn" href="#find">Find jobs</a></div>`}</section>`;
  },
  resumes() {
    return h`<section class="field band"><h1>Your resumes</h1><div class="drop" id="drop" style="margin-top:20px"><h3>${S.busy.upload ? 'Saving your resume' : 'Drop a PDF here'}</h3><p>PDFs are saved in your local workspace. Review the extracted text and select a default attachment.</p><label class="btn" style="display:inline-flex">Choose a PDF<input type="file" id="r-file" data-chg="file" accept="application/pdf,.pdf" style="position:absolute;opacity:0;width:1px;height:1px;min-height:0"></label></div></section>
    <div class="band grid" style="gap:36px">${S.resumes.length ? S.resumes.map(r => h`<section class="split"><div class="grid" style="align-content:start"><label>Name, as the recruiter sees the file<input id="rn-${r.id}" data-chg="rname" data-id="${r.id}" value="${r.name}"></label><small>${Math.ceil(r.size / 1024)} KB, added ${ago(r.addedAt)}</small><div class="row">${resume(S.me.resumeId)?.id === r.id ? h`<b>Used by default</b>` : h`<button class="alt" data-act="rdef" data-id="${r.id}">Use by default</button>`}<button class="alt" data-act="pdf" data-id="${r.id}">View PDF</button><button class="link" data-act="rdel" data-id="${r.id}">${S.sure === r.id ? 'Press again to delete' : 'Delete'}</button></div>${r.review && h`<pre class="out">${r.review}</pre>`}</div><label>Résumé text · check or edit the first 10 pages<textarea id="rt-${r.id}" data-chg="rtext" data-id="${r.id}" style="min-height:280px" placeholder="No text could be read. Paste your resume text here.">${r.text}</textarea></label></section>`) : h`<p>Choose a PDF up to 10 MB. If it is a scan, paste the text manually.</p>`}</div>`;
  },
  setup() {
    const m = S.me;
    return h`<section class="field band"><h1>Setup</h1></section><div class="band split"><section class="grid" style="align-content:start"><h2>About you</h2><label>Your name<input id="m-name" data-chg="me" data-k="name" value="${m.name}" autocomplete="name"></label><label>Anything to mention in applications<textarea id="m-about" data-chg="me" data-k="about" placeholder="Availability, preferred work hours or portfolio links">${m.about}</textarea></label><div class="g2"><label>Applications a week<input id="m-target" type="number" min="1" max="100" data-chg="me" data-k="target" value="${m.target}"></label><label>Follow up after, in days<input id="m-follow" type="number" min="1" max="30" data-chg="me" data-k="followDays" value="${m.followDays}"></label></div><p class="dim">Moving a job to Applied sets a follow-up date. Edit it in the job details.</p></section>
    <section class="grid"><h2>Local workspace</h2><p>Changes are saved in the private folder next to the app. Anyone who can read that folder can read your data.</p><p>Email drafts and calendar events download as files. Find works immediately. For optional indexed results from LinkedIn, Naukri, Indeed and Unstop, set BRAVE_SEARCH_API_KEY before launching.</p>
    <h2>Your data</h2><p class="dim">A JSON backup includes your profile, saved searches, company notes, applications and résumé PDFs. Keep it private. Restore adds missing records and asks before changing your profile. CSV exports the application list only.</p><div class="row"><button class="alt" data-act="csv">Download spreadsheet (CSV)</button><button class="alt" data-act="backup">Download backup</button><label class="btn alt" style="display:inline-flex">Restore backup<input type="file" id="m-restore-file" data-chg="restore" accept="application/json,.json" style="position:absolute;opacity:0;width:1px;height:1px;min-height:0"></label></div></section></div>`;
  },
};
function render() {
  if (!S.ready) return;
  $('#nav').innerHTML = put(Object.entries(VIEWS).map(([id, n]) => h`<a href="#${id}"${new Raw(S.view === id ? ' aria-current="page"' : '')}>${n}</a>`));

  /* Typing survives a redraw: the focused field keeps its text and cursor. */
  const f = document.activeElement, keep = main.contains(f) && f.id ? { id: f.id, v: f.value, a: f.selectionStart, b: f.selectionEnd, box: f.type === 'checkbox' || f.type === 'file' } : null;
  const checked=S.view==='find'&&$('#f-role')&&document.querySelector('input[name=platform][data-t]')?[...document.querySelectorAll('input[name=platform]:checked')].map(e=>e.value):null;
  const typed = S.view === 'find' ? ['f-role', 'f-loc', 'f-type','f-city',...payFields.map(k=>'f-'+k)].map(id => [$('#' + id), id]).filter(x => x[0] && x[0].dataset.t).map(([e, id]) => [id, e.value]) : [];
  main.innerHTML = put(V[S.view]());
  if(checked){
    for(const box of document.querySelectorAll('input[name=platform]')){box.checked=checked.includes(box.value);box.dataset.t=1;}
    main.querySelector('summary').textContent='Choose platforms · '+checked.length+' selected';
  }
  for (const [id, v] of typed) { const e = $('#' + id); if (e) { e.value = v; e.dataset.t = 1; } }
  if (keep) { const e = document.getElementById(keep.id); if (e) { if (!keep.box && e.value !== keep.v) e.value = keep.v; e.focus({ preventScroll: true }); try { e.setSelectionRange(keep.a, keep.b); } catch {} } }
  updatePay();
}


/* ---------- one job ---------- */
function drawSheet() {
  const j = job(S.open); if (!j) return sheet.close();
  const top = sheet.scrollTop, f = document.activeElement, foc = sheet.contains(f) ? { id: f.id, act: f.dataset.act, k: f.dataset.k } : null;
  const held = [...sheet.querySelectorAll('[data-chg=job],[data-chg=doc]')].filter(e => e.dataset.t && e.id).map(e => [e.id, e.value]);
  const r = resume(j.resumeId), signs = scamSigns(j.jd), docs = j.docs || {}, people = q => 'https://www.linkedin.com/search/results/people/?keywords=' + encodeURIComponent(q);
  const F = (k, label, type = 'text', extra = '') => h`<label>${label}<input id="j-${k}" type="${type}" data-chg="job" data-k="${k}" value="${j[k] || ''}" ${new Raw(extra)}></label>`;
  sheet.innerHTML = put(h`<div class="shead"><div><h2>${j.title}</h2><p>${[j.company, j.location, srcName(j.source)].filter(Boolean).join(', ')}</p></div><button class="alt" data-act="close">Close</button><div class="row" style="grid-column:1/-1">${ext(j.url) && h`<a class="btn" href="${ext(j.url)}" target="_blank" rel="noopener">${j.stage === 'saved' ? 'Open and apply' : 'Open posting'}</a>`}${j.stage === 'saved' && h`<button class="alt" data-act="applied">I have applied</button>`}<div style="width:190px">${stageSel(j,'sheet-stage')}</div></div></div>
  <div class="sbody">
  <section><h2>Job information</h2>${info(j)}
  ${j.company&&h`<div><button class="alt" data-act="employer">View company and notes</button></div>`}<label>Job description<textarea id="j-jd" style="min-height:230px" data-chg="job" data-k="jd" placeholder="Open the posting, copy the whole description and paste it here">${j.jd}</textarea></label>${signs.length > 0 && h`<p class="warn">Check this one before you apply. The posting ${signs.join(', and ')}. Real employers do not charge interns.</p>`}</section>
  ${Object.values(docs).some(Boolean) && h`<section><h2>Saved writing</h2>${Object.entries(docs).map(([k,v])=>h`<label>${k}<textarea id="d-${k}" data-k="${k}" data-chg="doc">${v}</textarea></label>`)}</section>`}
  <section><h2>Ask for a referral</h2><div class="row"><a class="btn alt" href="${people((j.company || j.title) + ' ' + (j.role || ''))}" target="_blank" rel="noopener">Find people there</a><a class="btn alt" href="${people((j.company || j.title) + ' recruiter')}" target="_blank" rel="noopener">Find recruiters</a></div></section>
  <section><h2>Apply by email</h2><div class="g2">${F('email', 'Send to', 'email', 'autocomplete="off"')}<label>Resume to attach<select id="j-resumeId" data-chg="job" data-k="resumeId">${S.resumes.length ? opts(Object.fromEntries(S.resumes.map(x => [x.id, x.name])), r?.id) : h`<option value="">No resume uploaded</option>`}</select></label></div>${F('mailSubject', 'Subject')}<label>Message<textarea id="j-mailBody" data-chg="job" data-k="mailBody" style="min-height:220px">${j.mailBody}</textarea></label><div class="row"><button data-act="eml">Download draft (.eml)</button><button class="link" data-act="copyMail">Copy</button></div><small>${r ? 'Attaches '+r.name+'.pdf.' : 'No PDF attached.'} Open in a compatible mail app and review before sending.</small>${ext(j.draftUrl) && h`<div class="row"><a class="btn" href="${ext(j.draftUrl)}" target="_blank" rel="noopener">Open draft in Gmail</a>${j.stage === 'saved' && h`<button class="alt" data-act="applied">I sent it</button>`}</div>`}</section>
  <section><h2>Next step</h2><div class="g2">${F('nextWhat', 'What')}${F('nextAt', 'When', 'date')}${F('deadline', 'Application deadline', 'date')}</div></section>
  <section><h2>Interview</h2><div class="g2">${F('meetAt', 'Date and time', 'datetime-local')}<div style="align-self:end"><button class="alt" data-act="cal">Download event (.ics)</button></div></div>${ext(j.eventUrl) && h`<a href="${ext(j.eventUrl)}" target="_blank" rel="noopener">Open in Google Calendar</a>`}</section>
  <section><h2>Details</h2><div class="g2">${F('title', 'Title')}${F('company', 'Company')}${F('location', 'Location')}${F('role', 'Role group')}${F('pay', 'Pay or stipend')}${F('contact', 'Contact person')}</div>${F('url', 'Link', 'url')}<label>Notes<textarea id="j-notes" data-chg="job" data-k="notes">${j.notes}</textarea></label></section>
  <section><h2>History</h2><ul class="plain">${[...(j.log || [])].reverse().map(l => h`<li>${date(l.at)}: ${l.text}</li>`)}</ul><div><button class="link warn" data-act="del">${S.sure === j.id ? 'Press again to delete this job' : 'Delete this job'}</button></div></section></div>`);
  sheet.append(tEl);
  for (const [id, v] of held) { const e = document.getElementById(id); if (e && e.value !== v) { e.value = v; e.dataset.t = 1; } }
  sheet.scrollTop = top;
  if (foc) (foc.id ? document.getElementById(foc.id) : foc.act && sheet.querySelector(`[data-act="${foc.act}"]${foc.k ? `[data-k="${foc.k}"]` : ''}`))?.focus({ preventScroll: true });
}
function openJob(id) { S.open = id; S.sure = ''; sheet.innerHTML = ''; if (!sheet.open) sheet.showModal(); drawSheet(); sheet.scrollTop = 0; }
function openAdd() {
  S.open = 'add'; sheet.innerHTML = put(h`<div class="shead"><h2>Add a job</h2><button class="alt" data-act="close">Close</button></div><form class="sbody" data-sub="add"><section><label>Link to the posting<input id="a-url" type="url" placeholder="https://"></label><label>Job description<textarea id="a-jd" placeholder="Paste everything from the posting"></textarea></label><div class="g2"><label>Title<input id="a-title" required></label><label>Company<input id="a-company"></label><label>Location<input id="a-location"></label><label>Role group<input id="a-role" value="${found?.query.role||''}"></label><label>Pay or stipend<input id="a-pay"></label><label>Deadline<input id="a-deadline" type="date"></label><label>Apply by email to<input id="a-email" type="email"></label><label>Status<select id="a-stage">${opts(Object.fromEntries(STAGES), 'saved')}</select></label></div><div><button>Add job</button></div></section></form>`);
  sheet.append(tEl); if (!sheet.open) sheet.showModal(); $('#a-url').focus();
}
const closeSheet = async () => { document.activeElement?.blur?.(); sheet.close(); };
sheet.addEventListener('close', () => { S.open = ''; document.body.append(tEl); render(); });

/* ---------- what each control does ---------- */
const A = {
  addOpen: openAdd, close: closeSheet, open: e => openJob(e.dataset.id),
  stage: e => { S.stage = e.dataset.v; S.q = ''; $('#t-q').value = ''; render(); },
  snooze: e => { saveJob(e.dataset.id, { nextAt: ymd(Date.now() + 3 * DAY) }); render(); },
  applied: () => {setStage(S.open,'applied');drawSheet();},
  ...findActions, ...extras,
  eml: () => {
    const j=job(S.open);
    if (!j.mailBody?.trim()) return toast('Write a message first.');
    emailFile(j,resume(j.resumeId));
  },
  cal: () => {const j=job(S.open); if (!j.meetAt) return toast('Pick the interview date and time first.');calendarFile(j);},
  pdf: e => openPdf(S.resumes.find(r=>r.id===e.dataset.id)),
  copyDoc: e => copy($('#d-' + e.dataset.k).value), copyMail: () => copy($('#j-mailSubject').value + '\n\n' + $('#j-mailBody').value),
  del: async () => { const id = S.open; if (S.sure !== id) { S.sure = id; return drawSheet(); } sheet.close(); S.jobs = S.jobs.filter(j => j.id !== id); render(); if (await persist()) toast('Deleted'); },
  rdef: e => { saveMe({ resumeId: e.dataset.id }); render(); },
  rdel: async e => {
    const id=e.dataset.id;
    if (S.sure!==id) {S.sure=id;return render();}
    S.sure=''; S.resumes=S.resumes.filter(r=>r.id!==id);
    if (S.me.resumeId===id) S.me.resumeId=S.resumes[0]?.id || '';
    for (const j of S.jobs) if (j.resumeId===id) j.resumeId='';
    render(); await persist();
  },
  csv: () => save('job-applications.csv', csv([['Title', 'Company', 'Location', 'Role', 'Platform', 'Status', 'Saved', 'Applied', 'Next step', 'Next date', 'Deadline', 'Pay', 'Contact', 'Email', 'Link', 'Notes'], ...S.jobs.map(j => [j.title, j.company, j.location, j.role, srcName(j.source), stageName(j.stage), ymd(j.addedAt), j.appliedAt ? ymd(j.appliedAt) : '', j.nextWhat, j.nextAt, j.deadline, j.pay, j.contact, j.email, j.url, j.notes])])),
  backup: () => save('kraken-backup.json',JSON.stringify(snapshot())),
};
function save(filename,data) {
  downloadFile(filename,data,filename.endsWith('csv')?'text/csv;charset=utf-8':'application/json');
}
const C = {
  pay:updatePay,
  sort:e=>{
    if(found){found.query.sort=e.value;filterResults();}
  },

  companyProfile:e=>{
    let p=profile(S.company);
    if(e.dataset.k==='website' && e.value.trim() && !ext(e.value)){
      e.value=p.website||'';return toast('Enter a valid http or https website.');
    }
    if(!p.name){p.name=S.company;S.companies.push(p);}
    p[e.dataset.k]=e.value.trim();
    persist();
    if(e.dataset.k==='website')render();
  },
  platform:e=>{e.closest('details').querySelector('summary').textContent='Choose platforms · '+document.querySelectorAll('input[name=platform]:checked').length+' selected';},
  stage: e => { setStage(e.dataset.id,e.value); if (sheet.open) drawSheet(); },
  trackRole: e => {S.trackRole=e.value;render();},
  me: e => { const n = e.type === 'number', v = n ? Math.min(+e.max, Math.max(+e.min, Math.round(+e.value) || +e.min)) : e.value.trim(); if (n) e.value = v; saveMe({ [e.dataset.k]: v }); },
  job: e => { const k = e.dataset.k, j = job(S.open); delete e.dataset.t; if (!j || (j[k] || '') === e.value) return; const p = { [k]: k === 'url' ? ext(e.value) : e.value }; if (k === 'url' && e.value && !p.url) { e.value=j.url || ''; return toast('Use an http or https link.'); } if (k === 'url') p.source = sourceOf(e.value)?.id || 'other'; if (k === 'meetAt' && j.eventUrl) p.eventUrl = ''; if (k === 'nextAt' && e.value && !j.nextWhat) p.nextWhat = 'Follow up'; const s = saveJob(S.open, p); if (['jd', 'url', 'meetAt', 'nextAt'].includes(k)) setTimeout(() => sheet.open && S.open === j.id && drawSheet(), 400); return s; },
  doc: e => { delete e.dataset.t; const j = job(S.open); return j && saveJob(S.open, { docs: { ...(j.docs || {}), [e.dataset.k]: e.value } }); },
  file: e => { const f = e.files[0]; e.value = ''; upload(f); },
  rname: e => {
    const r=S.resumes.find(r=>r.id===e.dataset.id);
    r.name=e.value.trim() || 'Resume';e.value=r.name;persist();
  },
  rtext: e => {
    const r=S.resumes.find(r=>r.id===e.dataset.id);
    r.text=e.value.slice(0,60000);e.value=r.text;persist();
  },
  restore: async e => {
    const file=e.files[0];e.value='';if (!file) return;
    let d;
    try { d=workspace.validate(JSON.parse(await file.text())); }
    catch { return toast('Choose a valid Kraken JSON backup. No changes made.'); }
    const jobs=d.jobs.filter(j=>!job(j.id) && (!j.url || !S.jobs.some(x=>x.url===j.url)));
    const resumes=d.resumes.filter(r=>!S.resumes.some(x=>x.id===r.id));
    if (!confirm(`Add ${plural(jobs.length,'job')} and ${plural(resumes.length,'résumé')}? Existing records will be kept.`)) return;
    if (Object.keys(d.me).length && confirm('Use the profile and search settings from this backup? Cancel keeps your current settings.')) {
      S.me={...BASE,...d.me};
      if(!d.me.discoveryVersion) S.me.sources=[...new Set(['youth','himalayas',...S.me.sources])];
      if(S.me.type==='both') S.me.type='any';
      found=null;
    }
    for(const c of d.companies)if(!profile(c.name).name)S.companies.push(c);
    for(const p of d.searches)if(!S.searches.some(s=>sameQuery(s,p)))S.searches.push(p);
    S.jobs.push(...jobs);S.resumes.push(...resumes);render();
    if (await persist()) toast(`Restored ${plural(jobs.length,'job')} and ${plural(resumes.length,'résumé')}.`);
  },
};
const SUB = { search: runSearch, add: async () => { const g = k => $('#a-' + k).value.trim(), id = await addJob({ url: g('url'), jd: g('jd'), title: g('title'), company: g('company'), location: g('location'), role: g('role'), pay: g('pay'), deadline: g('deadline'), email: g('email') }, g('stage')); if (id) openJob(id); } };
const safe = (fn, e, ev) => Promise.resolve().then(() => fn?.(e, ev)).catch(x => { console.error(x); toast('Something went wrong. Try again.'); });
document.addEventListener('click', ev => { const e = ev.target.closest('[data-act]'); if (e && !e.disabled) safe(A[e.dataset.act], e, ev); });
document.addEventListener('change', ev => { const e = ev.target; if (e.dataset.chg) safe(C[e.dataset.chg], e, ev); });
document.addEventListener('input', ev => { const e = ev.target; e.dataset.t = 1; if(e.id==='company-filter'){S.companyFilter=e.value;render();return;} if(e.id==='filter-results'){filterResults();return;}
  if(e.closest('#search-form, .pay-panel')){updatePay();return;} if (e.dataset.inp === 'q') { S.q = e.value; render(); } });
document.addEventListener('submit', ev => { ev.preventDefault(); safe(SUB[ev.target.dataset.sub], ev.target); });
for (const t of ['dragover', 'dragleave', 'drop']) document.addEventListener(t, ev => { const d = ev.target.closest?.('#drop'); if (t !== 'dragleave') ev.preventDefault(); $('#drop')?.classList.toggle('on', !!d && t === 'dragover'); if (t === 'drop' && d) upload(ev.dataTransfer.files[0]); });
const route = () => { const v = location.hash.slice(1), was = S.view; S.view = Object.hasOwn(VIEWS,v) ? v : 'find'; S.sure = ''; render(); if (was && was !== S.view) scrollTo(0, 0); };
addEventListener('hashchange', route);

async function start() {
  try {
    const data=await workspace.load();
    S.jobs=data.jobs;S.companies=data.companies;S.searches=data.searches;
    S.me={...BASE,...data.me};
    if(!Array.isArray(data.me.sources)||!data.me.discoveryVersion) S.me.sources=[...new Set(['youth','himalayas',...S.me.sources])];
    if(S.me.type==='both')S.me.type='any';
    S.resumes=data.resumes;
    S.ready=true;
    route();
    $('#add').disabled=false;
  } catch (err) {
    $('#save-state').textContent='Unavailable';
    main.innerHTML=put(h`<section class="field band grid"><h1>Open Kraken</h1><p>${location.protocol==='file:' ? 'Double-click Start Kraken.cmd in this folder. Keep its window open while using the app.' : 'Unable to load your data. Check the launcher and private/job-desk.json before trying again.'}</p></section>`);
    console.error(err);
  }
}
start();
}
