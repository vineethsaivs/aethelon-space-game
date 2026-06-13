// Verify warp -> upgrade -> system 2 flow. title -> BEGIN -> skip intro -> press M
// (warp) -> capture during whiteout, then capture upgrade screen, then continue.
import puppeteer from 'puppeteer-core'
const url = process.env.URL || 'http://localhost:5173/'
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new',
  args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-webgl', '--use-gl=angle', '--use-angle=metal', '--window-size=1920,1080'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 })
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()) })
page.on('pageerror', (e) => errors.push('PAGE: ' + e.message))
await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 })
await new Promise((r) => setTimeout(r, 1500))
await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')).find(x => /BEGIN/i.test(x.textContent||'')); b && b.click() })
await new Promise((r) => setTimeout(r, 500))
await page.keyboard.press('Space')
await new Promise((r) => setTimeout(r, 1500))
await page.keyboard.press('KeyM') // begin warp
await new Promise((r) => setTimeout(r, 900))
await page.screenshot({ path: 'screenshots/p8-warp.png' })   // mid-whiteout
await new Promise((r) => setTimeout(r, 1400))
await page.screenshot({ path: 'screenshots/p8-upgrade.png' }) // upgrade screen
// click ENTER THE WORMHOLE to go to system 2
await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')).find(x => /ENTER THE WORMHOLE/i.test(x.textContent||'')); b && b.click() })
await new Promise((r) => setTimeout(r, 600))
await page.keyboard.press('Space')
await new Promise((r) => setTimeout(r, 2500))
await page.mouse.move(1100, 500)
await new Promise((r) => setTimeout(r, 400))
await page.screenshot({ path: 'screenshots/p8-system2.png' }) // The Maw
await browser.close()
console.log(errors.length ? errors.join('\n') : 'clean console — warp/upgrade/system2 captured')
