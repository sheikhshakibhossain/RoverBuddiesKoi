// Test script: runs 40+ sample sentences through the NLP classifier and prints
// intent, entities and confidence, with a pass/fail summary.
// Run: npm run test:bot:nlp   (trains in-memory if model.nlp is missing)
import { classify, getNlpManager } from "./nlp.js"
import { findMember, findSubteams, normalizeForNlp, type EntityDB } from "./entities.js"
import { parseQuery } from "./parser.js"

const ENTITIES = {
  subteams: [
    { id: "st-sw", name: "Software", teamId: "t1", teamName: "UMRT", aliases: ["software", "software team", "sw", "programming", "dev"] },
    { id: "st-mech", name: "Mechanical", teamId: "t1", teamName: "UMRT", aliases: ["mechanical", "mechanical team", "mech"] },
    { id: "st-elec", name: "Electronics", teamId: "t1", teamName: "UMRT", aliases: ["electronics", "electronics team", "elec", "electrical"] },
  ],
  members: [
    { id: "m1", name: "Rahim Uddin", firstName: "rahim", role: "MEMBER", teamId: "t1", teamName: "UMRT", subteamIds: ["st-sw"], subteamNames: ["Software"], skills: ["Python", "ROS"] },
    { id: "m2", name: "Karim Sheikh", firstName: "karim", role: "MEMBER", teamId: "t1", teamName: "UMRT", subteamIds: ["st-sw"], subteamNames: ["Software"], skills: ["Python"] },
    { id: "m3", name: "Tanvir Hasan", firstName: "tanvir", role: "SUBTEAM_MANAGER", teamId: "t1", teamName: "UMRT", subteamIds: ["st-mech"], subteamNames: ["Mechanical"], skills: ["CAD"] },
  ],
  skills: ["Python", "ROS", "CAD", "React", "PCB Design"],
  teams: ["UMRT"],
  loadedAt: Date.now(),
} as unknown as EntityDB

