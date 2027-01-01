const {test}=require('node:test');
const assert=require('node:assert/strict');
const {matches,search,details,https,plain}=require('../search.cjs');
test('titles and job type are independent of industry',()=>{
  assert(matches('Retail Sales Intern','sales','intern'));
  assert(matches('Junior Accountant','accountant','fresher'));
  assert(matches('Senior Maths Teacher','maths teacher','any'));
  assert(!matches('Internal auditor','auditor','intern'));
  assert(!matches('Pastry Chef','accountant','any'));
});
test('reject non-HTTPS URLs and turn descriptions into plain text',()=>{
  assert.equal(https('javascript:alert(1)'),'');
  assert.equal(plain('&lt;p&gt;Hiring&lt;/p&gt;'),'Hiring');
});
test('without a board key, use links only',async()=>{
  const r=await search({role:'designer',sources:['linkedin']});
  assert.equal(r.reports[0].note,'Direct link only');
  assert.deepEqual(r.rows,[]);
});
test('isolate source errors, filter expired listings, keep original application link',async t=>{
  const url='https://himalayas.app/companies/example/jobs/chef?utm_source=api';
  t.mock.method(global,'fetch',async u=>{
    if(u.includes('youth4work'))throw Error('offline');
    const item={title:'Chef',applicationLink:url,companySlug:'example'};
    return Response.json({jobs:[item,{...item,applicationLink:url+'2',expiryDate:1}]});
  });
  const r=await search({role:'chef',country:'India',sources:['youth','himalayas']});
  assert.equal(r.rows.length,1);
  assert.equal(r.rows[0].url,url);
  assert(r.reports.some(x=>x.failed));
});
test('ignore untrusted job references',async()=>{
  await assert.rejects(details({source:'career',ref:'http://localhost/1'}));
});
test('indexed boards only admit real listing paths on the chosen domain',async t=>{
  const urls=['https://www.linkedin.com/jobs/view/9999999999','https://www.linkedin.com/jobs/search/','https://example.org/jobs/view/9999999999'];
  t.mock.method(global,'fetch',async()=>Response.json({web:{results:urls.map(url=>({url,title:'Acme hiring Librarian'}))}}));
  const r=await search({role:'librarian',sources:['linkedin']},'fixture');
  assert.deepEqual(r.rows.map(j=>j.url),[urls[0]]);
});
