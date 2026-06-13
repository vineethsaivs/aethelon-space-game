// Reach The Maw and fly at the capital ship to verify it renders + fights.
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
await new Promise((r) => setTimeout(r, 1400))
await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')).find(x => /BEGIN/i.test(x.textContent||'')); b && b.click() })
await new Promise((r) => setTimeout(r, 400))
await page.keyboard.press('Space')
await new Promise((r) => setTimeout(r, 800))
await page.keyboard.press('KeyM') // warp to system 2
await new Promise((r) => setTimeout(r, 2600))
await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')).find(x => /ENTER THE WORMHOLE/i.test(x.textContent||'')); b && b.click() })
await new Promise((r) => setTimeout(r, 500))
await page.keyboard.press('Space') // skip intro in system 2
await new Promise((r) => setTimeout(r, 400))
// fly toward the capital (it sits +X, +Y, -Z of spawn) while firing
await page.mouse.move(1140, 450)
await page.keyboard.down('KeyW')
await page.keyboard.down('ShiftLeft')
await page.mouse.down()
await new Promise((r) => setTimeout(r, 5500))
await page.mouse.move(1080, 470)
await new Promise((r) => setTimeout(r, 400))
await page.screenshot({ path: 'screenshots/p6-capital.png' })
await browser.close()
console.log(errors.length ? errors.join('\n') : 'clean console — capital captured')
