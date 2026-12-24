import { Cloudy } from '@cloudy-email/sdk'

const {CLOUDY_API_KEY:apiKey, CLOUDY_WEBSITE:websiteId = process.env.CLOUDY_WEBSITE_ID, CLOUDY_FROM:from} = process.env
if (!apiKey?.startsWith('ce_test_')) throw Error('A simulation key is required')
const cloudy = new Cloudy({ apiKey, websiteId })
await cloudy.keys.check()
console.log(await cloudy.emails.simulate({
  from, to:'reader@example.com', subject:'Example', text:'Simulation only.',
  idempotencyKey:'example-001'
}))
