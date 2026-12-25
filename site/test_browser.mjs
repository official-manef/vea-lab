// Chromium CDP, no npm packages. All page requests are intercepted and served from local fixtures.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {readFileSync as read, mkdtempSync, rmSync, mkdirSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {createServer} from 'node:http'
import {gzipSync} from 'node:zlib'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'

const [binary, fixturePath, captures, offline, hosted] = process.argv.slice(2)
if (!binary || !fixturePath || !captures) throw Error('Use BROWSER FIXTURE CAPTURES [OFFLINE HOSTED]')
const browserDir = mkdtempSync(join(tmpdir(), 'vea-qa-'))
mkdirSync(captures,{recursive:true})
const origin = 'https://vea.manef.dev'
const relay = 'https://vea-lab.vercel.app/vea-assets/measure.html'
let loadCount = 0
const sdk = 'https://www.googletagmanager.com/gtag/js?id=G-TEST000000'
const browser = spawn(binary, [
  '--headless','--remote-debugging-pipe','--disable-background-networking','--disable-component-update',
  '--disable-gpu','--no-first-run','--no-default-browser-check','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
  '--user-data-dir=' + browserDir
],{stdio:['ignore','ignore','inherit','pipe','pipe']})
let id = 0, partial = '', tab, source=fixturePath, hits=[], calls=[], events=[], failed=[], loaded=0
const pending = new Map()
function cdp(method,params={},sessionId=tab){
  const number=++id
  return new Promise((resolve,reject)=>{
    pending.set(number,{resolve,reject})
    browser.stdio[3].write(JSON.stringify({id:number,method,params,sessionId})+'\0')
  })
}
const stub = `(() => {
  const emit = args => {
    const data = Array.from(args)
    console.log('VEA_CALL', JSON.stringify(data))
    if (data[0]==='event') fetch('https://www.google-analytics.com/g/collect',
      {method:'POST',mode:'no-cors',body:JSON.stringify(data)})
  }
  window.dataLayer.forEach(emit)
  window.dataLayer.push = emit
  try {
    parent.document.title
    throw Error('Host DOM accessible')
  } catch(e) {
    if (e.name !== 'SecurityError') throw e
  }
  document.cookie = 'vea_ga=stub; Path=/; SameSite=None; Secure; Partitioned'
  console.log('VEA_CONTEXT',JSON.stringify([document.referrer,location.href,document.baseURI,self.origin]))
})()`
async function intercept({requestId,request}){
  const url=new URL(request.url)
  const reply=(buffer,type)=>cdp('Fetch.fulfillRequest',{requestId,responseCode:200,
    responseHeaders:[{name:'Content-Type',value:type}],body:Buffer.from(buffer).toString('base64')})
  if(request.url===relay){
    assert.equal(request.headers.Referer||request.headers.referer,undefined)
    loadCount++
    return reply(read(join(source,'vea-assets/measure.html')),'text/html;charset=utf-8')
  }
  if(url.origin===origin){
    const path=url.pathname
    if(/^\/(guide|panduan|prompts|pilot|benchmarks|agen|prompt-studio|leaderboard|file|buat)?$/.test(path))
      return reply(read(join(source,(path==='/'?'index':path.slice(1))+'.html')),'text/html;charset=utf-8')
    if(/^\/contoh\/[\w-]+\.webp$/.test(path)) return reply(read(join(source,path.slice(1))),'image/webp')
    if(path.includes('favicon')) return reply('','image/x-icon')
  }
  if(request.url==='https://www.google-analytics.com/g/collect'){
    assert.equal(request.headers.Referer||request.headers.referer,undefined)
    events.push(JSON.parse(request.postData))
    return reply('','text/plain')
  }
  hits.push([request.url,request.headers.Referer||request.headers.referer||''])
  if(request.url===sdk) return reply(stub,'text/javascript')
  return cdp('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'})
}
browser.stdio[4].setEncoding('utf8')
browser.stdio[4].on('data',data=>{
  const parts=(partial+data).split('\0')
  partial=parts.pop()
  for(const part of parts){
    if(!part) continue
    const msg=JSON.parse(part),p=msg.params
    if(msg.id){
      const cb=pending.get(msg.id)
      pending.delete(msg.id)
      if(msg.error) cb.reject(Error(msg.error.message))
      else cb.resolve(msg.result)
    } else if(msg.method==='Fetch.requestPaused') intercept(p).catch(e=>failed.push(e.message))
    else if(msg.method==='Runtime.consoleAPICalled'){
      const name=p.args[0]?.value
      if(name==='VEA_CALL') calls.push(JSON.parse(p.args[1].value))
      if(name==='VEA_CONTEXT') {
        const [ref,href,base,frameOrigin]=JSON.parse(p.args[1].value)
        if(ref || href!==relay || base!==relay || frameOrigin!==new URL(relay).origin) failed.push('Unsafe frame context')
      }
    } else if(msg.method==='Runtime.exceptionThrown') failed.push(p.exceptionDetails.exception?.description||p.exceptionDetails.text)
    else if(msg.method==='Page.loadEventFired') loaded++
  }
})
const evaluate=async expression=>{
  const val=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true})
  if(val.exceptionDetails) throw Error(val.exceptionDetails.exception?.description||expression)
  return val.result.value
}
const until=async (check,label)=>{
  for(let i=0;i<100;i++){ if(await check()) return; await wait(45) }
  throw Error(label+' '+JSON.stringify({failed,hits,calls}).slice(0,540))
}
async function go(path,width=1280,height=850,host=origin){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700})
  const prev=loaded
  await cdp('Page.navigate',{url:host+path})
  await until(()=>loaded>prev,'navigation')
  await evaluate('document.fonts.ready.then(()=>true)')
  await wait(160)
}
async function click(selector){
  const pos=await evaluate(`(() => {const n=document.querySelector(${JSON.stringify(selector)}); if(!n)return null;n.scrollIntoView({block:'center',behavior:'instant'});const b=n.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}})()`)
  assert.ok(pos,selector)
  for(const type of ['mousePressed','mouseReleased']) await cdp('Input.dispatchMouseEvent',{type,...pos,button:'left',clickCount:1})
  await wait(100)
}
async function capture(name){
  const state=await evaluate(`({width:innerWidth,scroll:document.documentElement.scrollWidth,h1:document.querySelector('h1')?.textContent})`)
  assert.ok(state.scroll<=state.width+1,JSON.stringify(state))
  const img=await cdp('Page.captureScreenshot',{format:'png'})
  writeFileSync(join(captures,name+'.png'),Buffer.from(img.data,'base64'))
  console.log(name,JSON.stringify(state))
  return Buffer.from(img.data,'base64')
}

