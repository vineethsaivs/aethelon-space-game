// Perf probe: loads the game, skips the intro, holds throttle + fire to force a
// combat scene, and measures average / 1%-low FPS over a window via an in-page rAF
// counter. Headless ANGLE is slower than a real GPU, so treat numbers as relative.
// Usage: node scripts/perf.mjs [seconds] [press]
import puppeteer from 'puppeteer-core'
const secs = Number(process.argv[2] || 6)
const press = (process.argv[3] || 'Space').split(',').filter(Boolean)
const url = process.env.URL || 'http://localhost:5173/'
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-webgl', '--use-gl=angle', '--use-angle=metal', '--window-size=1920,1080'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 })
await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 })
await new Promise((r) => setTimeout(r, 1500))
for (const k of press) { await page.keyboard.press(k); await new Promise((r) => setTimeout(r, 60)) }
await page.mouse.move(980, 520)
await page.keyboard.down('KeyW')
await page.mouse.down()

const result = await page.evaluate((seconds) => new Promise((resolve) => {
  const dts = []
  let last = performance.now()
  const start = last
  function tick(now) {
    dts.push(now - last)
    last = now
    if (now - start < seconds * 1000) requestAnimationFrame(tick)
    else {
      dts.sort((a, b) => a - b)
      const avg = dts.reduce((s, d) => s + d, 0) / dts.length
      const p99 = dts[Math.floor(dts.length * 0.99)]
      resolve({ frames: dts.length, avgFps: 1000 / avg, lowFps: 1000 / p99, worstMs: dts[dts.length - 1] })
    }
  }
  requestAnimationFrame(tick)
}), secs)

console.log(JSON.stringify(result, null, 2))
await browser.close()
