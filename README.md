# Family Archive Template

A private family tree and research archive for Cloudflare Workers. Explore tree, graph, pedigree and fan views, attach evidence to people, and keep versioned edits. The template includes seven fictional profiles and two fictional records.

## Run locally

Clone your copy of this repository. Use Node.js 22.19 or later, npm and Python 3.

```sh
git clone 'REPOSITORY_URL' family-archive-template
cd family-archive-template
npm ci
npm run build
npm run db:local
npm run dev
```

Open [http://127.0.0.1:8787](http://127.0.0.1:8787). The local runner listens on loopback and uses a local D1 database. Use `npm test` to build and run the test suite.

## Configure and import

- Edit [family.config.json](family.config.json) to set the site title, family name, introductory text and light and dark theme colours. Use six-digit hex colours. Set `features.research` to `false` to hide the Research section.
- Set `features.sampleData` to `false` and update the introduction before importing a real tree. Rebuild and restart the preview. If you edited the sample, start with a fresh local D1 database or a separate Wrangler persistence directory before switching to real profiles.
- In **Archive settings**, choose a `.ged` or `.gedcom` file, review the proposed profiles, select **Apply changes**, and wait for **Saved**. The importer accepts GEDCOM 5.5 and 7, with up to 250 people per file and 1,200 people per archive. It imports people, dates, places, notes and supported relationships. Each import creates new profiles. For a CSV source, export it as GEDCOM from your genealogy tool first. The Records view can export filtered evidence as CSV.

## Deploy your own private archive

1. Use the Workers Free plan and the Cloudflare Zero Trust Free plan. Create a new D1 database in your account. In its D1 console, run the schema in [0000_archive_versions.sql](drizzle/0000_archive_versions.sql) once. Copy `wrangler.example.jsonc` to `wrangler.jsonc` and enter your own Worker name, database name and database ID. [D1 setup](https://developers.cloudflare.com/d1/get-started/) · [Cloudflare plans](https://www.cloudflare.com/plans/)
2. Rebuild with the sample turned off. Deploy from your checkout with the command below. The production entry point returns 403 until it can verify a valid Access token and an allowed email. Keep preview URLs disabled and use one protected hostname. [Workers Access setup](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)
3. In **Workers & Pages → your Worker → Settings → Domains & Routes**, enable Cloudflare Access on the `workers.dev` hostname. In Zero Trust, set an Allow policy for specific email addresses. Protect the whole hostname. If you switch to a custom domain, protect that hostname and disable `workers.dev`.
4. Set `ACCESS_TEAM_DOMAIN` to your Cloudflare Access team URL, `ACCESS_AUD` to this application's Audience tag and `ACCESS_ALLOWED_EMAILS` to the comma-separated addresses in your Allow policy. Set them in the ignored `wrangler.jsonc` under `vars` or as Worker environment variables in the dashboard. If using dashboard-managed vars, add `"keep_vars": true` to the ignored config and remove the placeholder `vars` block. Redeploy after changing local vars. [Access token and Audience tag](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)
5. Verify in a signed-out browser that the homepage and `/api/archive` both require sign-in. Then sign in with an allowed email and import your tree. Each signed-in identity has its own archive. Allowing another email gives that person a separate archive.

```sh
npm run build
npx wrangler deploy --config wrangler.jsonc
```

## Keep family data private

- Import real data through the private site. The build reads the public config and fictional fixture. Keep family names, GEDCOMs, photos, research notes, database exports and backups out of Git. Store local files under the ignored `data/` directory or outside the checkout. Keep `family.config.json` generic if your repository is public.
- Your private revisions live in your own D1 database. A local import stays in local D1. To transfer it, download a private backup and restore it once in the hosted archive. Backups, exports and unsent browser edits can contain sensitive details. Keep downloads secure and use a trusted browser profile for edits.
- The default D1 setup supports revisions up to 1 MiB without attachments. An optional private Standard R2 bucket bound as `BUCKET` enables attachments up to 12 MiB and revisions up to 8 MiB. Leave all public bucket access disabled. R2 is metered beyond its free allowance. Keep the binding absent for the D1-only setup. [R2 pricing and free allowance](https://developers.cloudflare.com/r2/pricing/)

[MIT licence](LICENSE)