// Compare real local HTTP transfers on fresh origins. These are lab fixtures, not Vercel or field data.
async function comparePages(offline, hosted) {
  await cdp('Fetch.disable')
  const routes=JSON.parse(read(new URL('../vercel.json',import.meta.url))).routes
  const rules=routes.filter(r=>r.headers && !r.has)
  const baseline=new Map()
  for (const [which,root] of [['offline',offline],['hosted',hosted]]) {
    let transfers=[]
    const srv=createServer((req,res)=>{
      const path=new URL(req.url,'http://localhost').pathname
      if (!/^\/(?:guide|panduan|leaderboard|prompt-studio|vea-assets\/font-[0-9a-f]{64}\.woff2)?$/.test(path)){
        res.writeHead(404);res.end();return
      }
      const isAsset=path.startsWith('/vea-assets/')
      const name=isAsset ? path.slice(1) : (path.slice(1)||'index')+'.html'
      const bytes=read(join(root,name))
      const body=isAsset ? bytes : gzipSync(bytes,{level:6})
      const headers={'Content-Type':isAsset?'font/woff2':'text/html; charset=utf-8'}
      if(!isAsset) headers['Content-Encoding']='gzip'
      for(const r of rules) if(new RegExp(r.src).test(path)) Object.assign(headers,r.headers)
      if(isAsset){
        assert.equal(headers['Cache-Control'],'public, max-age=31536000, immutable')
        assert.equal(req.headers.referer,undefined)
      }
      transfers.push({path,bytes:body.length})
      res.writeHead(200,headers)
      res.end(body)
    })
    await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
    try {
      const base='http://127.0.0.1:'+srv.address().port
      for (const [width,height] of [[1280,850],[390,844]]) {
        await cdp('Emulation.setScrollbarsHidden',{hidden:true})
        await cdp('Input.dispatchMouseEvent',{type:'mouseMoved',x:0,y:0})
        await cdp('Emulation.setFocusEmulationEnabled',{enabled:true})
        await cdp('Network.clearBrowserCache')
        transfers=[]
        await go('/?fixture=PRIVATE',width,height,base)
        await evaluate('Promise.all([...document.images].filter(i=>i.getBoundingClientRect().top<innerHeight && i.width).map(i=>i.decode())).then(()=>true)')
        await until(()=>evaluate('document.fonts.status==="loaded"'),'fonts')
        await wait(150)
        const bytes=transfers.reduce((n,row)=>n+row.bytes,0)
        assert.ok(transfers.length,await evaluate('document.title'))
        const html=transfers[0].bytes
        const imgs=await evaluate('document.images.length')
        const label=which+'-'+width
        const shot=await capture(label)
        assert.ok(imgs>1)
        if(which==='offline') baseline.set(width,shot)
        console.log(label,'HTML gzip',html,'all response bodies',bytes,'requests',transfers.length)
        if(which==='hosted') {
          const used = new Set(transfers.map(t=>t.path))
          assert.ok([...used].some(p=>p.endsWith('.woff2')))
          assert.equal(used.size,4)
          assert.ok(shot.equals(baseline.get(width)), 'Full screenshot differs at '+width)
          await cdp('Page.bringToFront')
          await cdp('Emulation.setFocusEmulationEnabled',{enabled:true})
          await cdp('Browser.grantPermissions',{origin:base,permissions:['clipboardReadWrite','clipboardSanitizedWrite']})
          await click('button[data-copy="prompt"]')
          assert.equal(await evaluate("document.querySelector('button[data-copy=prompt]').textContent"),'Copied')
          transfers=[]
          await go('/guide',width,height,base)
          console.log('Warm guide transfer',transfers.reduce((n,row)=>n+row.bytes,0),transfers.length)
          assert.ok(!transfers.some(t=>used.has(t.path) && t.path.startsWith('/vea-assets/')))
          assert.equal(await evaluate('document.querySelector("#update").textContent'),'How do I update a local VEA installation?')
          await cdp('Emulation.setScriptExecutionDisabled',{value:true})
          try {
            const prev=loaded
            await cdp('Page.navigate',{url:base+'/'})
            await until(()=>loaded>prev,'no JS page')
            const {root:dom}=await cdp('DOM.getDocument')
            const {nodeIds}=await cdp('DOM.querySelectorAll',{nodeId:dom.nodeId,selector:'article[data-skill]'})
            assert.equal(nodeIds.length,47)
          } finally { await cdp('Emulation.setScriptExecutionDisabled',{value:false}) }
          for(const path of ['/prompt-studio','/leaderboard']) {
            await go(path,width,height,base)
            const fonts=await evaluate(`Promise.all(Array.from(document.fonts, async face => {
              await face.load()
              return face.status
            }))`)
            assert.ok(fonts.length>=3 && fonts.every(s=>s==='loaded'),path+' hosted font load')
            assert.equal(await evaluate('!!document.querySelector("#vea-analytics")'),false)
            console.log('PASS hosted fonts',path,width,fonts.length)
          }
        }
      }
    } finally { srv.closeAllConnections();srv.close() }
  }
  assert.deepEqual(failed,[])
  console.log('PASS full pixel parity, asset reuse, no-JS and clipboard')
}

