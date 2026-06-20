// Capture a Photo Mode hero shot: BEGIN -> jump to a system -> P (photo) -> orbit.
// Usage: node scripts/photo.mjs <out.png> <digit> [mx,my]
import puppeteer from 'puppeteer-core'
const out = process.argv[2] || 'screenshots/photo.png'
const digit = process.argv[3] || 'Digit3'
const mouse = (process.argv[4] || '1180,420').split(',').map(Number)
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-webgl', '--use-gl=angle', '--use-angle=metal', '--window-size=1920,1080'] })
const p = await b.newPage(); await p.setViewport({ width: 1920, height: 1080 })
const errs = []; p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) }); p.on('pageerror', (e) => errs.push(e.message))
await p.goto('http://localhost:5173/', { waitUntil: 'networkidle2', timeout: 30000 }); await new Promise((r) => setTimeout(r, 1800))
await p.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => /BEGIN/i.test(e.textContent || '')); x && x.click() })
await new Promise((r) => setTimeout(r, 500)); await p.keyboard.press('Space'); await new Promise((r) => setTimeout(r, 500))
await p.keyboard.press(digit); await new Promise((r) => setTimeout(r, 700)); await p.keyboard.press('Space'); await new Promise((r) => setTimeout(r, 1500))
// enter photo mode, orbit a touch, let it settle
await p.keyboard.press('KeyP'); await new Promise((r) => setTimeout(r, 300))
await p.mouse.move(mouse[0], mouse[1]); await new Promise((r) => setTimeout(r, 1400))
await p.mouse.move(mouse[0], mouse[1]); await new Promise((r) => setTimeout(r, 400))
await p.screenshot({ path: out })
await b.close(); console.log(errs.length ? errs.join('\n') : 'clean -> ' + out)
