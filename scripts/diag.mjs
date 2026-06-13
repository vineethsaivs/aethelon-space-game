import puppeteer from 'puppeteer-core'
const url = process.env.URL || 'http://localhost:5173/'
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-webgl', '--use-gl=angle', '--window-size=1920,1080'],
})
const page = await browser.newPage()
const logs = []
await page.evaluateOnNewDocument(() => {
  window.__errs = []
  window.addEventListener('error', (e) =>
    window.__errs.push('ERROR: ' + (e.error?.stack || e.message)))
  window.addEventListener('unhandledrejection', (e) =>
    window.__errs.push('REJECT: ' + (e.reason?.stack || e.reason)))
})
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`))
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`))
page.on('response', (r) => { if (r.status() >= 400) logs.push(`[${r.status()}] ${r.url()}`) })
await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 })
await new Promise((r) => setTimeout(r, 2500))
const errs = await page.evaluate(() => window.__errs || [])
const overlay = await page.evaluate(() => {
  const o = document.querySelector('vite-error-overlay')
  if (!o) return null
  return o.shadowRoot?.textContent?.slice(0, 1500) || 'overlay present'
})
console.log('WINDOW ERRORS:\n' + (errs.join('\n') || '(none)'))
console.log('\nVITE OVERLAY:\n' + (overlay || '(none)'))
console.log('\nLOGS:\n' + (logs.join('\n') || '(none)'))
await browser.close()
