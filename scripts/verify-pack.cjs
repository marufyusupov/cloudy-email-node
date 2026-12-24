const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const cwd = fs.mkdtempSync(path.join(os.tmpdir(),'cloudy-sdk-'))
const npm = (...args) => execFileSync(process.execPath,[process.env.npm_execpath,...args],{
  cwd,encoding:'utf8',env:{...process.env,npm_config_offline:'true',
    npm_config_cache:path.join(cwd,'.cache'),npm_config_ignore_scripts:'true'}
})
fs.writeFileSync(path.join(cwd,'package.json'),'{"private":true}')
const [pack] = JSON.parse(npm('pack',process.cwd(),'--json'))
assert.deepEqual(pack.files.map(f=>f.path).sort(),[
 'CHANGELOG.md','LICENSE','README.md','dist/index.d.ts','dist/index.js','dist/index.mjs','package.json'
].sort())
npm('install','./'+pack.filename,'--no-fund','--no-audit')
fs.copyFileSync('test/types.mts',path.join(cwd,'types.mts'))
execFileSync(process.execPath,[require.resolve('typescript/bin/tsc'),'--strict','--noEmit',
  '--target','ES2022','--module','NodeNext','types.mts'],{cwd,stdio:'inherit'})
execFileSync(process.execPath,['-e',`
 const assert=require('node:assert/strict')
 const {Cloudy}=require('@cloudy-email/sdk')
 const websiteId='00000000-0000-4000-8000-000000000001'
 global.fetch=async()=>Response.json({mode:'test',website:websiteId,scope:'auth:check'})
 import('@cloudy-email/sdk').then(async mod=>{
   assert.equal(mod.Cloudy,Cloudy)
   const api=new Cloudy({websiteId,apiKey:'ce_test_'+'0'.repeat(96)})
   assert.equal((await api.keys.check()).mode,'test')
 }).catch(e=>{console.error(e);process.exitCode=1})
`],{cwd,stdio:'inherit'})
console.log('Offline install, types, CommonJS and ESM passed.',pack.filename,pack.size,'bytes')
