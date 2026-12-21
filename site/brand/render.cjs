// Optional artwork refresh only. The offline build uses the checked-in PNGs.
// Run with Node, Playwright, Chromium and ImageMagick. No external fonts or network calls.
const fs = require('node:fs')
const path = require('node:path')
const {chromium} = require('playwright')
const {execFileSync} = require('node:child_process')
const captions = require('./captions.json')
const read = name => fs.readFileSync(path.join(__dirname, '..', name))
const mark = read('vea.svg').toString()
const font = name => 'data:font/woff2;base64,' + read('overview/'+name+'.woff2').toString('base64')
const output = name => path.join(__dirname, name+'.png')
const ink = '#252320', paper = '#fcfaf8'
const css = `
@font-face{font-family:News;src:url("${font('newsreader')}");font-weight:200 800}
@font-face{font-family:News;src:url("${font('newsreader-italic')}");font-style:italic;font-weight:200 800}
@font-face{font-family:DM;src:url("${font('dm-sans')}");font-weight:200 800}
body{margin:0;background:${paper};color:${ink};font-family:News;display:grid;place-items:center;height:100vh}
main{text-align:center;position:relative}
header{display:flex;align-items:center;justify-content:center;font-size:44px;font-weight:475;letter-spacing:-1.7px;gap:14px}
header svg{width:48px;height:48px;transform:translateY(-5px)}
h1{margin:62px 0 45px;font-size:102px;line-height:.98;font-weight:410;letter-spacing:-4px;font-variation-settings:'opsz' 32}
footer{font:520 19px DM;letter-spacing:4px;text-transform:uppercase;color:#60584e}
span{display:inline-block;width:6px;height:6px;background:#b9653b;transform:rotate(45deg);margin:0 21px 4px 17px}
aside{position:absolute;inset:0;overflow:hidden}
aside svg{width:100%;height:100%}`
function lines() {
  // A fan of page edges, clear of the center square when a client crops the card.
  return Array.from({length:24},(_,i)=>{
    const x=40+i*9
    return `<path d="M-20 ${60-i*13} Q${x+23} 302 ${x} 343 T-45 ${582+i*11}" fill="none" stroke="${i%6===5?'#aa633f':'#c7b298'}" stroke-width="1.6"/>`
  }).join('')
}
async function render() {
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium'})
  try {
    const page=await browser.newPage({viewport:{width:1200,height:630}})
    await page.route('**/*', route=>route.abort())
    await page.setContent(`<style>${css}</style><aside><svg viewBox="0 0 1200 630"><g id="fan">${lines()}</g><use href="#fan" transform="translate(1200 630) rotate(180)"/></svg></aside>
      <main><header>${mark}VEA Lab</header><h1><bdi></bdi><br><i></i></h1><footer>Verify<span></span>Evolve<span></span>Adapt</footer></main>`)
    for (const [name,copy] of Object.entries(captions)) {
      await page.evaluate(async ([a,b])=>{
        const h = document.querySelector('h1')
        h.firstChild.textContent = a
        h.lastChild.textContent = b
        h.style.fontSize='102px'
        await document.fonts.ready
        if([...document.fonts].some(f=>f.status!=='loaded')) throw Error('Font unavailable')
        while(h.offsetWidth>590 && parseInt(h.style.fontSize)>76) h.style.fontSize=parseInt(h.style.fontSize)-1+'px'
        if(h.offsetWidth>590) throw Error('Title outside square safe area')
      },copy)
      const target=name==='index'?path.join(__dirname,'../vea-lab.png'):output('share-'+name)
      execFileSync('convert',['png:-','-strip','+dither','-colors','128','PNG8:'+target],
        {input:await page.screenshot()})
    }
    for(const size of [16,32,48,180,192,512]){
      await page.setViewportSize({width:size,height:size})
      const w = size <= 48 ? size : Math.round(size * .76)
      await page.setContent(`<style>body{margin:0;background:${paper};height:100vh;display:grid;place-items:center}svg{width:${w}px;height:${w}px}</style>${mark}`)
      await page.screenshot({path:output('icon-'+size)})
    }
  } finally { await browser.close() }
}
render().catch(e=>{console.error(e);process.exitCode=1})
