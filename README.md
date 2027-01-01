# Kraken

A local job search and application tracker for any role. It keeps your job descriptions, reminders, résumés and writing in one folder.

## Open on Windows

1. Install Node.js 22 or later if needed. No npm install or API key is required.
2. Double-click **Start Kraken.cmd** and keep its window open. If the browser does not open, visit [Kraken on this computer](http://127.0.0.1:4179/).
3. Use one tab at a time. Click outside an edited field and wait for **Saved locally** before closing the tab. Press Ctrl+C in the launcher window to stop the server.

On other systems, run `node server.cjs` from this folder and open the same address in a recent browser. Opening index.html directly does not start the local storage service.

## Daily use

- **Today** shows saved roles, follow-ups and interviews. Marking a job Applied sets a follow-up using the interval in Setup. Use Done to record a completed follow-up or In 3 days to postpone it.
- **Find** opens with a blank role on every launch. Your last unsaved query and result list stay in memory only. Choose All jobs, Internship, Full-time, Part-time, Contract or Entry level, enter a role and optionally set country, city and pay. Select Search jobs to retrieve live postings. No job list, CSV, résumé, account or AI service is required. Use Details to inspect an opening, then Save job to track it.
- **Save this search** remembers the submitted role, location, job type, platforms and pay filter. Choose a saved search to rerun it. New labels compare the results with up to 1,500 recently seen posting identifiers per search. Searches run when you request them.
- **Companies** groups saved roles by employer name. Review tracked postings, locations and skills, save private notes or a website, and open the source profile. Look up on Wikipedia sends only the name to [Wikipedia](https://en.wikipedia.org/) and shows possible matches with attribution. Independently check the identity of the employer. Matching names can refer to different businesses.
- **Add a job** saves a posting you choose. Use **Applications** to update the status, enter a deadline, edit notes or schedule an interview. Submit applications on the employer's site.
- **Resumes** saves PDFs up to 10 MB each and extracts text locally from up to ten pages. Check the text and paste corrections for scanned or unusual layouts.
- **Download draft** creates an .eml file with the selected PDF, if present. Check the address, content and attachment in a compatible email app. **Download event** creates a one-hour .ics event with a reminder. These actions do not send email or change a calendar.

## Finding work

### Pay and role filters

Search first, then use the platform buttons above the list to switch between the sites that returned postings. Each button shows a count for your current filters. Select **All platforms** to return to the combined list.
Use **Date posted** to remove stale or missing posting dates, and sort loaded postings by relevance, recency, pay, deadline or experience. Copy a posting link or hide an irrelevant result directly from the search list.

**Greater than** is selected by default. Enter a stipend or salary to filter the loaded results immediately, or choose **Less than** for an upper limit. Leave Amount blank for all pay levels. **Clear pay** resets the threshold. When you change the role, job type, location or selected search sites, press **Search jobs** again. Select monthly, yearly or lakhs per year (INR only). For example, ₹3 lakh per year equals ₹25,000 per month. With a strict comparison, the entire advertised range must qualify. A ₹10,000–15,000 monthly stipend does not qualify for either side of ₹12,000. Missing pay, unknown periods and different currencies are excluded while filtering. Kraken does not convert currencies. Published figures may be gross compensation or stipends. Check the source for payment conditions.

Kraken looks for the role in the job title. It ranks literal matches first, then related titles such as Test Engineer for QA, then matches supported by the skills or description. A multiword search can match one missing qualifier in the posting. The result shows the supporting text. For example, a cybersecurity QA search can return a network security test engineer or a QA engineer whose posting mentions security testing. Industry mentions alone do not establish testing duties and appear last. Himalayas also checks alternate terms for selected roles and longer queries. All results must pass the original filters. Choosing a job type narrows the results to openings with evidence of that type. The entry-level filter uses title or experience indicators. A city restricts results to matching location labels. Clear City for remote vacancies. Searches are live, so an internet connection is required. Tracking works offline.

### Sources

- [Internshala](https://internshala.com/) public search results provide internship stipends and annual job salaries. When employment type matters, Kraken checks up to six relevant job detail pages at a time for structured employment metadata. Use **Load more** to continue. Listings may be unavailable if page formats or access change.
- [Youth4work](https://blogs.youth4work.com/knowledgebase/free-jobs-api-india/) covers India. [Himalayas](https://himalayas.app/api) covers remote roles by country. Selected employers publish listings on [Greenhouse](https://docs.greenhouse.io/job-board.html), [Lever](https://github.com/lever/postings-api) and [SmartRecruiters](https://www.smartrecruiters.com/) (selected India feeds, up to 100 listings each). Kraken checks up to 16 additional employer posting details per search. Available locations and posted compensation depend on each provider.
- LinkedIn, Naukri, Indeed and Unstop open as external job searches. Their filters can differ from Kraken's. For optional indexed results, set the server environment variable `BRAVE_SEARCH_API_KEY` and restart Kraken. Each selected external board uses one [Brave Web Search](https://api-dashboard.search.brave.com/documentation/services/web-search) request per search. Only single-posting URLs are eligible. The web index can miss openings or return expired ones. No secret is included. Do not put keys into Git.

Search providers receive role, location and type where supported, or a posting identifier for detail lookups. Kraken compares pay locally. Your notes, saved applications, résumé files and backups are not search inputs. Check each posting and employer before sharing personal information. Coverage is partial and the source can close a listing after it has been retrieved.

Run `node --test` for offline checks.

## Backups and privacy

The launcher serves only this computer on 127.0.0.1. Local files are unencrypted. The working copy lives in `private/job-desk.json` and includes your profile, jobs, notes, saved replies and PDF contents. Anyone with access to the folder or local session may be able to read them. The complete workspace has a 100 MB save limit, including encoded PDFs.

Use **Setup → Download backup** regularly and keep the file somewhere private outside this repository. The CSV contains a summary of jobs. **Restore backup** merges company notes and saved searches, adds jobs and résumés missing by ID, skips matching job URLs, and asks before applying profile settings. Restore only your own backups. For compatibility with earlier backups, the data file and its internal format still use the job-desk identifier. The original Claude export format contains jobs and settings. Search results and PDF files omitted there cannot be recreated by importing it.

## Source control

The source-only ZIP and a fresh Git checkout start with an empty workspace. The local repository preserves the original app in the `original-export` tag. This edition runs without Claude. It has no inbox access, automatic submission or cloud sync.

Use Git from this folder. Check `git status --short` and `git ls-files` before publishing. The private folder, exports and typical credentials are ignored. Never upload the entire working folder to a public repository. To create a portable source archive, run `git archive --format=zip -o ../kraken-source.zip HEAD`.

PDF text extraction uses the bundled PDF.js 4.10.38 browser build from pdfjs-dist. See [its Apache 2.0 license](vendor/pdfjs/LICENSE).
