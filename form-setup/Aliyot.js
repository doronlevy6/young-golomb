// Aliyot ledger: who was called to the Torah, on which Shabbat or holiday, in which aliyah.
// It lives in the same private spreadsheet as the member list, in the tab "עליות" (one row per aliyah).
// Unlike the family form this is a gabbai tool, so every read and write needs the gabbai code.
// The code is chosen once in the app; only a salted SHA-256 hash of it is kept in the script
// properties (never in the repository, never in the sheet). Every change is also written to "היסטוריה".

const ALIYOT_TAB = "עליות"
const ALIYOT_HEADERS = ["מפתח", "תאריך", "מועד (קוד)", "מועד", "עלייה", "שם משפחה", "שם פרטי", "מזהה ברשימה", "עודכן"]
const ACOL = { key: 0, date: 1, occ: 2, title: 3, slot: 4, last: 5, first: 6, ref: 7, updated: 8 }
const ALIYOT_SLOTS = ["1", "2", "3", "4", "5", "6", "7", "8", "M"]
const ALIYOT_HASH_PROP = "ALIYOT_CODE_HASH"
const ALIYOT_SALT_PROP = "ALIYOT_CODE_SALT"
const ALIYOT_FAIL_KEY = "aliyot-failures"
const ALIYOT_MAX_FAILS = 8
const ALIYOT_LOCK_SECONDS = 600
const ALIYOT_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const ALIYOT_OCC_PATTERN = /^[a-z0-9\-:]{1,60}$/

function aliyotSheet(spreadsheet) {
  let sheet = spreadsheet.getSheetByName(ALIYOT_TAB)
  if (!sheet) {
    sheet = spreadsheet.insertSheet(ALIYOT_TAB)
    sheet.getRange(1, 1, 1, ALIYOT_HEADERS.length).setValues([ALIYOT_HEADERS]).setFontWeight("bold")
    sheet.setFrozenRows(1)
    sheet.setRightToLeft(true)
    // Text format on the key, date, code and slot columns, so "2026-12-26" and "1" are never turned into a date or a number.
    sheet.getRange(1, 1, sheet.getMaxRows(), 5).setNumberFormat("@")
  }
  return sheet
}

function aliyotHash(code, salt) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + "|" + code)
  return Utilities.base64Encode(bytes)
}

function aliyotConfigured() {
  return Boolean(PropertiesService.getScriptProperties().getProperty(ALIYOT_HASH_PROP))
}

// Returns null when the code is right, otherwise the error response to send back.
function aliyotDenied(payload) {
  const cache = CacheService.getScriptCache()
  const fails = parseInt(cache.get(ALIYOT_FAIL_KEY) || "0", 10)
  if (fails >= ALIYOT_MAX_FAILS) return { ok: false, error: "locked" }
  const props = PropertiesService.getScriptProperties()
  const hash = props.getProperty(ALIYOT_HASH_PROP)
  if (!hash) return { ok: false, error: "setup" }
  const code = String(payload.code == null ? "" : payload.code).slice(0, 60)
  if (aliyotHash(code, props.getProperty(ALIYOT_SALT_PROP) || "") === hash) {
    if (fails) cache.remove(ALIYOT_FAIL_KEY)
    return null
  }
  cache.put(ALIYOT_FAIL_KEY, String(fails + 1), ALIYOT_LOCK_SECONDS)
  return { ok: false, error: "code" }
}

function aliyotStatus() {
  return { ok: true, configured: aliyotConfigured() }
}

// The first code ever chosen wins; after that the code can only be changed in the script properties.
function aliyotSetup(payload) {
  const code = String(payload.code == null ? "" : payload.code).trim()
  if (code.length < 4 || code.length > 40) return { ok: false, error: "short" }
  const lock = LockService.getScriptLock()
  lock.waitLock(20000)
  try {
    if (aliyotConfigured()) return { ok: false, error: "configured" }
    const salt = Utilities.getUuid()
    const props = PropertiesService.getScriptProperties()
    props.setProperty(ALIYOT_SALT_PROP, salt)
    props.setProperty(ALIYOT_HASH_PROP, aliyotHash(code, salt))
    aliyotSheet(membersSpreadsheet())
    return { ok: true }
  } finally {
    lock.releaseLock()
  }
}

