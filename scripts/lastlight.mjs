// Reach the third system (Last Light) via two warps and capture the living star +
// aurora nebula, then fly at the Leviathan boss.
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
await new Promise((r) => setTimeout(r, 1800))
const clickWormhole = async () => page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')).find(x => /ENTER THE WORMHOLE/i.test(x.textContent||'')); b && b.click() })

await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')).find(x => /BEGIN/i.test(x.textContent||'')); b && b.click() })
await new Promise((r) => setTimeout(r, 600))
// warp 1: Emberfall -> The Maw
await page.keyboard.press('Space'); await new Promise((r) => setTimeout(r, 800))
await page.keyboard.press('KeyM'); await new Promise((r) => setTimeout(r, 2800))
await clickWormhole(); await new Promise((r) => setTimeout(r, 700))
// warp 2: The Maw -> Last Light
await page.keyboard.press('Space'); await new Promise((r) => setTimeout(r, 1000))
await page.keyboard.press('KeyM'); await new Promise((r) => setTimeout(r, 2800))
await clickWormhole(); await new Promise((r) => setTimeout(r, 700))
// in Last Light now: skip intro, capture the arrival (living star + aurora)
await page.keyboard.press('Space'); await new Promise((r) => setTimeout(r, 1400))
await page.mouse.move(620, 330)
await new Promise((r) => setTimeout(r, 2500))
await page.screenshot({ path: 'screenshots/s3-lastlight.png' })
// fly at the Leviathan boss (it sits ahead, +X +Y of spawn) while firing
await page.mouse.move(1130, 450)
await page.keyboard.down('KeyW'); await page.keyboard.down('ShiftLeft'); await page.mouse.down()
await new Promise((r) => setTimeout(r, 5500))
await page.mouse.move(1040, 470)
await new Promise((r) => setTimeout(r, 400))
await page.screenshot({ path: 'screenshots/s3-leviathan.png' })
// trigger Drift to capture the slow-mo overlay
await page.keyboard.press('KeyF'); await new Promise((r) => setTimeout(r, 500))
await page.screenshot({ path: 'screenshots/s3-drift.png' })
await browser.close()
console.log(errors.length ? errors.join('\n') : 'clean console — last light + leviathan + drift captured')
