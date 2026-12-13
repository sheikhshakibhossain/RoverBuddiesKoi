// Loads the trained node-nlp model (model.nlp). If no model file exists
// (e.g. fresh deploy), trains in-memory from the bundled templates so the
// server always works — `npm run train:bot` just makes startup faster.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
import nlpPkg from "node-nlp"
const { NlpManager } = nlpPkg as any

import fs from "node:fs"
import { modelPathCandidates, trainNlpManager } from "./train.js"

let managerPromise: Promise<any> | null = null

export function getNlpManager(): Promise<any> {
  if (managerPromise) return managerPromise
  managerPromise = (async () => {
    // Pick the most recently written model file, so retraining
    // (`npm run train:bot`) takes effect without a manual rebuild.
    const existing = modelPathCandidates()
      .filter((p) => fs.existsSync(p))
      .map((p) => ({ p, mtime: fs.statSync(p).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime)
    if (existing.length > 0) {
      const manager = new NlpManager({ languages: ["en"] })
      manager.load(existing[0].p)
      return manager
    }
    return trainNlpManager()
  })()
  return managerPromise
}

export interface Classification {
  intent: string
  score: number
}

export async function classify(text: string): Promise<Classification> {
  const manager = await getNlpManager()
  const result = await manager.process("en", text)
  return { intent: result?.intent ?? "None", score: Number(result?.score ?? 0) }
}