// Compact rows for the app: [date, occasion, slot, last, first, ref].
function aliyotList(payload) {
  const denied = aliyotDenied(payload)
  if (denied) return denied
  const sheet = aliyotSheet(membersSpreadsheet())
  const lastRow = sheet.getLastRow()
  if (lastRow < 2) return { ok: true, rows: [] }
  const rows = sheet
    .getRange(2, 1, lastRow - 1, ALIYOT_HEADERS.length)
    .getValues()
    .filter((row) => row[ACOL.key])
    .map((row) => [
      String(row[ACOL.date]),
      String(row[ACOL.occ]),
      String(row[ACOL.slot]),
      String(row[ACOL.last]),
      String(row[ACOL.first]),
      parseInt(row[ACOL.ref], 10) || 0,
    ])
  return { ok: true, rows }
}

function validAliyahDate(text) {
  if (!ALIYOT_DATE_PATTERN.test(text)) return false
  const time = Date.parse(text + "T12:00:00Z")
  if (isNaN(time)) return false
  const age = Math.abs(time - Date.now()) / 86400000
  return age <= 800
}

// Sets (or, with an empty name, clears) one aliyah. A member is identified by the row number in "רשימה";
// the name stored is always the one in that row, so the client can never write a different name for a member.
function aliyotSet(payload) {
  const denied = aliyotDenied(payload)
  if (denied) return denied
  const date = String(payload.date || "")
  const occ = String(payload.occ || "")
  const slot = String(payload.slot || "")
  if (!validAliyahDate(date) || !ALIYOT_OCC_PATTERN.test(occ) || ALIYOT_SLOTS.indexOf(slot) < 0) {
    return { ok: false, error: "input" }
  }
  const title = cleanText(payload.title)
  const key = date + "|" + occ + "|" + slot

  const lock = LockService.getScriptLock()
  lock.waitLock(20000)
  try {
    const spreadsheet = membersSpreadsheet()
    const members = spreadsheet.getSheetByName(MASTER_TAB)
    const sheet = aliyotSheet(spreadsheet)

    let last = ""
    let first = ""
    let ref = 0
    const wantsName = cleanText(payload.first) || cleanText(payload.last)
    if (wantsName) {
      const chosen = parseInt(payload.ref, 10)
      if (chosen >= 2 && chosen <= members.getLastRow()) {
        const row = members.getRange(chosen, 1, 1, MASTER_HEADERS.length).getValues()[0]
        last = String(row[COL.last]).trim()
        first = String(row[COL.first]).trim()
        ref = last && first ? chosen : 0
      }
      if (!ref) {
        // A guest, or a member that is not on the list: the typed text is kept as written.
        last = cleanText(payload.last)
        first = cleanText(payload.first)
      }
    }

    const lastRow = sheet.getLastRow()
    const keys = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, 1).getValues() : []
    let at = 0
    for (let i = 0; i < keys.length; i += 1) {
      if (String(keys[i][0]) === key) {
        at = i + 2
        break
      }
    }
    const before = at ? sheet.getRange(at, 1, 1, ALIYOT_HEADERS.length).getValues()[0] : null
    const beforeName = before ? (String(before[ACOL.first]) + " " + String(before[ACOL.last])).trim() : ""
    const afterName = (first + " " + last).trim()
    const label = "עלייה " + (title || occ) + " " + date + " (" + slot + ")"

    if (!afterName) {
      if (at) {
        sheet.deleteRow(at)
        writeHistory(spreadsheet, parseInt(before[ACOL.ref], 10) || 0, beforeName, [{ label, before: beforeName, after: "" }])
      }
      return { ok: true, cleared: Boolean(at) }
    }
    if (beforeName === afterName) return { ok: true, unchanged: true }

    const values = [key, date, occ, title, slot, last, first, ref || "", new Date()]
    if (at) sheet.getRange(at, 1, 1, ALIYOT_HEADERS.length).setValues([values])
    else sheet.getRange(Math.max(lastRow, 1) + 1, 1, 1, ALIYOT_HEADERS.length).setValues([values])
    writeHistory(spreadsheet, ref, afterName, [{ label, before: beforeName, after: afterName }])
    return { ok: true, last, first, ref }
  } finally {
    lock.releaseLock()
  }
}
