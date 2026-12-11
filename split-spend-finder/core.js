/* Split-Spend Finder — core logic. Browser global + Node CommonJS, no dependencies, no network. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.SplitSpend = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var SENSITIVE = /(tax|ssn|social\s*security|bank|iban|routing|account|swift|ein\b|tin\b)/i;
  var PUBLIC_DOMAINS = ["gmail.com","yahoo.com","hotmail.com","outlook.com","aol.com","icloud.com","protonmail.com","live.com","msn.com","comcast.net","att.net"];
  var LEGAL = {inc:1,incorporated:1,llc:1,llp:1,lp:1,corp:1,corporation:1,co:1,company:1,ltd:1,limited:1,plc:1,gmbh:1,sa:1,bv:1,pty:1,the:1};

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function parseCsv(text) {
    var rows = [], row = [], field = "", inQ = false, i, c;
    text = String(text || "").replace(/^\uFEFF/, "");
    for (i = 0; i < text.length; i++) {
      c = text[i];
      if (inQ) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
        else field += c;
      } else if (c === '"' && field === "") inQ = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\r") { /* handled by \n or end */ if (text[i+1] !== "\n") { row.push(field); field=""; rows.push(row); row=[]; } }
      else if (c === "\n") { row.push(field); field = ""; rows.push(row); row = []; }
      else field += c;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return String(x).trim() !== ""; }); });
  }

  function detectColumns(headers) {
    var map = {}, dropped = [];
    var rules = [
      ["zip", /(zip|postal)/i],
      ["email", /(e-?mail)/i],
      ["phone", /(phone|telephone|tel\.?|mobile|fax)/i],
      ["city", /\bcity\b/i],
      ["id", /(^|\b)(id|no\.?|number|code|vendor\s*(id|no|number|code)|supplier\s*(id|no|number|code))(\b|$)/i],
      ["name", /(vendor|supplier|company|business|payee)?\s*name|^vendor$|^supplier$|^company$/i],
      ["spend", /(spend|amount|total|paid|purchases?|volume|balance\s*due)/i],
      ["address", /(address|street|addr)/i]
    ];
    headers.forEach(function (h, idx) {
      if (SENSITIVE.test(h)) { dropped.push(h); return; }
      for (var k = 0; k < rules.length; k++) {
        if (map[rules[k][0]] === undefined && rules[k][1].test(String(h).trim())) { map[rules[k][0]] = idx; break; }
      }
    });
    return { map: map, dropped: dropped };
  }

  function parseSpend(v) {
    if (v == null || String(v).trim() === "") return 0;
    var s = String(v).trim(), neg = /^\(.*\)$/.test(s);
    s = s.replace(/[^0-9.\-]/g, "");
    var n = parseFloat(s);
    if (!isFinite(n)) return 0;
    return neg ? -Math.abs(n) : n;
  }

  function normalizeName(s) {
    return String(s || "").toLowerCase()
      .replace(/&/g, " and ")
      .replace(/['’]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim().split(/\s+/)
      .filter(function (w) { return w && !LEGAL[w]; })
      .join(" ");
  }

  function levenshtein(a, b) {
    var m = a.length, n = b.length, d = [], i, j;
    for (i = 0; i <= m; i++) { d[i] = [i]; }
    for (j = 0; j <= n; j++) d[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++)
      d[i][j] = Math.min(d[i-1][j] + 1, d[i][j-1] + 1, d[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
    return d[m][n];
  }

  function nameSimilarity(a, b) {
    a = normalizeName(a); b = normalizeName(b);
    if (!a || !b) return 0;
    if (a === b) return 1;
    var ratio = 1 - levenshtein(a, b) / Math.max(a.length, b.length);
    // Token overlap, capped so a shared first word alone never looks like a match
    var ta = a.split(" "), tb = b.split(" ");
    var shared = ta.filter(function (w) { return tb.indexOf(w) !== -1; }).length;
    var token = (2 * shared) / (ta.length + tb.length);
    return Math.max(ratio, token * 0.92);
  }

  function normPhone(v) {
    var d = String(v || "").replace(/\D/g, "");
    if (d.length > 10) d = d.slice(-10);
    return d.length >= 7 ? d : "";
  }
  function normEmail(v) { var s = String(v || "").trim().toLowerCase(); return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s) ? s : ""; }
  function normZip(v) { var s = String(v || "").trim().toUpperCase().replace(/\s+/g, ""); return s ? s.split("-")[0] : ""; }

  function matchReasons(a, b) {
    var reasons = [], sim = nameSimilarity(a.name, b.name);
    var na = normalizeName(a.name), nb = normalizeName(b.name);
    // Differing numbers usually mean different plants/records ("Plant 1" vs
    // "Plant 2"), so they block name-similarity matching; an exact phone or
    // email can still group them for review.
    var numsA = (na.match(/\d+/g) || []).join(","), numsB = (nb.match(/\d+/g) || []).join(",");
    var numberClash = numsA && numsB && numsA !== numsB;
    if (na && na === nb) reasons.push("Same name after removing punctuation and legal suffixes");
    else if (sim >= 0.88 && !numberClash) reasons.push("Very similar names (" + Math.round(sim * 100) + "% similar)");
    if (a.phone && a.phone === b.phone) reasons.push("Same phone number");
    if (a.email && a.email === b.email) reasons.push("Same email address");
    else if (a.email && b.email) {
      var da = a.email.split("@")[1], db = b.email.split("@")[1];
      if (da === db && PUBLIC_DOMAINS.indexOf(da) === -1 && sim >= 0.65 && !numberClash)
        reasons.push("Same company email domain and similar names");
    }
    if (a.zip && a.zip === b.zip && sim >= 0.72 && na !== nb && !numberClash)
      reasons.push("Same postal code and similar names");
    return reasons;
  }

  function analyze(text) {
    var rows = parseCsv(text);
    if (rows.length < 2) return { error: "Add a header row and at least one vendor row.", groups: [], vendors: [], dropped: [] };
    var headers = rows[0].map(function (h) { return String(h).trim(); });
    var det = detectColumns(headers), map = det.map;
    if (map.name === undefined)
      return { error: "No vendor-name column found. Name a column something like Vendor Name, Supplier Name, or Name.", groups: [], vendors: [], dropped: det.dropped, headers: headers };
    function get(r, k) { return map[k] === undefined ? "" : String(r[map[k]] == null ? "" : r[map[k]]).trim(); }
    var vendors = [];
    rows.slice(1).forEach(function (r, i) {
      var name = get(r, "name");
      if (!name) return;
      vendors.push({
        row: i + 2, id: get(r, "id"), name: name,
        spend: map.spend === undefined ? 0 : parseSpend(get(r, "spend")),
        hasSpend: map.spend !== undefined,
        phone: normPhone(get(r, "phone")), email: normEmail(get(r, "email")),
        city: get(r, "city"), zip: normZip(get(r, "zip")), address: get(r, "address")
      });
    });

    // Union-find
    var parent = vendors.map(function (_, i) { return i; });
    function find(x) { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; }
    function union(x, y) { parent[find(x)] = find(y); }
    var pairReasons = {};
    // Blocking: only compare pairs that share a phone, email, domain, postal
    // code, name token, or name trigram, so large lists stay fast. Oversized
    // fuzzy blocks (a token like "steel" in a huge master) are skipped; exact
    // phone/email/name blocks never are.
    var blocks = {};
    vendors.forEach(function (v, i) {
      var norm = normalizeName(v.name), keys = ["n:" + norm];
      if (v.phone) keys.push("p:" + v.phone);
      if (v.email) { keys.push("e:" + v.email); var d = v.email.split("@")[1]; if (PUBLIC_DOMAINS.indexOf(d) === -1) keys.push("d:" + d); }
      if (v.zip) keys.push("z:" + v.zip);
      norm.split(" ").forEach(function (w) { if (w.length >= 3) keys.push("t:" + w); });
      var compact = norm.replace(/ /g, "");
      for (var k = 0; k + 3 <= compact.length; k += 3) keys.push("g:" + compact.slice(k, k + 3));
      keys.forEach(function (key) { (blocks[key] = blocks[key] || []).push(i); });
    });
    var seen = {};
    Object.keys(blocks).forEach(function (key) {
      var idx = blocks[key];
      if (idx.length < 2) return;
      if (idx.length > 250 && /^[tzgd]/.test(key[0])) return;
      for (var a = 0; a < idx.length; a++) for (var b = a + 1; b < idx.length; b++) {
        var i = Math.min(idx[a], idx[b]), j = Math.max(idx[a], idx[b]);
        if (i === j || seen[i + ":" + j]) continue;
        seen[i + ":" + j] = 1;
        var rs = matchReasons(vendors[i], vendors[j]);
        if (rs.length) { union(i, j); pairReasons[i + ":" + j] = rs; }
      }
    });
    var byRoot = {};
    vendors.forEach(function (v, i) { var r = find(i); (byRoot[r] = byRoot[r] || []).push(i); });

    var groups = Object.keys(byRoot).map(function (r) { return byRoot[r]; })
      .filter(function (idx) { return idx.length >= 2; })
      .map(function (idx) {
        var members = idx.map(function (i) { return vendors[i]; });
        var reasonSet = {};
        idx.forEach(function (i) { idx.forEach(function (j) {
          (pairReasons[Math.min(i,j) + ":" + Math.max(i,j)] || []).forEach(function (x) { reasonSet[x] = 1; });
        }); });
        var combined = members.reduce(function (s, v) { return s + v.spend; }, 0);
        var largest = Math.max.apply(null, members.map(function (v) { return v.spend; }));
        return { members: members, reasons: Object.keys(reasonSet), combinedSpend: combined,
                 largestSingle: largest, hiddenSpend: combined - largest };
      })
      .sort(function (a, b) { return b.combinedSpend - a.combinedSpend || b.members.length - a.members.length; });
    groups.forEach(function (g, i) { g.rank = i + 1; });
    return { groups: groups, vendors: vendors, dropped: det.dropped, headers: headers,
             columns: map, hasSpend: map.spend !== undefined, error: null };
  }

  function csvCell(v) {
    var s = String(v == null ? "" : v);
    // Neutralise spreadsheet formula injection
    if (/^[=+\-@\t\r]/.test(s) && isNaN(Number(s))) s = "'" + s;
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function resultsToCsv(groups) {
    var lines = [["Rank","Combined spend","Largest single record","Spend outside largest record","Vendor ID","Vendor name","Record spend","City","Postal code","Why grouped","Review decision (fill in)"].join(",")];
    (groups || []).forEach(function (g) {
      g.members.forEach(function (v) {
        lines.push([g.rank, g.combinedSpend.toFixed(2), g.largestSingle.toFixed(2), g.hiddenSpend.toFixed(2),
          v.id, v.name, v.spend.toFixed(2), v.city, v.zip, g.reasons.join("; "), ""].map(csvCell).join(","));
      });
    });
    return lines.join("\n") + "\n";
  }

  return { escapeHtml: escapeHtml, parseCsv: parseCsv, detectColumns: detectColumns,
           parseSpend: parseSpend, normalizeName: normalizeName, nameSimilarity: nameSimilarity,
           matchReasons: matchReasons, analyze: analyze, resultsToCsv: resultsToCsv };
});
