'use strict';
// A single local workspace. Only the launcher serves /records.
const workspace = (() => {
  let version, pending = 0, failed = false, queue = Promise.resolve();
  const headers = {'X-Job-Desk':'local'};
  const status = message => { document.querySelector('#save-state').textContent = message; };
  const validId = x => typeof x === 'string' && /^[a-z0-9_-]{1,100}$/i.test(x);
  const stringFields = (obj,keys) => keys.every(k => obj[k] == null || typeof obj[k] === 'string');
  function validate(data) {
    if (data?.app !== 'job-desk' || !Array.isArray(data.jobs)) throw Error('Invalid Kraken backup.');
    const me = data.me ?? {}, resumes = data.resumes ?? [];
    if (!me || typeof me !== 'object' || Array.isArray(me) || !Array.isArray(resumes) ||
        !stringFields(me,['role','type','location','name','about']) ||
        (me.sources && (!Array.isArray(me.sources) || me.sources.some(k=>!sourceById(k)))) ||
        (me.type && !['intern','fresher','both','any','full','part','contract'].includes(me.type)) ||
        (me.target != null && !Number.isFinite(me.target)) || (me.followDays != null && !Number.isFinite(me.followDays)))
      throw Error('Unexpected profile or résumé format.');
    for (const j of data.jobs) {
      if (!validId(j?.id) || typeof j.title !== 'string' || !Number.isFinite(j.addedAt) ||
          !['saved','applied','interview','offer','closed'].includes(j.stage) ||
          !stringFields(j,['company','location','deadline','meetAt','nextAt','role','jd','url']) ||
          (j.log != null && (!Array.isArray(j.log) || j.log.some(x=>!x || !Number.isFinite(x.at)))) ||
          (j.fit && !['have','missing','warnings'].every(k=>Array.isArray(j.fit[k]))))
        throw Error('Unexpected application format.');
    }
    for (const r of resumes) {
      if (!validId(r?.id) || typeof r.name !== 'string' || typeof r.text !== 'string' ||
        typeof r.pdf !== 'string' || !/^JVBERi0[A-Za-z0-9+/=]+$/.test(r.pdf)) throw Error('Unexpected résumé format.');
    }
    for (const records of [data.jobs,resumes]) if (new Set(records.map(x=>x.id)).size !== records.length) throw Error('Duplicate record IDs.');
    const {companies=[],searches=[]}=data;
    if(!Array.isArray(companies)||companies.some(c=>!c||typeof c.name!=='string'||!stringFields(c,['notes','website'])))
      throw Error('Invalid companies.');
    if(!Array.isArray(searches)||searches.some(p=>!p||typeof p.role!=='string'||!Array.isArray(p.sources)||
      !p.sources.every(id=>sourceById(id))||!Array.isArray(p.seen)||!stringFields(p,['city','location','type'])))
      throw Error('Invalid saved searches.');
    return {me,jobs:data.jobs,resumes,companies,searches};
  }
  async function load() {
    const r = await fetch('/records', {headers});
    if (!r.ok) throw Error('Open Kraken with its launcher.');
    const result = await r.json();
    version = result.version;
    const data = validate(result.data);
    status(data.jobs.length||data.resumes.length||data.searches.length||Object.keys(data.me).length?'Saved locally':'Local workspace');
    return data;
  }
  function persist(data) {
    if (!version) return Promise.reject(Error('No workspace loaded.'));
    const body = JSON.stringify(data);
    pending++;
    status('Saving…');
    queue = queue.catch(()=>{}).then(async () => {
      const r = await fetch('/records',{method:'PUT',headers:{...headers,'Content-Type':'application/json','If-Match':version},body});
      if (r.status === 409) throw Error('Another tab saved changes. Download a backup of your edits before reloading.');
      if (r.status === 413) throw Error('Workspace exceeds 100 MB. Back up first, then remove unneeded PDFs.');
      if (!r.ok) throw Error('Check the launcher and available disk space.');
      version = (await r.json()).version;
      failed = false;
      document.querySelector('#note').hidden = true;
    }).catch(err => {
      failed = true;
      const note = document.querySelector('#note');
      note.hidden = false;
      note.textContent = 'Unable to save. ' + err.message;
      throw err;
    }).finally(() => {pending--; status(pending ? 'Saving…' : failed ? 'Unsaved changes' : 'Saved locally');});
    return queue;
  }
  window.addEventListener('beforeunload',e=>{if (pending || failed) {e.preventDefault();e.returnValue='';}});
  return {validate,load,persist};
})();

function downloadFile(filename, data, type) {
  const url = URL.createObjectURL(new Blob([data],{type}));
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function pdfUrl(r) {
  return URL.createObjectURL(new Blob([Uint8Array.from(atob(r.pdf), c=>c.charCodeAt(0))],{type:'application/pdf'}));
}
function openPdf(r) {
  const url = pdfUrl(r);
  window.open(url,'_blank','noopener');
  setTimeout(()=>URL.revokeObjectURL(url),120000);
}
function asBase64(file) {
  return new Promise((resolve,reject)=>{
    const reader = new FileReader();
    reader.onload = ()=>resolve(reader.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
function emailFile(j,r) {
  const encoded = s => {
    const bytes = new TextEncoder().encode(s || '');
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  };
  const wrap = s => s.match(/.{1,76}/g)?.join('\r\n') || '';
  const boundary = 'kraken-' + crypto.randomUUID();
  const lines = ['X-Unsent: 1','To: ' + (j.email || '').replace(/[\r\n]/g,''),
    'Subject: =?UTF-8?B?' + encoded(j.mailSubject || j.title) + '?=', 'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="' + boundary + '"','','--' + boundary,
    'Content-Type: text/plain; charset=utf-8','Content-Transfer-Encoding: base64','',wrap(encoded(j.mailBody))];
  if (r) lines.push('--' + boundary,'Content-Type: application/pdf','Content-Transfer-Encoding: base64',
    'Content-Disposition: attachment; filename="' + (r.name.replace(/[^\w .()-]/g,'_') || 'resume') + '.pdf"','',wrap(r.pdf));
  lines.push('--' + boundary + '--','');
  downloadFile('application.eml',lines.join('\r\n'),'message/rfc822');
}
function calendarFile(j) {
  const esc = s => s.replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/[,;]/g,'\\$&');
  const stamp = d => d.toISOString().replace(/[-:]/g,'').replace(/\.\d+Z/,'Z');
  const start = new Date(j.meetAt);
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Kraken//Local//EN','BEGIN:VEVENT',
    'UID:'+j.id+'@job-desk.local','DTSTAMP:'+stamp(new Date()),'DTSTART:'+stamp(start),
    'DTEND:'+stamp(new Date(+start+3600000)),'SUMMARY:'+esc([j.title,j.company].filter(Boolean).join(' at ')),
    'BEGIN:VALARM','TRIGGER:-PT1H','ACTION:DISPLAY','DESCRIPTION:Interview','END:VALARM','END:VEVENT','END:VCALENDAR',''];
  downloadFile('interview.ics',lines.join('\r\n'),'text/calendar');
}
