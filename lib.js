/* Pure helpers: platforms, link checks, dates read from links, parsing. No DOM here. */
const DAY = 864e5;
const SOURCES = [
  {id:'youth',name:'Youth4work',hosts:['youth4work.com'],item:/\/jobs\/\d+/},
  {id:'himalayas',name:'Himalayas',hosts:['himalayas.app'],item:/\/companies\/[^/]+\/jobs\//},
  { id: 'linkedin', name: 'LinkedIn', hosts: ['linkedin.com'], item: /\/jobs\/view\//, site: 'site:linkedin.com/jobs/view' },
  { id: 'naukri', name: 'Naukri', hosts: ['naukri.com'], item: /\/job-listings-/, site: 'site:naukri.com/job-listings' },
  { id: 'indeed', name: 'Indeed', hosts: ['indeed.com'], item: /\/(viewjob|rc\/clk|job\/|pagead\/)/, site: 'site:in.indeed.com/viewjob' },
  { id: 'internshala', name: 'Internshala', hosts: ['internshala.com'], item: /\/(internship|job)\/detail\//, site: 'site:internshala.com/internship/detail' },
  { id: 'unstop', name: 'Unstop', hosts: ['unstop.com'], item: /\/(internships|jobs)\/[^/]*-\d{5,}/, site: 'site:unstop.com/internships' },
  { id: 'career', name: 'Company career pages', hosts: ['greenhouse.io', 'lever.co', 'ashbyhq.com', 'myworkdayjobs.com', 'smartrecruiters.com', 'workable.com', 'zohorecruit.com', 'zohorecruit.in', 'keka.com', 'darwinbox.in'],
    item: /greenhouse\.io\/[^/]+\/jobs\/\d+|lever\.co\/[^/]+\/[0-9a-f-]{30,}|ashbyhq\.com\/[^/]+\/[0-9a-f-]{30,}|myworkdayjobs\.com\/.*\/job\/|smartrecruiters\.com\/[^/]+\/\d+|workable\.com\/.*\/j\/|zohorecruit\.(com|in)\/jobs\/.*\d{6,}|keka\.com\/careers\/jobdetails\/|darwinbox\.in\/.*job/i,
    site: 'site:job-boards.greenhouse.io OR site:jobs.lever.co OR site:myworkdayjobs.com OR site:jobs.ashbyhq.com' },
];
const sourceById = id => SOURCES.find(s => s.id === id);
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'any';
const hash = s => { let a = 5381, b = 52711; for (const c of String(s)) { const n = c.codePointAt(0); a = (a * 33) ^ n; b = (b * 31) ^ n; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };

function safeUrl(u) {
  try { const x = new URL(String(u).trim()); return x.protocol === 'https:' || x.protocol === 'http:' ? x : null; } catch { return null; }
}
function sourceOf(u) {
  const x = safeUrl(u); if (!x) return null;
  return SOURCES.find(s => s.hosts.some(h => x.hostname === h || x.hostname.endsWith('.' + h))) || null;
}
/* One posting, one address: drops tracking so the same job is never listed twice. */
function canon(u) {
  const x = safeUrl(u); if (!x) return '';
  x.protocol = 'https:'; x.hash = '';
  const s = sourceOf(u);
  if (s?.id === 'linkedin') { const m = x.pathname.match(/\/jobs\/view\/(?:.*?-)?(\d{6,})\/?$/); if (m) return 'https://www.linkedin.com/jobs/view/' + m[1]; }
  if (s?.id === 'indeed') { const jk = x.searchParams.get('jk') || x.searchParams.get('vjk'); x.search = jk ? '?jk=' + encodeURIComponent(jk) : ''; return x.href; }
  if (s && s.id!=='career') x.search = '';
  if (s?.id === 'unstop') { x.hostname = 'unstop.com'; x.pathname = x.pathname.replace(/\/amp\/?$/, ''); }
  if (s?.id === 'career') x.pathname = x.pathname.replace(/\/apply\/?$/, '');
  if (!s) for (const k of [...x.searchParams.keys()]) if (/^(utm_|ref|trk|src|gh_src)/i.test(k)) x.searchParams.delete(k);
  return x.href.replace(/\/$/, '');
}
const isPosting = (u, id) => { const s = sourceOf(u); return !!s && (!id || s.id === id) && s.item.test(String(u)); };

/* Naukri and Internshala put the posting date in the link, so it can be read, not guessed. */
function postedFromUrl(u, now = Date.now()) {
  const id = sourceOf(u)?.id, p = safeUrl(u)?.pathname || '';
  let t = NaN;
  if (id === 'naukri') { const m = p.match(/-(\d\d)(\d\d)(\d\d)\d{6}$/); if (m && +m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) t = new Date(2000 + +m[3], +m[2] - 1, +m[1]).getTime(); }
  if (id === 'internshala') { const m = p.match(/(\d{10})\/?$/); if (m) t = +m[1] * 1000; }
  return t > now - 15 * 365 * DAY && t < now + 2 * DAY ? t : null;
}
/* LinkedIn numbers its postings in order; the low ones are long closed. */
const LINKEDIN_OLD = 4.2e9;
function looksClosed(item, now = Date.now()) {
  if (item.postedAt) return now - item.postedAt > 60 * DAY;
  const m = String(item.url).match(/linkedin\.com\/jobs\/view\/(\d+)/);
  return !!m && +m[1] < LINKEDIN_OLD;
}

function parseTitle(title, id) {
  const t = String(title || '').replace(/\s*\|\s*(LinkedIn|Unstop|Internshala|Naukri\.com|Indeed.*)\s*$/i, '').replace(/\s+/g, ' ').trim();
  let m;
  if (id === 'linkedin' && (m = t.match(/^(.+?) hiring (.+?)(?: in (.+))?$/i))) return { company: m[1], title: m[2], location: m[3] || '' };
  if (id === 'naukri') { const p = t.split(' - '), i = p.findIndex(x => /\d+ to \d+ years?/i.test(x)); if (i >= 3) return { title: p.slice(0, i - 2).join(' - '), location: p[i - 2].replace(/,(?=\S)/g, ', '), company: p[i - 1] }; }
  if (m = t.match(/^(.+?) at (.+)$/i)) return { title: m[1], company: m[2], location: '' };
  return { title: t, company: '', location: '' };
}
function readJson(text) {
  const t = String(text || ''), tries = [t, (t.match(/```(?:json)?\s*([\s\S]*?)```/) || [])[1]];
  for (const [o, c] of ['[]', '{}']) { const a = t.indexOf(o), b = t.lastIndexOf(c); if (a >= 0 && b > a) tries.push(t.slice(a, b + 1)); }
  for (const x of tries) if (x) try { return JSON.parse(x); } catch {}
  return null;
}
const str = (v, n = 200) => typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, n) : '';
const roleWords = r => String(r).toLowerCase().split(/[^a-z0-9+#.]+/).filter(w => w.length > 2 && !/^(intern|internship|job|jobs|and|the|for|role)$/.test(w));

/* Only links the search itself returned count as confirmed. Claude's list adds detail to them. */
function mergeSearch(text, sources, src, role, now = Date.now()) {
  const found = new Map(), out = new Map(), words = roleWords(role);
  for (const s of sources || []) if (isPosting(s.url, src.id)) found.set(canon(s.url), s);
  const list = readJson(text), rows = Array.isArray(list) ? list : Array.isArray(list?.jobs) ? list.jobs : [];
  const add = (url, title, more, confirmed) => {
    const p = parseTitle(found.get(url)?.title || title, src.id), posted = postedFromUrl(url, now), said = Date.parse(more.posted || '');
    const it = { url, source: src.id, title: str(more.title) || p.title || 'Untitled posting', company: str(more.company, 120) || p.company, location: str(more.location, 120) || p.location, pay: str(more.pay, 80), postedAt: posted || (said > now - 5 * 365 * DAY && said < now + DAY ? said : null), dateFrom: posted ? 'link' : said ? 'search' : '', confirmed };
    it.old = looksClosed(it, now); out.set(url, it);
  };
  for (const r of rows) { if (!r || !isPosting(r.url, src.id)) continue; const u = canon(r.url); if (!out.has(u)) add(u, str(r.title), r, found.has(u)); }
  for (const [u, s] of found) if (!out.has(u) && (!words.length || words.some(w => String(s.title).toLowerCase().includes(w) || u.toLowerCase().includes(w)))) add(u, s.title, {}, true);
  return [...out.values()].filter(i => !tooSenior(i.title, role));
}
/* Indeed's connector answers in Markdown, one "**Label:** value" per line. */
function indeedRows(text) {
  return String(text || '').split(/(?=\*\*Job Title:\*\*)/).map(b => {
    const g = k => { const v = (b.match(new RegExp('\\*\\*' + k + ':\\*\\*[ \\t]*(.*)')) || [])[1]?.trim() || ''; return /^(N\/A|None)$/i.test(v) ? '' : v; };
    const url = safeUrl(g('View Job URL'))?.href, posted = Date.parse(g('Posted on'));
    return url && g('Job Title') ? { url, source: 'indeed', title: str(g('Job Title')), company: str(g('Company'), 120), location: str(g('Location'), 120), pay: str(g('Compensation'), 80), postedAt: posted || null, dateFrom: posted ? 'link' : '', confirmed: true, old: false, ref: str(g('Job Id'), 60) } : null;
  }).filter(Boolean);
}
function indeedDetail(text) {
  const t = String(text || ''), g = k => (t.match(new RegExp('\\*\\*' + k + ':\\*\\*[ \\t]*(.*)')) || [])[1]?.trim() || '';
  return { title: (t.match(/^#+\s*(.+)$/m) || [])[1]?.trim() || '', company: g('Company'), jd: t.replace(/^[\s\S]*\*\*Compensation:\*\*.*\n/, '').split('\n').map(l => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim() };
}
const low = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/* Indeed hands out a new short link for the same job each time, so match on the job itself. */
const same = (a, b) => low(a.title) === low(b.title) && low(a.company) === low(b.company) && !!low(a.company);
const itemKey = i => i.source === 'indeed' && i.company ? [low(i.title), low(i.company), low(i.location).split(' ')[0]].join('|') : i.url;
const SENIOR = /\b(senior|sr|lead|manager|principal|head|director|architect|staff|l[2-5]|[3-9]\+? years?)\b/i;
const tooSenior = (title, role) => SENIOR.test(title) && !SENIOR.test(role);
const liveLinks = (role, loc, type, days) => {
  const q = encodeURIComponent, intern = type === 'intern', r = role + (intern && !/intern/i.test(role) ? ' intern' : '');
  return {
    linkedin: `https://www.linkedin.com/jobs/search/?keywords=${q(r)}&location=${q(loc)}&f_TPR=r${days * 86400}${type==='any'?'':'&f_E='+(intern?1:2)}&sortBy=DD`,
    naukri: `https://www.naukri.com/${slug(role)}${intern ? '-internship' : ''}-jobs-in-${slug(loc)}?jobAge=${days}${type==='fresher' ? '&experience=0' : ''}`,
    indeed: `https://in.indeed.com/jobs?q=${q(r)}&l=${q(loc)}&sort=date&fromage=${days}`,
    internshala: type==='any' ? 'https://internshala.com/jobs/keywords-'+q(role)+'/' : intern ? `https://internshala.com/internships/keywords-${q(role)}/` : `https://internshala.com/fresher-jobs/keywords-${q(role)}/`,
    unstop: intern ? 'https://unstop.com/internships' : 'https://unstop.com/jobs',
    career: `https://www.google.com/search?q=${q(`${role} ${intern ? 'intern' : type === 'any' ? '' : 'fresher'} ${loc} (site:greenhouse.io OR site:lever.co OR site:myworkdayjobs.com OR site:ashbyhq.com)`)}&tbs=qdr:${days <= 1 ? 'd' : days <= 7 ? 'w' : 'm'}`,
  };
};
/* Common signs of a fake internship. */
const SCAM = [[/registration (fee|charge|amount)|(security|refundable) deposit|pay .{0,25}(to (join|enrol|confirm)|for (training|certificate|kit))|(training|certificate|enrol?ment|onboarding) fee/i, 'mentions money you would have to pay'], [/telegram/i, 'asks you to move to Telegram'], [/(otp|aadhaar|pan card|bank details).{0,40}(share|send|provide)|(share|send|provide).{0,40}(otp|aadhaar|pan card|bank details)/i, 'asks for ID or bank details early'], [/unpaid.{0,40}(certificate)|certificate.{0,30}only/i, 'offers only a certificate']];
const scamSigns = t => SCAM.filter(([re]) => re.test(t || '')).map(x => x[1]);
const ymd = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fromYmd = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
const csv = rows => rows.map(r => r.map(v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n');
if (typeof module !== 'undefined') module.exports = { SOURCES, sourceById, slug, hash, sourceOf, canon, isPosting, postedFromUrl, looksClosed, parseTitle, readJson, mergeSearch, indeedRows, indeedDetail, same, itemKey, tooSenior, liveLinks, scamSigns, ymd, fromYmd, csv };
