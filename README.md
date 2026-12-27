# Cloudy.Email for Node.js

Server-side TypeScript and JavaScript client for the [Cloudy.Email API](https://app.cloudy.email/docs/). Node.js 22 or newer. No runtime dependencies. Supports ESM and CommonJS.

## Install

Install the [official npm package](https://www.npmjs.com/package/@cloudy-email/sdk) on Node.js 22 or later.

```sh
npm install @cloudy-email/sdk
```

To pin version 0.1.0, use `npm install @cloudy-email/sdk@0.1.0`.

## Start with a simulation

Select a website in Cloudy.Email and open Developers. Store a **simulation** key and the matching website UUID in server environment variables. Never put the key in a browser bundle, public repository or chat. This guide uses CLOUDY_WEBSITE for the website UUID.

```ts
import { Cloudy } from '@cloudy-email/sdk'

const apiKey = process.env.CLOUDY_API_KEY
const websiteId = process.env.CLOUDY_WEBSITE
const from = process.env.CLOUDY_FROM
if (!apiKey?.startsWith('ce_test_') || !websiteId || !from) {
  throw Error('Set a simulation key, website ID and verified sender')
}
const cloudy = new Cloudy({ apiKey, websiteId })
const identity = await cloudy.keys.check()
const preview = await cloudy.emails.simulate({
  from, to: 'reader@example.com',
  subject: 'Welcome', text: 'Thanks for joining.',
  idempotencyKey: 'welcome:demo-01'
})
console.log(identity.mode, preview.status, preview.credits_used)
```

In CommonJS use `const { Cloudy } = require('@cloudy-email/sdk')` and call async methods inside an async function. Key checks support either key type without a recipient. Simulations require a test key and a sender on a verified domain. Neither operation consumes credits. See [the sending guide](https://app.cloudy.email/docs/sending.html) for the API contract.

## Production

**Calling send queues real email and can consume credits.** Use a separate client with a production key. Pass one lowercase recipient, a verified lowercase sender and text or HTML. Use a stable ID from your application for each event. Never generate a fresh ID when retrying an uncertain request.

```ts
import type { Cloudy } from '@cloudy-email/sdk'

export async function queueWelcome(live: Cloudy, from: string, to: string, eventId: string) {
  const result = await live.emails.send({
    from, fromName: 'Example Team', to, subject: 'Welcome',
    html: '<h1>Welcome aboard!</h1>', text: 'Welcome aboard!',
    idempotencyKey: eventId
  })
  return result.id
}
```

HTTP 202 means queued. Check Developers → Email logs for delivery. The SDK does not switch modes or automatically retry. Keys must match the selected website. Message IDs allow 1–128 letters, numbers, dots, colons, underscores or hyphens. Keep message JSON within 64 KiB.

## Contacts and lists

These operations require a production key and website permission. Imports do not send emails or consume credits. Choose the purpose explicitly. Use marketing lists only with permission. Requests may change real list membership.

```ts
import type { Cloudy } from '@cloudy-email/sdk'

export async function syncAccounts(live: Cloudy, listId: string, emails: string[]) {
  return live.contacts.import({
    listId, purpose: 'transactional',
    contacts: emails.map(email => ({ email }))
  })
}
```

| Method | Input |
|---|---|
| lists.list | Optional object with purpose and after. Pass the prior page’s next value as after until next is null. |
| lists.get | List UUID string |
| lists.create | Object with name, purpose and idempotencyKey |
| contacts.import | Object with listId, purpose and contacts containing email and optional firstName |
| contacts.move | Object with listId, destinationListId, purpose, emails and idempotencyKey |
| contacts.remove | Object with listId, purpose, emails and idempotencyKey |

Use 1–500 contacts per batch and keep JSON within 512 KiB. Move only between lists of the same purpose. Removal changes membership only. See the [contact reference](https://app.cloudy.email/docs/contacts.html) for suppression handling and access limits.

## Errors

Catch CloudyError and inspect code and optional HTTP status. A timeout (default 15000 ms, configurable with timeoutMs), network interruption or unexpected response may occur after acceptance. Check logs first. Reuse the same payload and idempotencyKey for any retry. On 401 verify credentials, website and rate limits. On 403 check plan and permissions. On 409 review the original event. On 429 wait before retrying. Do not log personal data or secrets.

## Development

Run `npm ci`, `npm test` and `npm run verify:pack`. All tests simulate HTTP locally. No credentials or sending account are needed.

## License

[MIT](LICENSE) © Cloudy.Email

## Related Cloudy.Email projects

[API quickstart](https://app.cloudy.email/docs/) · [Node.js and TypeScript](https://www.npmjs.com/package/@cloudy-email/sdk) · [Python](https://pypi.org/project/cloudy-email/) · [MCP setup](https://app.cloudy.email/mcp/) · [MCP package](https://www.npmjs.com/package/@cloudy-email/mcp) · [Starter projects](https://github.com/marufyusupov/cloudy-email-integrations) · [Developer guides](https://app.cloudy.email/guides/)
