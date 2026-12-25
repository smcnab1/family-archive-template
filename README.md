# Family Archive Template

Family Archive Template is a private family tree and research archive that you host on your own Cloudflare account. Browse your family as a tree, graph, pedigree or fan chart, attach evidence to people, and keep a history of every edit. It comes with a small fictional family so you can try it before adding your own.

[![MIT License][license-shield]][license-url]

![The fictional Example family shown in the tree view, with the core family controls along the bottom](docs/images/example-tree.png)

## Explore the archive

| View | What you can do |
| --- | --- |
| Tree, Graph, Pedigree and Fan | Start at a readable size on the core family, jump to a generation or branch, or fit everyone on screen. Trace the connection between two people. |
| Stories | Read biographies, pictured records, places and family lines as illustrated stories, with credits and links to people and sources. |
| People | Search, filter by side, branch, certainty or missing details, and open or edit each profile. |
| Records | Browse photos in a gallery, filter sources and documents by type, view images full screen, and export as CSV. |
| Research | Work through conflicts, unproven links, searches and missing details, then read branches, a timeline, places and the log. You can hide this section in the config. |
| Archive settings | [Show or hide living people's details](#living-peoples-details) in this browser, download a private backup, see version history, export GEDCOM, and import a GEDCOM or backup. |

## Quick start

You need Node.js 22.19 or later, npm and Python 3. A free Cloudflare account is enough to publish it.

1. Select **Use this template** at the top of this repository, then **Create a new repository**. Choose **Private** if you plan to keep any family files in the project. Then clone your new repository:

   ```sh
   git clone https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git family-archive
   cd family-archive
   npm install
   ```

2. Try the fictional sample on your own computer:

   ```sh
   npm run build
   npm run db:local
   npm run dev
   ```

   Open the local address shown in the terminal, usually [http://127.0.0.1:8787](http://127.0.0.1:8787). Press Ctrl-C to stop.

3. Make it yours in [family.config.json](family.config.json). See [Customise](#customise).

4. Copy the example Cloudflare settings and sign in to Cloudflare:

   ```sh
   cp wrangler.example.jsonc wrangler.jsonc
   npx wrangler login
   ```

5. Create your database. Copy the `database_id` it prints into `wrangler.jsonc`, replacing the placeholder ID.

   ```sh
   npx wrangler d1 create your-archive-db
   ```

6. Before your first deploy, set `"sampleData": false` in `family.config.json` if you don't want the fictional family online. Then build, create the database tables and deploy:

   ```sh
   npm run build
   npx wrangler d1 execute DB --remote --config wrangler.jsonc --file drizzle/0000_archive_versions.sql
   npx wrangler deploy --config wrangler.jsonc
   ```

7. Lock it with Cloudflare Access, which is free for up to 50 users. Until this is done, the site refuses every visitor.

   1. In the Cloudflare dashboard, open **Workers & Pages**, select your Worker, then **Settings**, then **Domains & Routes**. Enable Cloudflare Access on the `workers.dev` address.
   2. In **Zero Trust**, open the Access application and set an Allow policy that lists only the email addresses you choose. Protect the whole address.
   3. Put your Access team address, the application's Audience (AUD) tag and the same allowed emails into `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` and `ACCESS_ALLOWED_EMAILS` in `wrangler.jsonc`, then deploy again.
   4. In a signed-out browser, check that the homepage asks you to sign in. Then sign in with an allowed email.

   See [Cloudflare's Access guide for Workers](https://developers.cloudflare.com/workers/configuration/cloudflare-access/).

## Import your family tree

1. Export your tree as a GEDCOM file (`.ged`) from your genealogy app, such as Gramps, Ancestry or FamilySearch. If your data is in a CSV file, import it into one of those apps and export it as GEDCOM.
2. Set `"sampleData": false` in `family.config.json`, then run `npm run build` again. For local testing, start with a fresh local database if you edited the sample.
3. Open the archive, go to **Archive settings**, and choose your file under **Import or restore**.
4. Review the proposed people and links, select **Apply changes**, and wait for **Saved**.

The importer reads GEDCOM 5.5 and 7, up to 250 people per file and 1,200 people per archive. It brings in people, dates, places, notes and supported relationships. Each import adds new profiles and never merges people by name, so check for duplicates after importing.

## Keep family data outside the repository

The deployed site reads its base tree from Cloudflare at runtime, so no family data needs to be committed.

- Bind a KV namespace as `KV_BUCKET`. The Worker reads the base tree from the key `archive/base`. If that key is missing, it shows the fictional sample, or an empty tree when `sampleData` is `false`.
- Stored sources and images are read from `files/<path>` in the same namespace and served at `/data/<path>`, behind the same sign-in check as the rest of the site.
- Set `SHARED_ARCHIVE_ID` to one value so every allowed email views and edits the same archive. Leave it empty to keep each account's edits separate.
- Set `PUBLIC_DEMO` to `"true"` only on a public demo deployment. Visitors can browse without Cloudflare Access, but the editing controls are removed, saving is turned off and a banner links to this template. The demo always shows the built-in sample and ignores `SHARED_ARCHIVE_ID` and any bound KV or R2 storage.
- Edits and GEDCOM imports are saved to D1 as new revisions.

To load an existing `archive.json` and a folder of files into KV, first do a dry run, then add `--apply` (and `--remote` for the hosted namespace):

```sh
node scripts/upload-archive-kv.mjs --archive ../private/archive.json --files ../private/data --config wrangler.private.jsonc --out ../private/kv-upload
```

The script rewrites file paths in the JSON to paths relative to the files folder. Keep private configs named `wrangler.<name>.jsonc`; Git ignores them.

## Customise

Edit [family.config.json](family.config.json) and run `npm run build` again.

| Setting | What it changes |
| --- | --- |
| `siteTitle` | The name shown in the browser tab and app header. |
| `familyName` | The family name shown in the header. |
| `intro` | The short line shown above the tree. |
| `sides` | Optional. Adds a Paternal, Maternal and Both switch to the tree. See [Family sides](#family-sides). |
| `theme.light` and `theme.dark` | The main, accent and background colours, as six-digit hex codes. |
| `features.sampleData` | Shows the fictional sample when `true`. Set it to `false` before importing your own tree. |
| `features.research` | Shows or hides the Research section. |

Cloudflare settings, including the database ID and the Access values, go in `wrangler.jsonc`, which Git ignores. Keep the placeholders in `wrangler.example.jsonc` as they are.

### Certainty

Every parent and sibling link shows **Confirmed**, **Probable** or **Tentative**. The level comes from the link's optional `certainty` field, which the relationship editor sets. Without it, a link with `tentative: false`, or an `assessment` that starts with "Confirmed", is Confirmed; one that starts with "Probable" is Probable; anything else is Tentative. A person's `grade` is read the same way, and a family account counts as Confirmed.

A link's `type` describes the person in `to`. For example, a `nephew` link from A to B means B is A's nephew.

### Stories

The Stories page needs no setup. It is built from the archive each time it opens:

- a person with a biography becomes a life story, with the pictures from their linked records
- a record with a picture and at least 140 characters of detail becomes a photograph story
- place notes and research branches become place and family line stories

Hiding [living people's details](#living-peoples-details) hides their stories too.

Records in `archive.json` can carry these optional text fields. Without them the site works out a sensible value.

| Field | What it does |
| --- | --- |
| `credit` | The photo credit. Defaults to `source`. |
| `licence` | The photo licence, shown after the credit. `license` and `rights` also work. |
| `type` | The type shown in the Records filter. Otherwise it is guessed from the title, then the source. |
| `priority` | `High`, `Medium` or `Low` in Research. Otherwise conflicts come first, and direct ancestors move up one level. |
| `status` | The status shown in Research. Otherwise it follows the grade, the next step and your review flag. |

### Living people's details

A person counts as living when their `dates` field is `Private` and no death is recorded. Anyone else is treated as not living, so check that field for everyone it should cover.

Turning off **Show living people's details** in Archive settings hides:

- living people's dates, biographies, life stories, notes, sources and attached documents
- every record, place, branch and log entry that is linked to a living person or names one, on every page, in search results, counts and filters, and in the CSV export
- another person's biography, notes or source, or the explanation of a family link, when it names a living person

A place is linked to the living people recorded there, and a place or branch is also hidden when it lists a hidden record. Text names someone when it contains their full name, their first and last names in either order, or a nickname written in quotes or brackets in their name. Living people's names, photographs and places stay visible on their own cards.

Text that is not linked to a living person and does not name them that way cannot be hidden automatically. "Her grandson was born in 2002" stays visible, so check notes like that yourself.

This is a display setting saved in one browser, not access control. The details are still sent to the browser, and anyone who can open the archive can turn the setting back on. Editing forms, private backups and GEDCOM exports still include everything. Use Cloudflare Access to decide who can open the archive.

### Family sides

```json
"sides": {
  "paternal": { "label": "Paternal", "surname": "Example", "title": "Example Family Archive" },
  "maternal": { "label": "Maternal", "surname": "Sample", "title": "Sample Family Archive" }
}
```

Each side needs a `label` and a `title`. `surname` replaces the header name and defaults to `familyName`. Leave out `sides` to hide the switch.

A side shows the first person in the archive, their siblings, and everyone linked to them through their father or mother: ancestors, their siblings, partners and descendants, including proposed links. It leaves out the other parent's side. Someone who married across the two sides appears on both. People with no link to either side appear only under Both. The first parent recorded for a person counts as the father and the second as the mother, as in a GEDCOM import. The switch changes only the tree views. People and Research have their own side filter, and Records, search, backups and exports always cover everyone. The choice is kept in the address, for example `?side=maternal`.

## Keep it free and private

- The default setup uses Cloudflare Workers, D1 and Access on their free plans. No paid service is needed.
- Attachments are off by default. An optional private R2 bucket turns them on, but R2 charges beyond its free allowance, so leave it off to stay free.
- Your family data lives in your own Cloudflare D1 database, not in this repository. Add real data through the private site only.
- Keep GEDCOM files, photos, notes, backups and exports out of Git. Store them in the ignored `data/` folder or outside the project. `wrangler.jsonc`, `.dev.vars` and `.env` are ignored too.
- If your repository is public, keep `family.config.json` generic, because the family name, side names and intro are published with it.
- Backups and GEDCOM exports include living people and are not encrypted, so store them somewhere safe.

## Development checks

```sh
npm test
npm audit --omit=dev
```

`npm test` builds the site and runs the test suite.

## Security

Please do not report security problems in a public issue. See [SECURITY.md](SECURITY.md).

## Licence

This project is available under the [MIT licence](LICENSE).

[license-shield]: https://img.shields.io/badge/license-MIT-blue.svg?style=flat-square
[license-url]: LICENSE
