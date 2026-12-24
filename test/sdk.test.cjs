const {test,beforeEach} = require('node:test')
const assert = require('node:assert/strict')
const {inspect} = require('node:util')
const {Cloudy,CloudyError} = require('@cloudy-email/sdk')
const site = '00000000-0000-4000-8000-000000000001'
const other = site.slice(0,-1)+'2'
const key = mode=>'ce_'+mode+'_'+'a'.repeat(96)
const client = (mode='test',opts={})=>new Cloudy({websiteId:site,apiKey:key(mode),...opts})
const testClient=client(), live=client('live')
const msg={from:'hello@example.org',to:'reader@example.com',subject:'Hi',text:'Welcome',idempotencyKey:'order:1'}
const base='https://griqkhbqqutrixxlmrts.supabase.co/functions/v1/cloudy-email-'
const info={website:site,scope:'auth:check',mode:'test'}
const simulated={id:'ce_test_'+site,status:'simulated',credits_used:0,replayed:false}
let calls
function mock(response,status=200){
 global.fetch=async (url,options)=>{
   calls.push({url,...options})
   return Response.json(response,{status})
 }
}
beforeEach(()=>{calls=[];global.fetch=async()=>{calls.push('unexpected');throw Error('Network disabled')}})
test('CommonJS and ESM share classes',async()=>{
 const esm=await import('@cloudy-email/sdk')
 assert.equal(esm.Cloudy,Cloudy)
 assert.equal(esm.CloudyError,CloudyError)
})
for(const mode of ['test','live'])test(mode+' authentication has no body or recipient',async()=>{
 mock({...info,mode})
 assert.deepEqual(await client(mode).keys.check(),{...info,mode})
 const [r]=calls
 assert.equal(r.url,base+'key-check')
 assert.equal(r.method,'POST')
 assert.equal(r.body,undefined)
 assert.equal(r.redirect,'error')
 assert.deepEqual(r.headers,{'X-Cloudy-Website':site,Authorization:'Bearer '+key(mode)})
})
test('rejects wrong website and mode in success responses',async()=>{
 for(const data of [{...info,website:other},{...info,mode:'live'}]){
  mock(data)
  await assert.rejects(testClient.keys.check(),{code:'unexpected_response'})
 }
})
test('simulation supports replay, keeps event ID outside JSON',async()=>{
 mock({...simulated,replayed:true})
 assert.equal((await testClient.emails.simulate(msg)).replayed,true)
 const [r]=calls
 assert.equal(r.url,base+'transactional')
 assert.equal(r.headers['Idempotency-Key'],'order:1')
 assert.equal(r.headers['Content-Type'],'application/json')
 const {idempotencyKey,...payload}=msg
 assert.deepEqual(JSON.parse(r.body),payload)
})
test('mock production send accepts HTML and display name, returns queued only',async()=>{
 mock({id:site,state:'queued'},202)
 const payload={...msg,text:undefined,html:'<b>Hi</b>',fromName:'Example · Team'}
 assert.equal((await live.emails.send(payload)).state,'queued')
 assert.equal(calls[0].url,base+'send')
 assert.equal(JSON.parse(calls[0].body).fromName,payload.fromName)
 assert.equal(calls[0].headers['Idempotency-Key'],msg.idempotencyKey)
 mock({state:'delivered'},200)
 await assert.rejects(live.emails.send(payload),{code:'unexpected_response'})
})
test('no fallback across modes',async()=>{
 for(const op of [testClient.emails.send(msg),live.emails.simulate(msg),testClient.lists.list()]){
  await assert.rejects(op,{code:'wrong_mode'})
 }
 assert.equal(calls.length,0)
})
test('invalid headers, payloads and oversized UTF-8 rejected locally',async()=>{
 for(const opts of [{websiteId:'bad'},{apiKey:'invalid'},{timeoutMs:-1}])assert.throws(()=>client('test',opts),CloudyError)
 for(const patch of [{subject:'Hi\nBcc:x'},{to:['a']},{fromName:'<bad>'},{to:'a@b.com,c@d.com'},
 {idempotencyKey:''},{idempotencyKey:'a b'},{text:''},{text:'🌍'.repeat(16400)}]){
  await assert.rejects(live.emails.send({...msg,...patch}),{code:'invalid_input'})
 }
 assert.equal(calls.length,0)
})
test('imports preserve purpose and enforce batch boundaries',async()=>{
 for(const purpose of ['marketing','transactional']){
  const contacts=Array(500).fill({email:msg.to,firstName:'Sam'})
  mock({received:500,added:1,duplicates:499,creditsUsed:0})
  await live.contacts.import({listId:site,purpose,contacts})
  const r=calls.at(-1)
  assert.equal(r.url,base+'contacts')
  assert.equal(JSON.parse(r.body).purpose,purpose==='marketing'?undefined:purpose)
  for(const bad of [[],[...contacts,contacts[0]]])await assert.rejects(live.contacts.import({listId:site,purpose,contacts:bad}),CloudyError)
 }
 assert.equal(calls.length,2)
})
test('list pagination, lookup and creation',async()=>{
 const list={listId:site,name:'Members',purpose:'transactional',createdAt:'2026-01-01'}
 mock({lists:[list],next:null})
 await live.lists.list({after:other})
 assert.deepEqual(JSON.parse(calls[0].body),{action:'list',after:other})
 mock({...list,count:3})
 assert.equal((await live.lists.get(site)).count,3)
 mock({...list,creditsUsed:0})
 await live.lists.create({...list,idempotencyKey:'create-1'})
 assert.equal(calls[2].headers['Idempotency-Key'],'create-1')
 assert.deepEqual(JSON.parse(calls[2].body),{action:'create',purpose:list.purpose,name:list.name})
})
test('move and remove specify source and destination correctly',async()=>{
 const data={emails:[msg.to],listId:site,purpose:'transactional',idempotencyKey:'op-1'}
 mock({received:1,added:1,removed:1,skipped:0,validationPending:false,creditsUsed:0})
 await live.contacts.move({...data,destinationListId:other})
 await live.contacts.remove({...data,idempotencyKey:'op-2'})
 assert.equal(JSON.parse(calls[0].body).destinationListId,other)
 assert.deepEqual(JSON.parse(calls[1].body),{action:'remove',listId:site,purpose:data.purpose,contacts:[{email:msg.to}]})
 await assert.rejects(live.contacts.move({...data,destinationListId:site}),CloudyError)
})
test('API errors never retry or disclose payloads or keys',async()=>{
 for(const status of [400,401,403,409,413,415,422,429,503]){
  mock({error:key('live')+msg.to},status)
  await assert.rejects(live.emails.send(msg),e=>e instanceof CloudyError && e.status===status &&
    !inspect(e).includes(key('live')) && !inspect(e).includes(msg.to))
 }
 assert.equal(calls.length,9)
 assert.ok(!inspect(live).includes(key('live')))
 assert.ok(!JSON.stringify(live).includes(key('live')))
})
test('timeout and transport errors preserve uncertain outcomes',async()=>{
 global.fetch=async()=>{throw Error(key('live'))}
 await assert.rejects(live.emails.send(msg),{code:'network'})
 global.fetch=async(_,o)=>{await new Promise(r=>setTimeout(r,20));o.signal.throwIfAborted()}
 await assert.rejects(client('live',{timeoutMs:1}).emails.send(msg),{code:'timeout'})
 global.fetch=async()=>new Response('invalid')
 await assert.rejects(testClient.keys.check(),{code:'unexpected_response'})
})
