import { Cloudy, CloudyError, type Message, type Queued, type Simulation, type ContactImport } from '@cloudy-email/sdk'
declare const client: Cloudy
declare const message: Message
const queue: Promise<Queued> = client.emails.send({...message, fromName:'Support'})
const preview: Promise<Simulation> = client.emails.simulate(message)
const batch: ContactImport = {purpose:'transactional',listId:'id',contacts:[{email:'reader@example.com'}]}
client.contacts.import(batch)
client.lists.list({purpose:'marketing'}).then(page=>page.lists.map(list=>list.createdAt))
client.keys.check().catch((e:unknown)=>e instanceof CloudyError && e.status)
// @ts-expect-error must specify text or html
client.emails.send({from:'a',to:'b',subject:'hi',idempotencyKey:'a'})
// @ts-expect-error one recipient only
client.emails.send({...message,to:['a','b']})
// @ts-expect-error idempotency required
client.emails.simulate({from:'a',to:'b',subject:'hi',text:'ok'})
// @ts-expect-error fromName is production only
client.emails.simulate({...message,fromName:'Support'})
// @ts-expect-error no implicit marketing import
client.contacts.import({contacts:[],listId:'id'})
