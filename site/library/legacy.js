/* Links shared before the planner page was removed. Every page that receives them reads this one map. */
function legacy(hash, here = '') {
  const [name, key = '', last = ''] = hash.replace(/^#/, '').split('?')[0].split('/').map(part => /^[\w-]*$/.test(part) ? part : '')
  const at = (page, ...path) => page + (path.some(Boolean) ? '#' + path.filter(Boolean).join('/') : '')
  const board = id => at('/leaderboard', id && 'board', {files:'overall', quiz:'guides', 'tool-calls':'mcp', 'model-study':'routing'}[id] || id)
  const pages = {
    results: () => key === 'board' ? board(last) : key === 'all' ? at('/leaderboard', 'all') :
      ['methodology', 'study', 'changes'].includes(key) ? at('/leaderboard', 'methodology', last) :
      ['', 'model', 'compare'].includes(key) ? '/leaderboard' : board(key),
    leaderboard: () => board(key),
    optimize: () => '/leaderboard',
    board: () => board(key),
    methodology: () => at('/leaderboard', 'methodology', key),
    studio: () => at('/prompt-studio', key),
    prompts: () => at('/prompts', key),
    setup: () => '/guide#connect',
    planner: () => at('/', 'workflows', key),
    skills: () => key ? at('/', 'skills', key) : '/#all'
  }
  const target = Object.hasOwn(pages, name) ? pages[name]() : ''
  return target && target !== (here + hash) ? target : ''
}
if (typeof module !== 'undefined') module.exports = legacy
