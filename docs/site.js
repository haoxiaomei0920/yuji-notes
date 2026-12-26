'use strict'
const one = (q) => document.querySelector(q)
const all = (q) => [...document.querySelectorAll(q)]
const isWindows = /Win/i.test(navigator.userAgentData?.platform || navigator.platform)
document.documentElement.classList.toggle('windows', isWindows)

function setGuide(platform) {
  for (const button of all('[data-guide]')) button.setAttribute('aria-pressed', String(button.dataset.guide === platform))
  for (const step of all('[data-for]')) step.hidden = step.dataset.for !== platform
  for (const key of all('[data-key]')) key.textContent = platform === 'win'
    ? 'Ctrl+' + key.dataset.key
    : '⌘ ' + key.dataset.key.replace('Shift+', '⇧ ')
}
setGuide(isWindows ? 'win' : 'mac')
for (const button of all('[data-guide]')) button.onclick = () => setGuide(button.dataset.guide)

const menu = one('.toggle')
function nav(open) {
  menu.setAttribute('aria-expanded', String(open))
  one('#nav').classList.toggle('show', open)
}
menu.onclick = () => nav(menu.getAttribute('aria-expanded') === 'false')
document.addEventListener('click', e => {
  if (!menu.contains(e.target)) nav(false)
})
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    nav(false)
    menu.focus()
  }
})
const pictures = all('[data-img]')
const shot = one('#shot')
const lightbox = one('#lightbox')
const full = one('#lightbox img')
let current = 0
function select(pos) {
  current = (pos + pictures.length) % pictures.length
  const button = pictures[current]
  for (const item of pictures) item.setAttribute('aria-pressed', String(item === button))
  shot.src = 'images/' + button.dataset.img
  shot.alt = button.textContent + '，' + button.dataset.text
  one('.preview').setAttribute('aria-label', '放大查看' + button.textContent + '截图')
  one('.lights').hidden = ![0,1,3].includes(current)
  one('#caption').textContent = button.dataset.text
  if (lightbox.open) showFull()
}
function showFull() {
  full.src = shot.src
  full.alt = shot.alt
  if (!lightbox.open) lightbox.showModal()
  one('#lightbox div').scrollLeft = 0
}
pictures.forEach((item, i) => {item.onclick = () => select(i)})
one('.prev').onclick = () => select(current - 1)
one('.next').onclick = () => select(current + 1)
one('.preview').onclick = showFull
document.addEventListener('keydown', e => {
  if (!lightbox.open && !e.target.closest('#features')) return
  if (!['ArrowLeft','ArrowRight'].includes(e.key)) return
  e.preventDefault()
  select(current + (e.key === 'ArrowRight' ? 1 : -1))
  if (e.target.closest('.chapters')) pictures[current].focus({preventScroll:true})
})
for (const dialog of all('dialog')) {
  dialog.addEventListener('click', e => {
    if (e.target !== dialog) return
    const b = dialog.getBoundingClientRect()
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) dialog.close()
  })
}
const installer = one('#installer')
for (const link of all('[data-open]')) {
  link.setAttribute('aria-haspopup', 'dialog')
  link.onclick = e => {
    e.preventDefault()
    installer.showModal()
  }
}
let timer
function announce(text) {
  one('.toast').textContent = text
  clearTimeout(timer)
  timer = setTimeout(() => {one('.toast').textContent = ''}, 4500)
}
for (const link of all('[data-get]')) link.onclick = () => {
  setGuide(link.dataset.get)
  if (installer.open) installer.close()
  announce('正在前往 GitHub 下载。未开始下载时，请查看「常见问题」。')
}
for (const button of all('[data-copy]')) button.onclick = async () => {
  const url = one('link[rel=canonical]').href
  try {
    await navigator.clipboard.writeText(url)
    announce('官网链接已复制')
  } catch {
    window.prompt('复制屿记官网链接', url)
  }
}
