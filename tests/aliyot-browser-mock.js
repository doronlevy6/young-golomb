// Browser test fixture for the aliyot tab. Fake members and an in-page fake server, so nothing touches the real sheet.
// Real hebcal is still used for the calendar. Load it on the local preview, then open #aliyot:
//   eval(await (await fetch("/tests/aliyot-browser-mock.js")).text())
// The first screen is "choose a code" (the fake server starts unconfigured). Use any code of 4+ characters.
;(() => {
  localStorage.clear()
  const realFetch = window.fetch.bind(window)
  const members = [
    ["כהן", "כהנא", "שי"], ["כהן", "כץ", "אבי"], ["כהן", "כהן", "משה"],
    ["לוי", "לוי", "דוד"], ["לוי", "לויטן", "יעקב"], ["לוי", "אביב", "יוסף"],
    ["", "ישראלי", "יוסי"], ["", "ישעיהו", "שי"], ["", "שילה", "אבי"], ["", "גולדברג", "רן"],
    ["", "אברהם", "נתן"], ["", "מזרחי", "עומר"], ["", "דנינו", "אלי"], ["", "פרידמן", "גיל"],
    ["", "בן דוד", "אריאל"], ["", "חיים", "יונתן"],
  ].map((m, i) => ({ ref: i + 2, tribe: m[0], last: m[1], first: m[2] }))
  const db = { configured: false, hash: "", rows: [] }
  window.__db = db
  window.__members = members
  window.__realFetch = realFetch
  window.fetch = async (url, opts) => {
    if (String(url).includes("hebcal") || !opts || !opts.body) return realFetch(url, opts)
    const b = JSON.parse(opts.body)
    const J = (o) => new Response(JSON.stringify(o), { status: 200 })
    switch (b.action) {
      case "aliyot-status": return J({ ok: true, configured: db.configured })
      case "aliyot-setup":
        if (db.configured) return J({ ok: false, error: "configured" })
        db.configured = true
        db.hash = b.code
        return J({ ok: true })
      case "aliyot-list":
        if (b.code !== db.hash) return J({ ok: false, error: "code" })
        return J({ ok: true, rows: db.rows.map((r) => [r.date, r.occ, r.slot, r.last, r.first, r.ref]) })
      case "aliyot-set": {
        if (b.code !== db.hash) return J({ ok: false, error: "code" })
        db.rows = db.rows.filter((r) => !(r.date === b.date && r.occ === b.occ && r.slot === b.slot))
        if (b.first || b.last) {
          const m = members.find((x) => x.ref === b.ref)
          const rec = m ? { last: m.last, first: m.first, ref: m.ref } : { last: b.last, first: b.first, ref: 0 }
          db.rows.push({ date: b.date, occ: b.occ, slot: b.slot, ...rec })
          return J({ ok: true, ...rec })
        }
        return J({ ok: true, cleared: true })
      }
      case "names": return J({ ok: true, names: members })
      case "events":
        return J({
          ok: true,
          people: [
            { tribe: "", last: "ישראלי", first: "יוסי", birth: null, barParsha: "ויחי", yahrzeits: [] },
            { tribe: "", last: "שילה", first: "אבי", birth: null, barParsha: "", yahrzeits: [{ who: "אבא", y: 5760, m: "טבת", d: 18 }] },
            { tribe: "כהן", last: "כץ", first: "אבי", birth: { y: 5740, m: "טבת", d: 19 }, barParsha: "", yahrzeits: [] },
          ],
        })
      default: return J({ ok: true })
    }
  }
  location.hash = "#aliyot"
})()
