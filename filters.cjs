'use strict';
const krakenFilters=(()=>{
// Comparisons use the same currency and time basis. Missing bounds stay unknown.
const factors = {monthly:12,annual:1,weekly:52,fortnightly:26,lpa:100000};
const types=['any','intern','full','part','contract','fresher'];
const currencies=['INR','USD','EUR','GBP','CAD','AUD'];
function parseFilter(input) {
  const op=input.op||'any';
  if(op==='any')return null;
  const {currency,period}=input;
  if(!['gt','lt'].includes(op)||!currencies.includes(currency)||!['annual','monthly','lpa'].includes(period)||
      (period==='lpa'&&currency!=='INR')||!/^\d{1,10}(?:\.\d{1,2})?$/.test(String(input.amount))) throw Error('Invalid compensation filter');
  const value=Math.round(Number(input.amount)*factors[period]*100);
  if(!Number.isSafeInteger(value))throw Error('Invalid compensation filter');
  return {op,currency,value};
}
function range(currency,period,min,max){
  if(!currency||!Object.hasOwn(factors,period))return null;
  function annual(v){
    if(v==null||v===''||!/^\d+(?:\.\d+)?$/.test(String(v)))return null;
    return Math.round(Number(v)*factors[period]*100);
  }
  const lo=annual(min),hi=annual(max);
  if((lo===null&&hi===null)||(lo!==null&&hi!==null&&lo>hi))return null;
  return {currency:String(currency).toUpperCase(),lo,hi};
}
function lakh(value){
  const m=String(value??'').trim().match(/^(\d+(?:\.\d+)?)\s*(?:[-–]\s*(\d+(?:\.\d+)?))?$/);
  return m?range('INR','lpa',m[1],m[2]??m[1]):null;
}
function advertised(text){
  const value=String(text||'').trim();
  if(/^unpaid$/i.test(value))return range('INR','monthly',0,0);
  const tokens=value.match(/₹|INR|USD|EUR|GBP|€|£|US\$|Rs\.?/gi)||[];
  const currencyCode=s=>({'₹':'INR','RS':'INR','RS.':'INR','US$':'USD','€':'EUR','£':'GBP'})[s.toUpperCase()]||s.toUpperCase();
  if(new Set(tokens.map(currencyCode)).size>1)return null;
  const m=value.match(/^(₹|INR|USD|EUR|GBP|€|£|US\$|Rs\.?)\s*([\d,]+(?:\.\d+)?)\s*(?:[-–—]\s*(?:₹|INR|USD|EUR|GBP|€|£|US\$|Rs\.?)?\s*([\d,]+(?:\.\d+)?))?\s*(?:\/|per\s+)(month|year|week|annum)$/i);
  if(!m)return null;
  const currency=currencyCode(m[1]);
  const period=({month:'monthly',week:'weekly',year:'annual',annum:'annual'})[m[4].toLowerCase()];
  return range(currency,period,m[2].replaceAll(',',''),(m[3]||m[2]).replaceAll(',',''));
}
// Only accept amounts that include both a currency and a payment period.
function snippetPay(text){
  const value=String(text||'');
  const match=value.match(/(?:₹|Rs\.?|INR|USD|GBP|EUR|£|€)\s*[\d,]+(?:\.\d+)?\s*(?:[-–—]\s*[\d,]+(?:\.\d+)?)?\s*(?:\/|per\s+)(?:month|year|week|annum)\b/i);
  if(match&&!/(?:up to|from|over|under|[-–—])\s*$/i.test(value.slice(0,match.index)))return {pay:match[0],comp:advertised(match[0])};
  const salary=value.match(/(?:₹|INR|Rs\.?)\s*(\d+(?:\.\d+)?\s*(?:[-–]\s*\d+(?:\.\d+)?)?)\s*(?:LPA|lakhs?\s*(?:p\.?a\.?|per annum))\b/i);
  if(salary&&!/(?:up to|from|over|under|[-–—])\s*$/i.test(value.slice(0,salary.index)))return {pay:salary[0],comp:lakh(salary[1])};
  return {};
}
function accepts(r,f) {
  if(!f)return true;
  if(!r||r.currency!==f.currency||!Number.isFinite(f.value))return false;
  if([r.lo,r.hi].some(v=>v!=null&&(!Number.isSafeInteger(v)||v<0)))return false;
  if(r.lo!=null&&r.hi!=null&&r.lo>r.hi)return false;
  if(f.op!=='gt'&&f.op!=='lt')return false;
  return f.op==='gt' ? Number.isFinite(r.lo)&&r.lo>f.value : Number.isFinite(r.hi)&&r.hi<f.value;
}
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\u2010-\u2015_]/g,'-')
  .replace(/\bcyber[\s-]+security\b/g,'cybersecurity').replace(/\b(front|back)[ -]+end\b/g,'$1end')
  .replace(/\bfull[- ]stack\b/g,'fullstack').replace(/\bhuman resources?\b/g,'hr')
  .replace(/\bux\s*\/\s*ui\b/g,'ui ux').replace(/[^\p{L}\p{N}+#]+/gu,' ').trim();
const internship=/\b(interns?|internships?|apprentice|apprenticeship)\b/i;
const entry=/\b(new grad(?:uate)?|graduate|junior|trainee|freshers?|entry[- ]level|associate|campus|early career|[a-z]+ I)\b/i;
// Match the occupation in the title. Only a missing qualifier may come from the posting.
const words=s=>norm(s).split(' ').filter(w=>w&&!/^(jobs?|and|or|in|for|the|of|role|position)$/.test(w));
const equivalent=(w,t)=>t===w||t===w+'s'||w===t+'s'||
  (w.length>3&&['ing','er','ers','ist','or','ship'].some(s=>w+s===t||t+s===w));
const contains=(tokens,w)=>tokens.some(t=>equivalent(w,t));
const cyber=/\b(?:cybersecurity|infosec|appsec|(?:information|network|application|cloud|product|endpoint|identity|data|digital workforce|computer|it|software|api|web|infrastructure|email|internet) security|security (?:testing|software|operations|engineering|automation)|malware|threat (?:protection|detection)|penetration testing)\b/;
function concepts(text,title=false) {
  const s=norm(text), tokens=s.split(' ');
  // Keep list punctuation from joining unrelated words into a domain phrase.
  const phrases=title?s:norm(text.replace(/[,;:|]/g,' boundary '));
  if(cyber.test(phrases)||(title&&/\bsecurity (?:qa|test|engineer|analyst|architect|researcher)\b/.test(s)&&!/\b(physical|facility|building|site|guard)\b/.test(s)))tokens.push('cybersecurity');
  if(/\b(quality assurance|quality engineer(?:ing)?|test (?:automation|engineer(?:ing)?)|software test(?:ing|er)?|tester|sdet|testing and automation|automation testing)\b/.test(s))tokens.push('qa');
  if(tokens.includes('sdet'))tokens.push('engineer');
  return tokens;
}
function titlePlan(title,query){
  const required=words(query.replace(/\bquality[ -]assurance\b/gi,'qa').replace(/\b(?:infosec|information security)\b/gi,'cybersecurity'));
  if(!required.length)return null;
  const tokens=concepts(title,true);
  if(required.includes('engineer')&&!required.includes('manager')&&tokens.includes('manager')&&!tokens.includes('engineer'))return null;
  const missing=required.filter(w=>!contains(tokens,w));
  if(!missing.length){
    const literal=words(title);
    return {rank:words(query).every(w=>contains(literal,w))?0:1};
  }
  // Never let a generic title or a mention of another team stand in for a role.
  if(missing.length!==1||required.length<2)return null;
  const term=missing[0];
  if(/^(qa|engineers?|developer|manager|intern(ship)?|analyst|designer|specialist|consultant|tester|director|lead|senior|junior|remote|assistant|associate|sdet|fresher|trainee|architect|accountant|recruiter|nurse|teacher|writer|administrator)$/.test(term))return null;
  if(term==='cybersecurity'&&!tokens.includes('qa')&&required.every(w=>/^(cybersecurity|engineer|intern|manager|analyst|specialist|consultant|senior|junior|lead)$/.test(w)))return null;
  return {rank:2,term};
}
const roleMatch=(title,query)=>titlePlan(title,query)?.rank<2;
function matchPosting(j,query) {
  const plan=titlePlan(j.title,query);
  if(!plan)return null;
  if(plan.rank===0)return {rank:0};
  if(plan.rank===1)return {rank:1,reason:'Related title'};
  let fallback=null;
  for(const field of [j.skills,j.excerpt,j.jd]){
    if(!field)continue;
    for(const line of field.split(/\n+|(?<=[.!?])\s+/)){
      if(!contains(concepts(line),plan.term))continue;
      const pos=plan.term==='cybersecurity'?line.search(/cyber[\s-]*security|infosec|appsec|security|malware|threat|penetration/i):line.toLowerCase().indexOf(plan.term);
      const start=Math.max(0,pos-55);
      const quote=(start?'…':'')+line.slice(start,start+155).trim()+(line.length>start+155?'…':'');
      if(plan.term==='cybersecurity'&&!/\b(security testing|security software|threat detection|malware|penetration testing|firewalls?|security tests?|security validation)\b/i.test(line)){
        fallback??={rank:3,reason:'Industry or product mentioned · '+quote};
      }else return {rank:2,reason:'In the posting · '+quote};
    }
  }
  return fallback;
}
function employment(kind,title='') {
  const text=String(kind||'').replace(/_/g,' ');
  if(internship.test(title)||internship.test(text))return 'intern';
  if(/\b(part[ -]?time)\b/i.test(text+' '+title))return 'part';
  if(/\b(contract(?:or|ual)?|freelance|temporary)\b/i.test(text+' '+title))return 'contract';
  if(/\bfull[ -]?time\b/i.test(text+' '+title))return 'full';
  return '';
}
function typeMatch(j,type) {
  const kind=employment(j.kind,j.title);
  if(type==='any')return true;
  if(type==='fresher')return kind!=='intern'&&
    (entry.test(j.title)||/^0\b|entry[- ]level/i.test(j.experience||''));
  return kind===type;
}
function queryFor(role,type) {
  let q=role.trim();
  if(type!=='any')q=q.replace(/\b(interns?|internships?|fresher|full[ -]?time|part[ -]?time|contract(?:or)?)\b/gi,' ').replace(/\s+/g,' ').trim();
  return q||role.trim();
}
return {types,parseFilter,range,lakh,advertised,snippetPay,accepts,roleMatch,titlePlan,matchPosting,typeMatch,employment,queryFor};
})();
if(typeof module!=='undefined') module.exports=krakenFilters;