// Browser signals must win even over saved consent. All three network boundaries
// (the isolated frame, the tag, and the collector) are intercepted by this test.
async function checkBrowserPrivacy() {
  const key = 'vea.analytics.v1'
  const totals = () => [loadCount, hits.length, events.length]
  const before = totals()
  const status = () => evaluate('document.querySelector("#vea-analytics output").textContent')
  const saved = () => evaluate(`localStorage.getItem('${key}')`)
  const noFrame = () => evaluate('!document.querySelector("iframe[sandbox]")')
  const cases = [
    ['navigator', 'globalPrivacyControl', true, '/panduan'],
    ['navigator', 'doNotTrack', '1', '/guide'],
    ['navigator', 'doNotTrack', 'yes', '/guide'],
    ['window', 'doNotTrack', ' YES ', '/panduan'],
    ['navigator', 'msDoNotTrack', 1, '/guide'],
    ['navigator', 'globalPrivacyControl', 'throws', '/guide']
  ]
  for (const [target, prop, value, path] of cases) {
    await go('about:blank',1280,850,'')
    const getter = value==='throws' ? 'throw Error("setting unavailable")' : 'return '+JSON.stringify(value)
    const init=await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`
      if (location.origin===${JSON.stringify(origin)}) {
        Object.defineProperty(${target},'${prop}',{get(){ ${getter} },configurable:true})
        localStorage.setItem('${key}','yes')
      }`})
    await go(path+'?example=PRIVATE',390,844)
    await cdp('Page.removeScriptToEvaluateOnNewDocument',init)
    assert.equal(await noFrame(),true)
    assert.equal(await saved(),null)
    assert.match(await status(),path==='/panduan' ? /^Nonaktif.*Global Privacy Control/ : /^Off.*Do Not Track/)
    assert.equal(await evaluate('document.querySelector("[data-choice=yes]").disabled'),true)
    if (value===true) {
      await click('#vea-analytics summary')
      await capture('browser-privacy-id')
    }
    assert.deepEqual(totals(),before,prop)
  }
  await go('/guide?race=PRIVATE')
  await click('#vea-analytics summary')
  // A signal can change between opening the preferences and clicking Allow.
  await evaluate(`Object.defineProperty(navigator,'globalPrivacyControl',{value:true,configurable:true});true`)
  await click('[data-choice="yes"]')
  assert.equal(await saved(),null)
  assert.equal(await noFrame(),true)
  assert.deepEqual(totals(),before)
  await evaluate(`localStorage.setItem('${key}','no')
    document.dispatchEvent(new Event('visibilitychange'));true`)
  assert.equal(await saved(),'no')
  await evaluate(`Object.defineProperty(navigator,'globalPrivacyControl',{value:false,configurable:true})
    Object.defineProperty(navigator,'doNotTrack',{value:'0',configurable:true})
    document.dispatchEvent(new Event('visibilitychange'));true`)
  assert.equal(await status(),'Off')
  assert.deepEqual(totals(),before)
  // If a signal arrives during frame loading, no start message can reach the SDK.
  await evaluate(`document.addEventListener('load', e => {
    if (e.target.matches?.('iframe[sandbox]'))
      Object.defineProperty(navigator,'globalPrivacyControl',{value:true,configurable:true})
  },{capture:true,once:true});true`)
  await click('[data-choice="yes"]')
  await until(noFrame,'opt-out during frame load')
  assert.deepEqual(totals(),[before[0]+1,before[1],before[2]])
  assert.equal(await saved(),null)
  await evaluate(`Object.defineProperty(navigator,'globalPrivacyControl',{value:false,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'));true`)
  await click('[data-choice="yes"]')
  await until(()=>events.length===before[2]+1,'normal opt-in after browser settings change')
  await evaluate(`Object.defineProperty(navigator,'doNotTrack',{value:'1',configurable:true})
    document.dispatchEvent(new Event('visibilitychange'));true`)
  await until(noFrame,'withdrawal on visibility change')
  assert.equal(await saved(),null)
  assert.match(await status(),/^Off.*Do Not Track/)
  // Simulate a restored page with a stale grant and an active opt-out.
  await evaluate(`localStorage.setItem('${key}','yes')
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));true`)
  assert.equal(await saved(),null)
  await evaluate(`localStorage.setItem('${key}','yes')
    window.dispatchEvent(new StorageEvent('storage',{key:'${key}',newValue:'yes'}));true`)
  await wait(150)
  assert.equal(await noFrame(),true)
  assert.equal(await saved(),null)
  assert.deepEqual(totals(),[before[0]+2,before[1]+1,before[2]+1])
  assert.deepEqual(failed,[])
  console.log('PASS GPC, DNT, blocked settings, Allow race, visibility and simulated restore/storage events')
}

