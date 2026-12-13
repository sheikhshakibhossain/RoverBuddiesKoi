// Trains the node-nlp intent classifier from intents.json and saves model.nlp.
// Run via `npm run train:bot`. No external APIs, no keys — classic NLP only.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
import nlpPkg from "node-nlp"
const { NlpManager } = nlpPkg as any

import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { generateIntents } from "./templates.js"

// Directory of this file. CJS-bundle safe: in the esbuild CJS output
// import.meta is empty, so fall back to the working directory.
function here(): string {
  try {
    return path.dirname(fileURLToPath(import.meta.url))
  } catch {
    return path.join(process.cwd(), "src/chatbot")
  }
}

export function modelPathCandidates(): string[] {
  const unique = new Set<string>([
    process.env.CHATBOT_MODEL_PATH || "",
    path.resolve(process.cwd(), "dist/chatbot/model.nlp"),
    path.resolve(process.cwd(), "src/chatbot/model.nlp"),
    path.join(here(), "model.nlp"),
    path.join(here(), "../chatbot/model.nlp"),
  ])
  return [...unique].filter(Boolean)
}

export function intentsPathCandidates(): string[] {
  return [
    path.resolve(process.cwd(), "src/chatbot/intents.json"),
    path.resolve(process.cwd(), "dist/chatbot/intents.json"),
    path.join(here(), "intents.json"),
  ]
}

export function loadIntentData(): { intent: string; utterances: string[] }[] {
  for (const p of intentsPathCandidates()) {
    if (fs.existsSync(p)) {
      const data = JSON.parse(fs.readFileSync(p, "utf8"))
      return data.intents ?? []
    }
  }
  // Fall back to generating from templates (bundled code, always available)
  return generateIntents().intents
}

export async function trainNlpManager(): Promise<any> {
  const manager = new NlpManager({ languages: ["en"] })
  for (const { intent, utterances } of loadIntentData()) {
    for (const u of utterances) manager.addDocument("en", u, intent)
  }
  await manager.train()
  return manager
}

export async function main() {
  const manager = await trainNlpManager()
  const outPath = path.join(here(), "model.nlp")
  manager.save(outPath)
  console.log(`Trained model saved to ${outPath}`)
}

let isMain = false
try {
  isMain = !!process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
} catch {
  isMain = false
}
if (isMain) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
