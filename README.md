# Kraken

A local job search and application tracker for any role. It keeps your job descriptions, reminders, résumés and writing in one folder.

## Open on Windows

1. Install Node.js 22 or later if needed. No npm install or API key is required.
2. Double-click **Start Kraken.cmd** and keep its window open. If the browser does not open, visit [Kraken on this computer](http://127.0.0.1:4179/).
3. Use one tab at a time. Click outside an edited field and wait for **Saved locally** before closing the tab. Press Ctrl+C in the launcher window to stop the server.

On other systems, run `node server.cjs` from this folder and open the same address in a recent browser. Opening index.html directly does not start the local storage service.

## Daily use

- **Today** shows saved roles, follow-ups and interviews. Marking a job Applied sets a follow-up using the interval in Setup.
- **Find** searches by role or keyword. Choose All jobs, Internships or Entry level, add a country or city and click Search jobs. Select Details to see the listing, then Save job to track it. External sites may need additional filters.
- **Add a job** saves a posting you choose. Use **Applications** to update the status, enter a deadline, edit notes or schedule an interview. Submit applications on the employer's site.
- **Resumes** saves PDFs up to 10 MB each and extracts text locally from up to ten pages. Check the text and paste corrections for scanned or unusual layouts.
- **Download draft** creates an .eml file with the selected PDF, if present. Check the address, content and attachment in a compatible email app. **Download event** creates a one-hour .ics event with a reminder. These actions do not send email or change a calendar.

## Finding work

The local server queries [Youth4work](https://blogs.youth4work.com/knowledgebase/free-jobs-api-india/) for India, [Himalayas](https://himalayas.app/api) for remote roles by country, and a selection of employer [Greenhouse feeds](https://docs.greenhouse.io/job-board.html). No key or AI model is required for these sources. Upstream services receive your search parameters or the requested posting ID. The employer feed list is in `search.cjs`. Employer results match titles and location text, so coverage varies. Job boards may return related roles. Confirm the employer, terms and availability on the original page.

LinkedIn, Naukri, Indeed, Internshala and Unstop are available as direct links. For optional in-app lookup, set the server environment variable `BRAVE_SEARCH_API_KEY` and restart Kraken. Use a [Brave Search API](https://api-dashboard.search.brave.com/documentation/services/web-search) plan suitable for your use. Each selected board uses one web search request per search. This looks for indexed single-posting URLs from the past month. It cannot guarantee results or access signed-in job boards. No key is included. Never paste one into the source code.

Run `node --test tests/search.test.cjs` for offline checks.

## Backups and privacy

The launcher serves only this computer on 127.0.0.1. Local files are unencrypted. The working copy lives in `private/job-desk.json` and includes your profile, jobs, notes, saved replies and PDF contents. Anyone with access to the folder or local session may be able to read them. The complete workspace has a 100 MB save limit, including encoded PDFs.

Use **Setup → Download backup** regularly and keep the file somewhere private outside this repository. The CSV contains a summary of jobs. **Restore backup** adds jobs and résumés missing by ID, skips matching job URLs, and asks before applying profile settings. Restore only your own backups. For compatibility with earlier backups, the data file and its internal format still use the job-desk identifier. The original Claude export format contains jobs and settings. Search results and PDF files omitted there cannot be recreated by importing it.

## Source control

The source-only ZIP and a fresh Git checkout start with an empty workspace. The local repository preserves the original app in the `original-export` tag. This edition runs without Claude. It has no inbox access, automatic submission or cloud sync.

Use Git from this folder. Check `git status --short` and `git ls-files` before publishing. The private folder, exports and typical credentials are ignored. Never upload the entire working folder to a public repository. To create a portable source archive, run `git archive --format=zip -o ../kraken-source.zip HEAD`.

PDF text extraction uses the bundled PDF.js 4.10.38 browser build from pdfjs-dist. See [its Apache 2.0 license](vendor/pdfjs/LICENSE).
