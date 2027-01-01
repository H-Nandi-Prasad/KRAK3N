'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {search}=require('../search.cjs');
const {matchPosting}=require('../filters.cjs');

test('different role labels can describe the same occupation and domain',()=>{
  for(const q of ['CyberSecurity QA','cyber security QA engineer','cyber-security quality assurance engineer']){
    assert.equal(matchPosting({title:'Test Engineer – Network Security'},q).rank,1);
    assert.equal(matchPosting({title:'SDET, Malware and Threat Protection'},q).rank,1);
    assert.equal(matchPosting({title:'Quality Assurance Engineer',jd:'Perform security testing.'},q).rank,2);
    assert.equal(matchPosting({title:'Senior QA Engineer',jd:'We build identity security products.'},q).rank,3);
    assert.equal(matchPosting({title:'QA Engineer',jd:'Ensure physical security of the facility.'},q),null);
    assert.equal(matchPosting({title:'QA Engineer',jd:'Test financial applications.'},q),null);
    assert.equal(matchPosting({title:'QA Engineer',jd:'Collaborate with infrastructure, security and HR.'},q),null);
    assert.equal(matchPosting({title:'Cybersecurity Engineer',jd:'Collaborate with QA.'},q),null);
    assert.equal(matchPosting({title:'Sales Executive',jd:'We hire QA engineers in cybersecurity.'},q),null);
  }
  assert.equal(matchPosting({title:'Cybersecurity QA Engineer'},'CyberSecurity QA').rank,0);
  assert.equal(matchPosting({title:'Security Guard'},'cybersecurity'),null);
  assert.equal(matchPosting({title:'Senior Manager, Test Engineering – Cloud Security'},'cybersecurity qa engineer'),null);
  assert.equal(matchPosting({title:'Data Analyst',skills:'SQL, Python'},'Python data analyst').rank,2);
  assert.equal(matchPosting({title:'Teacher',excerpt:'Teach mathematics to primary students.'},'mathematics teacher').rank,2);
});

test('alternate provider queries keep keyword evidence, type, location, deduplication and strict pay',async t=>{
  const seen=[];
  t.mock.method(global,'fetch',async url=>{
    const u=new URL(url),q=u.searchParams.get('q');
    seen.push([q,u.searchParams.get('country'),u.searchParams.get('employment_type')]);
    const job={title:'Quality Assurance Engineer',description:'Run security testing tools.',applicationLink:'https://example.com/jobs/1',
      companyName:'Example',employmentType:'Full Time',currency:'INR',salaryPeriod:'monthly',minSalary:10001,maxSalary:12000};
    return Response.json({jobs:q.includes('cybersecurity')?[]:[job,
      {...job,applicationLink:job.applicationLink+'a',description:'Retail inventory'},
      {...job,applicationLink:job.applicationLink+'b',employmentType:'Intern'},
      {...job,applicationLink:job.applicationLink+'c',minSalary:10000},
      {...job,applicationLink:job.applicationLink+'d',minSalary:null}]});
  });
  const query={role:'CyberSecurity QA engineer',country:'India',sources:['himalayas'],type:'full',op:'gt',currency:'INR',period:'monthly',amount:10000};
  const r=await search(query);
  assert.equal(r.rows.length,1);
  assert.match(r.rows[0].match.reason,/security testing/);
  assert(seen.some(([q])=>q==='quality assurance'));
  assert(seen.every(([,country,type])=>country==='India'&&type==='Full Time'));
  assert.equal((await search({...query,op:'lt',amount:12000})).rows.length,0);
});

test('employer details are fetched for a qualified title and only in the selected location',async t=>{
  const calls=[];
  t.mock.method(global,'fetch',async url=>{
    if(url.includes('api.lever.co'))return Response.json([]);
    if(url.includes('smartrecruiters'))return Response.json({content:[]});
    if(url.endsWith('/jobs/1')){
      calls.push(url);
      return Response.json({id:1,content:'&lt;p&gt;Perform security testing.&lt;/p&gt;'});
    }
    const job={id:1,location:{name:'Pune, India'},title:'QA Engineer',absolute_url:'https://example.org/jobs/1'};
    return Response.json({jobs:url.endsWith('/rubrik/jobs')?[job,
      {...job,id:2,location:{name:'London, UK'}},{...job,id:3,title:'Accountant'},
      {...job,id:4,title:'Test Engineer - Network Security',absolute_url:'https://example.org/jobs/4'}]:[]});
  });
  const r=await search({role:'CyberSecurity QA',country:'India',city:'Pune',sources:['career']});
  assert.deepEqual(r.rows.map(j=>j.match.rank),[1,2]);
  assert.equal(calls.length,1);
  assert.equal(r.rows[1].jd,'Perform security testing.');
});
