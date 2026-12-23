// Old shared links must reach a page that exists, and the answer checker must stay strict.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import legacy from './library/legacy.js'
import checkOutput from './prompt_studio/check.js'

const read = name => fs.readFileSync(path.join(process.argv[2], name + '.html'), 'utf8')
for (const [hash, target] of [
  ['#results', '/leaderboard'], ['#results/all', '/leaderboard#all'], ['#results/compare', '/leaderboard'],
  ['#results/board/rona', '/leaderboard#board/rona'], ['#results/board/files', '/leaderboard#board/overall'],
  ['#results/methodology/routing', '/leaderboard#methodology/routing'], ['#leaderboard', '/leaderboard'], ['#optimize', '/leaderboard'],
  ['#studio/vea-video-caption/idn', '/prompt-studio#vea-video-caption'], ['#studio', '/prompt-studio'],
  ['#prompts', '/prompts'], ['#setup', '/guide#connect'], ['#planner/website', '/#workflows/website'],
  ['#planner', '/#workflows'], ['#skills', '/#all'],
  // Current addresses on the home page stay where they are.
  ['', ''], ['#all', ''], ['#sources', ''], ['#workflows/video', ''], ['#skills/code-review', ''],
  // A crafted link cannot leave the site or add markup.
  ['#studio/"><img>', '/prompt-studio'], ['#results/board/%2F%2Fexample.com', '/leaderboard'], ['#constructor', '']
]) {
  assert.equal(legacy(hash, '/'), target, hash)
  if (!target) continue
  const [page, id = ''] = target.split('#')
  const html = read(page.slice(1) || 'index')
  if (['/guide', '/'].includes(page) && id) assert.ok(html.includes('id="' + id.split('/')[0] + '"'), target)
}
// The leaderboard receives its own old links and must not loop.
for (const hash of ['#overview', '#all', '#board/time', '#methodology', '#methodology/mcp']) assert.equal(legacy(hash, '/leaderboard'), '', hash)

assert.ok(checkOutput('json', '{"value": true}'))
assert.ok(!checkOutput('json', 'Answer\n{"value": true}'))
const srt = '1\n00:00:00,500 --> 00:00:03,250\nA\n\n2\n00:00:03,250 --> 00:00:04,600\nB'
assert.ok(checkOutput('srt', srt) && checkOutput('srt', srt.replaceAll('\n', '\r\n')))
for (const bad of [srt.slice(2), srt.replace('03,250', '07,600'), srt.replace('00,500', '60,000'), srt.replace('\n\n2', '\n2'), srt.replace('\n2', '\n3'), srt.slice(0, -2)])
  assert.ok(!checkOutput('srt', bad))
console.log('Old links and the JSON and SRT check verified.')
