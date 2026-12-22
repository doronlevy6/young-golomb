const URL = "https://script.google.com/macros/s/AKfycby2BP4KiA4I6GVrvRgY-OoCrw9JSsEmcI45Wxh91PXGOwHmI4w5y6E0hL2JekJfz7zu4Q/exec"
const call = async (body) => (await fetch(URL, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(body) })).json()
const L = "בדיקתמערכת", F = "זמני"
const look = async () => (await call({ action: "lookup", last: L, first: F })).matches.find((m) => m.last === L && m.first === F)
let pass = 0, fail = 0
const check = (n, c, x) => { if (c) pass++; else { fail++; console.log("FAIL", n, JSON.stringify(x)) } }
;(async () => {
  const base = { action: "submit", last: L, first: F, tribe: "ישראל", father: "", mother: "", wife: "", phone: "", birth: null, barParsha: "", yahrzeits: [] }
  let me = await look()
  let r
  if (!me) { r = await call({ ...base, match: 0 }); check("create", r.ok && r.known === false, r); me = await look() }
  check("found after create", !!me, me)
  const ref = me.ref
  r = await call({ ...base, match: ref, replaceYahrzeits: true, tribe: "לוי", father: "אבא בדיקה", barParsha: "ויקרא", birth: { m: "ניסן", d: 5, text: "ה' בניסן" }, yahrzeits: [{ who: "בדיקה א", date: { m: "אדר", d: 3, text: "ג' באדר" } }, { who: "בדיקה ב", date: { m: "סיון", d: 9, text: "ט' בסיון" } }] })
  me = await look()
  check("add", r.ok && r.changed && me.tribe === "לוי" && me.father === "אבא בדיקה" && me.barParsha === "ויקרא" && me.birth && me.birth.d === 5 && me.yahrzeits.length === 2, { r, me })
  const yz = me.yahrzeits.map((y) => ({ who: y.who, date: { m: y.m, d: y.d, y: y.y, text: y.text } }))
  r = await call({ ...base, match: ref, replaceYahrzeits: true, tribe: "לוי", father: "אבא בדיקה", barParsha: "ויקרא", birth: { m: "ניסן", d: 5, text: "ה' בניסן" }, yahrzeits: yz })
  check("resubmit unchanged", r.ok && r.changed === false, r)
  r = await call({ ...base, match: ref, replaceYahrzeits: true, tribe: "כהן", father: "אבא אחר", barParsha: "נח", birth: { m: "אייר", d: 7, text: "ז' באייר" }, yahrzeits: [{ ...yz[0], who: "בדיקה א2" }] })
  me = await look()
  check("change", me.tribe === "כהן" && me.father === "אבא אחר" && me.barParsha === "נח" && me.birth.m === "אייר" && me.yahrzeits.length === 1 && me.yahrzeits[0].who === "בדיקה א2", me)
  r = await call({ ...base, match: ref, tribe: "ישראל", replaceYahrzeits: false, yahrzeits: [] })
  me = await look()
  check("partial submit keeps everything", me.barParsha === "נח" && me.birth && me.yahrzeits.length === 1 && me.tribe === "כהן", me)
  r = await call({ ...base, match: ref, replaceYahrzeits: true, clear: ["tribe", "father", "birth", "barParsha"], yahrzeits: [] })
  me = await look()
  check("clear all", r.changed && me.tribe === "" && me.father === "" && !me.birth && me.barParsha === "" && me.yahrzeits.length === 0, me)
  const ev = await call({ action: "events" })
  check("gone from events", !ev.people.find((p) => p.last === L), null)
  console.log(`live: passed ${pass}, failed ${fail}, test row ${ref}`)
})()
