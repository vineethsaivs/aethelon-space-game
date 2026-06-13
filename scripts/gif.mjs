// Capture a short gameplay GIF, robustly. title -> BEGIN -> skip intro -> fly +
// bank + fire, grabbing frames, then assemble with ffmpeg. Lean + fault-tolerant.
import puppeteer from 'puppeteer-core'
import { spawnSync } from 'node:child_process'
import { mkdirSync, rmSync, readdirSync } from 'node:fs'

const url = process.env.URL || 'http://localhost:5173/'
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const DIR = '/tmp/aeth-frames'
const OUT = 'screenshots/aethelon.gif'
const W = 800, H = 450, FRAMES = 18, INTERVAL = 110

rmSync(DIR, { recursive: true, force: true })
mkdirSync(DIR, { recursive: true })

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  protocolTimeout: 60000,
  args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-webgl', '--use-gl=angle', `--window-size=${W},${H}`],
})
try {
  const page = await browser.newPage()
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 })
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 })
  await new Promise((r) => setTimeout(r, 2000))
  await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')).find(x => /BEGIN/i.test(x.textContent || '')); b && b.click() })
  await new Promise((r) => setTimeout(r, 500))
  await page.keyboard.press('Space')
  await new Promise((r) => setTimeout(r, 400))
  await page.keyboard.down('KeyW')
  await page.mouse.down()
  for (let i = 0; i < FRAMES; i++) {
    const ang = (i / FRAMES) * Math.PI * 2
    await page.mouse.move(W / 2 + Math.sin(ang) * 190, H / 2 - 24 + Math.cos(ang * 0.7) * 56)
    await page.screenshot({ path: `${DIR}/f${String(i).padStart(3, '0')}.png` })
    await new Promise((r) => setTimeout(r, INTERVAL))
  }
} catch (e) {
  console.log('capture warning: ' + e.message)
} finally {
  await browser.close()
}

const n = readdirSync(DIR).filter((f) => f.startsWith('f')).length
if (n < 8) { console.log('only ' + n + ' frames; aborting'); process.exit(1) }
const pal = `${DIR}/pal.png`
spawnSync('ffmpeg', ['-y', '-i', `${DIR}/f%03d.png`, '-vf', 'fps=12,scale=640:-1:flags=lanczos,palettegen=stats_mode=diff', pal], { stdio: 'ignore' })
const r = spawnSync('ffmpeg', ['-y', '-i', `${DIR}/f%03d.png`, '-i', pal, '-lavfi', 'fps=12,scale=640:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=3', OUT], { stdio: 'ignore' })
console.log(r.status === 0 ? `GIF written from ${n} frames -> ${OUT}` : 'ffmpeg failed status ' + r.status)
