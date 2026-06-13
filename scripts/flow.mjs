// End-to-end flow probe: title -> click BEGIN -> skip intro -> fly + fight, then
// screenshot. Reports console errors. Usage: node scripts/flow.mjs out.png [waitMs]
import puppeteer from 'puppeteer-core'
const out = process.argv[2] || 'screenshots/flow.png'
const waitMs = Number(process.argv[3] || 7000)
const url = process.env.URL || 'http://localhost:5173/'
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-webgl', '--use-gl=angle', '--use-angle=metal', '--window-size=1920,1080'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 })
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()) })
page.on('pageerror', (e) => errors.push('PAGE: ' + e.message))

await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 })
await new Promise((r) => setTimeout(r, 1500))

// click the BEGIN button by its text
const clicked = await page.evaluate(() => {
  const btns = Array.from(document.querySelectorAll('button'))
  const b = btns.find((x) => /BEGIN/i.test(x.textContent || ''))
  if (b) { b.click(); return true }
  return false
})
await new Promise((r) => setTimeout(r, 600))
await page.keyboard.press('Space') // skip intro
await new Promise((r) => setTimeout(r, 200))
await page.mouse.move(990, 520)
await page.keyboard.down('KeyW')
await page.mouse.down()
await new Promise((r) => setTimeout(r, waitMs))
await page.mouse.move(1050, 480)
await new Promise((r) => setTimeout(r, 300))
await page.screenshot({ path: out })
await browser.close()

console.log((clicked ? 'BEGIN clicked. ' : 'BEGIN NOT FOUND. ') + (errors.length ? errors.join('\n') : 'clean console') + ' -> ' + out)