const timeout=setTimeout(()=>{console.error('Browser deadline',failed,hits);browser.kill();process.exitCode=1},70000)
try{
  const t=await cdp('Target.createTarget',{url:'about:blank'})
  tab=(await cdp('Target.attachToTarget',{targetId:t.targetId,flatten:true})).sessionId
  for(const method of ['Page.enable','Runtime.enable','Fetch.enable']) await cdp(method)
  await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  const choice = value => click('[data-choice="'+value+'"]')
  const summary = '#vea-analytics summary'
  const clickEvents = () => calls.filter(c => c[0]==='event').map(c=>c[1])
  const cookies = () => evaluate('document.cookie')
  const noTag = async () => assert.equal(await evaluate('document.querySelectorAll("iframe[sandbox]").length'),0)
  await go('/?secret=PRIVATE#PRIVATE')
  assert.deepEqual(hits,[])
  assert.equal(await cookies(),'')
  await noTag()
  await capture('desktop')
  await click(summary)
  await choice('no')
  await go('/panduan?campaign=PRIVATE#connect',390,844)
  assert.deepEqual(hits,[])
  assert.equal(await cookies(),'')
  await click(summary)
  await evaluate('scrollTo(0,document.body.scrollHeight)')
  await wait(150)
  await capture('consent-mobile')
  assert.equal(loadCount,0)
  await choice('yes')
  await until(()=>calls.some(c=>c[1]==='page_view'),'missing page view')
  assert.deepEqual(hits,[[sdk,'']])
  assert.equal(calls[0][0],'consent')
  assert.equal(calls[0][2].analytics_storage,'granted')
  for(const key of ['ad_storage','ad_user_data','ad_personalization']) assert.equal(calls[0][2][key],'denied')
  const config=calls.find(c=>c[0]==='config')[2]
  for(const k of ['send_page_view','allow_google_signals','allow_ad_personalization_signals']) assert.equal(config[k],false)
  assert.equal(config.page_location,origin+'/panduan')
  assert.equal(config.page_referrer,'')
  assert.equal(config.user_id,undefined)
  const defaults = calls.find(c=>c[0]==='set')
  assert.deepEqual(defaults[1],config)
  assert.ok(calls.indexOf(defaults)<calls.findIndex(c=>c[0]==='js'))
  assert.equal(config.cookie_expires,0)
  assert.equal(config.cookie_flags,'SameSite=None;Secure;Partitioned')
  assert.deepEqual(clickEvents(),['page_view'])
  await evaluate(`const child=document.querySelector('iframe[sandbox]').contentWindow
    child.postMessage({page:'/file'},'https://vea-lab.vercel.app')
    child.postMessage('PRIVATE','https://vea-lab.vercel.app')
    true`)
  await wait(150)
  assert.deepEqual(clickEvents(),['page_view'])
  await go('/?q=PRIVATE#about',390,844)
  await until(()=>clickEvents().length===2,'missing remembered opt-in')
  await evaluate('scrollTo(0,0)')
  await wait(150)
  await capture('mobile')
  await evaluate(`document.getElementById('task').value='PRIVATE'
    document.addEventListener('click', e=>{if(e.target.closest('a')){e.preventDefault();e.stopImmediatePropagation()}},true)
    document.querySelector('header a.git').click()
    true`)
  await click('header a.git')
  await click('header .install')
  await click('a[href="/guide"]')
  await evaluate("document.querySelector('details.basis').open=true")
  await click('a[download]')
  await click('button[data-copy="prompt"]')
  await until(()=>clickEvents().length>=7,'manual click attempts')
  assert.deepEqual(clickEvents(),['page_view','page_view','github_click','install_click','guide_click','download_attempt','copy_attempt'])
  assert.equal(JSON.stringify(calls).includes('PRIVATE'),false)
  assert.ok(calls.filter(c=>c[0]==='event').every(c=>c[2].page_referrer==='' &&
    [origin+'/',origin+'/panduan'].includes(c[2].page_location) &&
    Object.keys(c[2]).sort().join(',')==='page_location,page_referrer,page_title,send_to'))
  assert.deepEqual(hits,[[sdk,''],[sdk,'']])
  for (const path of ['/file','/prompt-studio','/leaderboard','/buat']) {
    await go(path+'?q=PRIVATE')
    assert.equal(await evaluate('!!document.getElementById("vea-analytics")'),false)
    await noTag()
  }
  assert.equal(hits.length,2,JSON.stringify(hits))
  await go('/guide')
  await until(()=>clickEvents().length===8,'missing allowed guide visit')
  await evaluate("document.cookie='vea_ga=QA;Path=/;Secure';document.cookie='other=QA;Path=/;Secure'")
  await click(summary)
  await choice('revoke')
  await until(()=>evaluate('!document.querySelector("iframe[sandbox]")'),'frame cleanup')
  await noTag()
  const jar=(await cdp('Storage.getCookies',{},undefined)).cookies
  assert.equal(jar.some(c=>c.domain==='vea-lab.vercel.app' && c.name==='vea_ga'),false)
  assert.equal(await cookies(),'other=QA')
  await go('/?return=PRIVATE')
  await click('button[data-copy="prompt"]')
  await noTag()
  assert.equal(hits.length,3)
  assert.equal(clickEvents().length,8)
  const storageTrap = await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`
    if(location.host==='vea.manef.dev') Object.defineProperty(window,'localStorage',{get(){ throw new Error('Blocked storage') }})
  `})
  await go('/guide?blocked=1')
  await click(summary)
  assert.equal(await evaluate('document.querySelector("[data-choice=yes]").disabled'),true)
  await noTag()
  assert.equal(hits.length,3)
  assert.equal(loadCount,3)
  assert.ok(hits.every(r=>r[0]===sdk && !r[1]))
  assert.deepEqual(events,calls.filter(c=>c[0]==='event'))
  assert.deepEqual(failed,[])
  console.log('PASS consent, decline, revoke, storage errors, private routes, SDK referrer, fixed payloads')
  await cdp('Page.removeScriptToEvaluateOnNewDocument',storageTrap)
  await checkBrowserPrivacy()
  if (offline && hosted) await comparePages(offline,hosted)
} finally {
  clearTimeout(timeout)
  browser.kill()
  await wait(130)
  rmSync(browserDir,{recursive:true,force:true})
}
