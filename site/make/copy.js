document.querySelectorAll('[data-copy]').forEach(button => {
  button.hidden = false
  button.onclick = async () => {
    const text = document.getElementById(button.dataset.copy)
    let label = 'Tersalin'
    try { await navigator.clipboard.writeText(text.textContent) }
    catch { getSelection().selectAllChildren(text); label = 'Sudah dipilih' }
    button.textContent = document.getElementById('said').textContent = label
    setTimeout(() => { button.textContent = 'Salin' }, 2500)
  }
})
const open = () => { const pick = document.getElementById('pilih-' + location.hash.slice(1)); if (pick) pick.checked = true }
addEventListener('hashchange', open)
open()
