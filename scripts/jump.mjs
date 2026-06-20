// Debug: BEGIN -> jump to a system (Digit1/2/3) -> capture. Usage: node scripts/jump.mjs <out.png> <digit> [waitMs] [keys] [mouse]
import puppeteer from 'puppeteer-core'
const out = process.argv[2] || 'screenshots/jump.png'
const digit = process.argv[3] || 'Digit3'
const waitMs = Number(process.argv[4] || 3000)
const heldKeys = (process.argv[5] || '').split(',').filter(Boolean)
const mouse = (process.argv[6] || '640,330').split(',').map(Number)
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-webgl', '--use-gl=angle', '--use-angle=metal', '--window-size=1920,1080'] })
const p = await b.newPage(); await p.setViewport({ width: 1920, height: 1080 })
const errs = []; p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) }); p.on('pageerror', (e) => errs.push(e.message))
await p.goto('http://localhost:5173/', { waitUntil: 'networkidle2', timeout: 30000 }); await new Promise((r) => setTimeout(r, 1800))
await p.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => /BEGIN/i.test(e.textContent || '')); x && x.click() })
await new Promise((r) => setTimeout(r, 500)); await p.keyboard.press('Space'); await new Promise((r) => setTimeout(r, 500))
await p.keyboard.press(digit); await new Promise((r) => setTimeout(r, 700)); await p.keyboard.press('Space'); await new Promise((r) => setTimeout(r, 1400))
await p.mouse.move(mouse[0], mouse[1])
for (const k of heldKeys) { if (k.startsWith('m')) await p.mouse.down(); else await p.keyboard.down(k) }
await new Promise((r) => setTimeout(r, waitMs))
await p.mouse.move(mouse[0], mouse[1]); await new Promise((r) => setTimeout(r, 300))
await p.screenshot({ path: out })
await b.close(); console.log(errs.length ? errs.join('\n') : 'clean -> ' + out)
