// Generates intents.json from templates.ts. Run via `npm run train:bot`.
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { generateIntents } from "./templates.js"

const dir = path.dirname(fileURLToPath(import.meta.url))
const out = path.join(dir, "intents.json")
fs.writeFileSync(out, JSON.stringify(generateIntents(), null, 2) + "\n")

const data = JSON.parse(fs.readFileSync(out, "utf8"))
for (const i of data.intents) console.log(`  ${i.intent}: ${i.utterances.length} utterances`)
console.log(`Wrote ${out}`)
