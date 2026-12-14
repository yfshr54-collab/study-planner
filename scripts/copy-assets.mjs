// Copies offline assets (PDF viewer + OCR engine/data) from node_modules into public/.
import { cpSync, mkdirSync, existsSync } from 'node:fs'

const nm = 'node_modules'
const copy = (from, to) => { if (existsSync(from)) cpSync(from, to, { recursive: true }) }

// OCR (tesseract.js) — served from ./ocr/, cached by the service worker on first use
mkdirSync('public/ocr/core', { recursive: true })
mkdirSync('public/ocr/lang', { recursive: true })
copy(`${nm}/tesseract.js/dist/worker.min.js`, 'public/ocr/worker.min.js')
for (const v of ['tesseract-core-lstm', 'tesseract-core-simd-lstm', 'tesseract-core-relaxedsimd-lstm']) {
  copy(`${nm}/tesseract.js-core/${v}.wasm.js`, `public/ocr/core/${v}.wasm.js`)
}
copy(`${nm}/@tesseract.js-data/ara/4.0.0_best_int/ara.traineddata.gz`, 'public/ocr/lang/ara.traineddata.gz')
copy(`${nm}/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz`, 'public/ocr/lang/eng.traineddata.gz')
copy(`${nm}/@tesseract.js-data/fas/4.0.0_best_int/fas.traineddata.gz`, 'public/ocr/lang/fas.traineddata.gz')
console.log('offline assets copied')
