// Erzeugt die PNG-Icons aus public/favicon.svg (einmalig bzw. nach Änderungen).
import sharp from 'sharp'
import { readFileSync } from 'node:fs'
const svg = readFileSync('public/favicon.svg')
const out = [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]
for (const [file, size] of out) await sharp(svg).resize(size, size).png().toFile(`public/${file}`)
// maskable: Symbol mit Sicherheitsrand auf voller Fläche
const inner = await sharp(svg).resize(400, 400).png().toBuffer()
await sharp({ create: { width: 512, height: 512, channels: 4, background: '#15803d' } })
  .composite([{ input: inner, left: 56, top: 56 }]).png().toFile('public/icon-maskable-512.png')
console.log('Icons erzeugt')
