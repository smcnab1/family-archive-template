# Threat model

The assets are family profiles, attachments, notes, revision history and exports. A public checkout contains template code and synthetic examples. The deployed archive trusts its own Cloudflare account, Access team and configured application.

| Risk | Control |
| --- | --- |
| Anonymous access or a token issued for another application | The Worker handles requests before static assets and verifies the Access signature, issuer, audience, expiry and email allow-list. |
| An account switching in a browser with pending edits | D1 and R2 keys are scoped to the verified identity. API requests include an account namespace. The browser queues unsent edits under that same namespace. |
| Cross-site writes or content executing from an attachment | Origin checks protect writes. Media types are checked and served with restrictive response headers. PDF responses are downloads. |
| A stale edit replaces newer data | A conditional database insert checks the current revision. Restores append a revision. |
| Publishing personal data during a build | The build reads a named fictional fixture and an explicit list of source inputs. Real data enters through authenticated imports. |

Use a trusted device for editing. An authorised user can read and export their own archive, and browser storage can retain unsent edits. A Cloudflare administrator with database or bucket access can read the stored data. The loopback development entry point is for local use. Deploy using the production entry point in the Wrangler example.
