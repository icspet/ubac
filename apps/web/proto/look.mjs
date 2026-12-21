import { chromium } from '@playwright/test'
const d = process.argv[2]; const b = await chromium.launch()
for (const [n, w, h] of [['wide', 1200, 1000], ['phone', 390, 844]]) { const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', e => console.log(e.message)); await p.goto('file:///' + d + '/page/index.html'); await p.waitForTimeout(1200); await p.screenshot({ path: `${d}/look-${n}.jpg`, type: 'jpeg', quality: 80, fullPage: n === 'phone' }); console.log(n, await p.evaluate(() => document.documentElement.scrollWidth)) }
await b.close()
