'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {range,lakh,advertised,accepts,parseFilter,roleMatch,typeMatch,snippetPay}=require('../filters.cjs');
const {search,details}=require('../search.cjs');
const {liveLinks}=require('../lib.js');
const filter=(op,amount,period='monthly',currency='INR')=>parseFilter({op,amount,period,currency});
test('exclusive limits require the whole range to qualify',()=>{
  const band=advertised('₹ 10,000 - 12,000 /month');
  assert(accepts(band,filter('gt',9999)));
  assert(accepts(band,filter('lt',12001)));
  for(const threshold of [10000,11000,12000]){
    assert(!accepts(band,filter('gt',threshold)));
    assert(!accepts(band,filter('lt',threshold)));
  }
});
test('yearly, monthly, lakh conversion, currencies and missing bounds',()=>{
  const salary=advertised('₹ 3,00,000 - 6,00,000 /year');
  assert.deepEqual(salary,lakh('3 - 6'));
  assert(!accepts(salary,filter('gt',25000)));
  assert(accepts(salary,filter('gt',2.99,'lpa')));
  assert(!accepts(salary,filter('lt',10,'annual','USD')));
  assert(!accepts(range('INR','monthly',null,5000),filter('gt',1000)));
  assert(!accepts(range('INR','monthly',5000,null),filter('lt',10000)));
  assert(accepts(null,null));
  assert(!accepts(advertised('Competitive salary'),filter('gt',0)));
  assert(!accepts(advertised('₹ 1200 /hour'),filter('gt',1)));
  assert(accepts(advertised('Unpaid'),filter('lt',1)));
  assert(!accepts(advertised('Unpaid'),filter('gt',0)));
  assert.throws(()=>filter('gt',''));
  assert.throws(()=>filter('lt',1,'lpa','USD'));
});
test('board snippets need a specific currency, amount and time basis',()=>{
  assert.equal(snippetPay('15,000 vacancies').comp,undefined);
  assert.equal(snippetPay('Up to ₹60,000 per month').comp,undefined);
  assert.deepEqual(snippetPay('Salary INR 5-8 LPA').comp,lakh('5-8'));
});
test('enforce keywords and explicit type independently of provider ranking',()=>{
  assert(roleMatch('Software Engineering Intern','software engineer'));
  assert(roleMatch('Human Resources Specialist','HR'));
  assert(!roleMatch('Graphic Designer','Data analyst'));
  assert(!roleMatch('Chairman','HR'));
  assert(!typeMatch({title:'Legal Intern',kind:'Full-time'},'full'));
  assert(!typeMatch({title:'Accountant'},'full'));
  assert(typeMatch({title:'Nurse',kind:'PART_TIME'},'part'));
  assert(typeMatch({title:'Tutor',kind:'Contractual'},'contract'));
});
test('search uses the form only, excluding related roles, wrong types and missing pay',async t=>{
  t.mock.method(global,'fetch',async (url,opts)=>{
    assert.deepEqual(JSON.parse(opts.body),{query:'Teacher',page:1,type:'full-time'});
    const good={city:'Pune',company:'Example',title:'Math Teacher',type:'full-time',salaryLakhsPerYear:'3-4'};
    return Response.json({results:[good,{...good,title:'School Principal'},{...good,type:'part-time'},
      {...good,salaryLakhsPerYear:null},{...good,salaryLakhsPerYear:'2-5'}].map((j,i)=>({...j,id:i,url:'https://www.youth4work.com/example/jobs/'+i}))});
  });
  const r=await search({role:'Teacher',type:'full',op:'gt',amount:2,period:'lpa',currency:'INR',country:'India',sources:['youth']});
  assert.equal(r.rows.length,1);
  assert.equal(r.rows[0].ref,'0');
  assert.equal(r.reports[0].unknown,1);
});
function card(i,title='Graphic Designer',type='internship'){
  return '<div id="individual_internship_'+i+'" data-href="/'+type+'/detail/example-'+(1700000000+i)+'">'+
    '<a class="job-title-href">'+title+'</a><p class="company-name">Example</p>'+
    '<div class="row-1-item locations"><span>Pune</span></div><span class="stipend">₹ 10,000 /month</span></div>';
}
test('Internshala keyword results only allow posting links and apply the threshold',async t=>{
  t.mock.method(global,'fetch',async url=>{
    assert.match(url,/internshala\.com\/internships\/keywords-graphic%20designer\//);
    return new Response(card(1)+card(2,'Tutor')+card(3).replace('/internship/detail/','https://invalid.example/'));
  });
  const q={role:'Graphic Designer',type:'intern',sources:['internshala'],country:'India',currency:'INR',op:'lt',period:'monthly'};
  const r=await search({...q,amount:11000});
  assert.equal(r.rows.length,1);
  assert.equal((await search({...q,amount:10000})).rows.length,0);
  await assert.rejects(details({source:'internshala',ref:'https://example.com/'}));
});
test('schedule verification continues where the previous batch stopped',async t=>{
  t.mock.method(global,'fetch',async url=>{
    if(url.includes('/jobs/keywords-')) return new Response(Array.from({length:8},(_,i)=>card(i,'Teacher','job')).join(''));
    const e=url.endsWith('7')?'PART_TIME':'FULL_TIME';
    return new Response('<script type="application/ld+json">'+JSON.stringify({'@type':'JobPosting',employmentType:e})+'</script>');
  });
  const q={role:'Teacher',type:'full',sources:['internshala']};
  const first=await search(q);
  assert.equal(first.rows.length,6);
  const more=await search({...q,page:2,internCursor:first.internCursor});
  assert.equal(more.rows.length,1);
  assert.equal(more.next.length,0);
});
test('board links reflect employment type instead of defaulting to entry level',()=>{
  assert.equal(new URL(liveLinks('Nurse','Pune','full',30).linkedin).searchParams.get('f_JT'),'F');
  assert(liveLinks('Nurse','Pune','intern',30).internshala.includes('/internships/'));
  assert(liveLinks('Nurse','Pune','full',30).naukri.includes('nurse-full-time-jobs-in-pune'));
});

test('stipend filtering excludes equality, absent minimum, malformed and mixed-currency pay',()=>{
  const over=filter('gt',5000);
  const rejected=[advertised('₹ 5,000 - 15,000 /month'),advertised('₹ 5,001 - USD 6,000 /month'),
    advertised('₹ 5,000 /month'),range('INR','monthly',null,12000),
    {lo:'6000001',hi:8000000,currency:'INR'},{lo:7000000,hi:6000000,currency:'INR'}];
  for(const item of rejected)assert.equal(accepts(item,over),false);
  assert.equal(accepts(advertised('₹ 5,000.01 /month'),over),true);
});
test('the browser and server use identical comparisons when filtering a loaded list',()=>{
  const vm=require('node:vm');
  const code=require('node:fs').readFileSync(require.resolve('../filters.cjs'),'utf8');
  const browser=vm.runInNewContext(code+';krakenFilters');
  const pay=['₹ 2,000 /month','₹ 5,000 - 8,000 /month','₹ 6,000 /month','Competitive'].map(advertised);
  const apply=op=>pay.filter(item=>browser.accepts(item,filter(op,5000)));
  assert.deepEqual(apply('gt'),[pay[2]]);
  assert.deepEqual(apply('lt'),[pay[0]]);
  assert.equal(pay.filter(item=>browser.accepts(item,null)).length,4);
});