const CASES: [string, string][] = [
  // who_is_free (8)
  ["Who is free after 3 PM today?", "who_is_free"],
  ["Who's available now?", "who_is_free"],
  ["Who is free between 2 and 4 tomorrow?", "who_is_free"],
  ["Who is free right now?", "who_is_free"],
  ["Who is available at 5 pm on friday?", "who_is_free"],
  ["Who is free in Software today?", "who_is_free"],
  ["Anyone free before noon tomorrow?", "who_is_free"],
  ["Who is free at 15:00 today?", "who_is_free"],
  // find_available_members (8)
  ["Find two available Software members", "find_available_members"],
  ["Give me 3 free people from Electronics at 5pm", "find_available_members"],
  ["Find two free members at 4 pm today", "find_available_members"],
  ["I need 2 free Software members after 3 pm", "find_available_members"],
  ["Find 3 available members tomorrow", "find_available_members"],
  ["Get 2 free people from Mechanical at 11 am", "find_available_members"],
  ["Find four free members between 2 and 4 pm today", "find_available_members"],
  ["Find 2 free members", "find_available_members"],
  // common_meeting_slots (8)
  ["When can Software and Mechanical meet together?", "common_meeting_slots"],
  ["Find a common slot for Software, Electronics tomorrow", "common_meeting_slots"],
  ["When can Software and Electronics meet?", "common_meeting_slots"],
  ["Common meeting time for Software and Mechanical", "common_meeting_slots"],
  ["Find a common slot for Software and Mechanical for 30 minutes", "common_meeting_slots"],
  ["When are Mechanical and Electronics both free tomorrow?", "common_meeting_slots"],
  ["What time works for Software and Mechanical?", "common_meeting_slots"],
  ["Find common time for Software and Mechanical today", "common_meeting_slots"],
  // member_availability (8)
  ["Is Rahim free at 4 PM?", "member_availability"],
  ["Is Karim available now?", "member_availability"],
  ["Is Rahim free after 3 pm today?", "member_availability"],
  ["When is Tanvir free tomorrow?", "member_next_free"],
  ["Is Karim free between 2 and 4 pm?", "member_availability"],
  ["Check if Rahim is free at 5:00 pm", "member_availability"],
  ["Is Rahim free on friday at 3 pm?", "member_availability"],
  ["Is Karim available tomorrow at 4 pm?", "member_availability"],
  // team_info (8)
  ["Who is the manager of Mechanical?", "team_info"],
  ["List Software members", "team_info"],
  ["Who is the team lead?", "team_info"],
  ["Who manages Software?", "team_info"],
  ["Who is in Electronics?", "team_info"],
  ["Members of Mechanical", "team_info"],
  ["Who is the team manager?", "team_info"],
  ["Show Software members", "team_info"],
  // member_skills (6)
  ["What are Rahim's skills?", "member_skills"],
  ["What skills does Karim have?", "member_skills"],
  ["What can Rahim do?", "member_skills"],
  ["Show Karim's skills", "member_skills"],
  ["Does Rahim have Python skill?", "member_skills"],
  ["Does Karim know ROS?", "member_skills"],
  // skill_members (6)
  ["Who has Python skill?", "skill_members"],
  ["Who knows ROS?", "skill_members"],
  ["Members with React", "skill_members"],
  ["Who is good at CAD?", "skill_members"],
  ["Find Python members", "skill_members"],
  ["Who has PCB Design skill?", "skill_members"],
  // is-free defaults + team/time scoping (4)
  ["Is Rahim free?", "member_availability"],
  ["Who is free from Software at 4 pm?", "who_is_free"],
  ["Who is free in UMRT team today?", "who_is_free"],
  ["Who is free after 3 PM in Software tomorrow?", "who_is_free"],
  // when will member be free (3)
  ["When will Rahim be free?", "member_next_free"],
  ["When will Karim be free tomorrow?", "member_next_free"],
  ["When does Tanvir become free today?", "member_next_free"],
  // task lookup (4)
  ["Who is working on Sensor Calibration?", "task_lookup"],
  ["Who works on navigation module?", "task_lookup"],
  ["Who is assigned to telemetry stream?", "task_lookup"],
  ["Who is doing chassis assembly?", "task_lookup"],
  // single-team meeting slots (4)
  ["When can Software meet today?", "common_meeting_slots"],
  ["When is Software majority free tomorrow?", "common_meeting_slots"],
  ["When is Mechanical all free?", "common_meeting_slots"],
  ["Best time for Software to meet today?", "common_meeting_slots"],
  // skill from any phrasing + skill/availability combos (4)
  ["I need someone who knows Python", "skill_members"],
  ["Find me a Python person", "skill_members"],
  ["Who is free with Python skill at 4 pm?", "skill_members"],
  ["Find 2 free members with Python skill at 4 pm", "find_available_members"],
  // classes + free times (8)
  ["What are Rahim's classes today?", "member_classes"],
  ["What classes does Karim have tomorrow?", "member_classes"],
  ["Show Rahim's routine on friday", "member_classes"],
  ["What are Rahim's free times today?", "member_free_times"],
  ["What free time does Karim have tomorrow?", "member_free_times"],
  ["List Rahim's free times on monday", "member_free_times"],
  ["How much free time does Rahim have this week?", "member_week_free"],
  ["List Karim's free time in a week", "member_week_free"],
  // weekly class list (4)
  ["What are Rahim's class times this week?", "member_week_classes"],
  ["How many hours does Karim have class this week?", "member_week_classes"],
  ["List Rahim's weekly classes", "member_week_classes"],
  ["Show Karim's class schedule this week", "member_week_classes"],
  // help / greeting / goodbye (6)
  ["What can you do?", "help"],
  ["help", "help"],
  ["How do you work?", "help"],
  ["Hi", "greeting"],
  ["Hello there", "greeting"],
  ["Good morning", "greeting"],
  ["bye", "goodbye"],
  ["Thank you", "goodbye"],
  // fallback (2)
  ["Xyzzy nonsense qwerty blorp", "fallback"],
  ["asdf ghjkl zxcvbn", "fallback"],
]

async function main() {
  await getNlpManager() // ensure model is ready (trains in-memory on first run)
  let passed = 0
  const failures: string[] = []

  console.log(`${"SENTENCE".padEnd(52)} ${"EXPECTED".padEnd(24)} ${"GOT".padEnd(24)} ${"CONF".padEnd(6)} RESULT`)
  console.log("-".repeat(120))
  for (const [sentence, expected] of CASES) {
    const normalized = normalizeForNlp(sentence, ENTITIES)
    const { intent, score } = await classify(normalized)
    const got = intent === "None" ? "fallback" : intent
    const ok = got === expected
    if (ok) passed++
    else failures.push(`"${sentence}" -> expected ${expected}, got ${got} (${score.toFixed(2)})`)

    const subteams = findSubteams(sentence, ENTITIES.subteams).map((s) => s.name).join("+") || "-"
    const member = findMember(sentence, ENTITIES.members).member?.name ?? "-"
    const parsed = parseQuery(sentence)
    const ents = `subteams=${subteams} member=${member} count=${parsed.count ?? "-"} date=${parsed.date} time=${parsed.timeQuery ? parsed.timeQuery.kind : "-"}`
    console.log(`${sentence.slice(0, 50).padEnd(52)} ${expected.padEnd(24)} ${got.padEnd(24)} ${score.toFixed(2).padEnd(6)} ${ok ? "PASS" : "FAIL"}`)
    console.log(`${"".padEnd(52)} entities: ${ents}`)
  }

  console.log("-".repeat(120))
  console.log(`Passed ${passed}/${CASES.length}`)
  if (failures.length > 0) {
    console.log("Failures:")
    for (const f of failures) console.log(`  - ${f}`)
    process.exit(1)
  }
  console.log("All NLP intent tests passed.")
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
