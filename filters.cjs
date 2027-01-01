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
function roleMatch(title,query) {
  const words=norm(query).split(' ').filter(w=>w&&!/^(jobs?|and|or|in|for|the|of|role|position)$/.test(w));
  const tokens=norm(title).split(' ');
  return words.length>0&&words.every(w=>tokens.some(t=>t===w||t===w+'s'||w===t+'s'||
    (w.length>3&&['ing','er','ers','ist','or','ship'].some(s=>w+s===t||t+s===w))));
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
return {types,parseFilter,range,lakh,advertised,snippetPay,accepts,roleMatch,typeMatch,employment,queryFor};
})();
if(typeof module!=='undefined') module.exports=krakenFilters;
