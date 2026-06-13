// QA screenshot tool (not part of the shipped game). Drives the installed Chrome
// via puppeteer-core to capture the running dev build and dump console errors.
// Usage: node scripts/shot.mjs <outfile.png> [waitMs] [keys]
import puppeteer from 'puppeteer-core'

const out = process.argv[2] || 'screenshots/shot.png'
const waitMs = Number(process.argv[3] || 4500)
const keys = (process.argv[4] || '').split(',').filter(Boolean)
const url = process.env.URL || 'http://localhost:5173/'
const CHROME =
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: [
    '--no-sandbox',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--enable-gpu-rasterization',
    '--use-gl=angle',
    '--use-angle=metal',
    '--window-size=1920,1080',
  ],
})
const page = await browser.newPage()
await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 })

const errors = []
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('CONSOLE ERROR: ' + m.text())
})
page.on('pageerror', (e) => errors.push('PAGE ERROR: ' + e.message))

await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 })
await new Promise((r) => setTimeout(r, waitMs))

// optional simulated input (e.g., hold throttle/boost while shooting)
for (const k of keys) {
  if (k.startsWith('m')) {
    await page.mouse.move(1100, 420)
    await page.mouse.down()
  } else {
    await page.keyboard.down(k)
  }
}
if (keys.length) await new Promise((r) => setTimeout(r, 1200))

await page.screenshot({ path: out })
await browser.close()

if (errors.length) {
  console.log(errors.join('\n'))
  process.exitCode = 2
} else {
  console.log('OK ' + out + ' (clean console)')
}
