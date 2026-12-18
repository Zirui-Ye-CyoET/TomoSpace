export function expandSlab(profile, margins = [15, 15]) {
  const {
    lo,
    hi,
    cuts: [a, b],
  } = profile;
  const pad = (i) => Math.ceil(((b - a) * margins[i]) / 100);
  return [Math.max(lo, a - pad(0)), Math.min(hi, b + pad(1))];
}
export function parseTags(text) {
  const tags = new Map();
  for (const x of String(text).split(/[,\uFF0C;\uFF1B\u3001\n]/)) {
    const s = x.trim().normalize("NFC");
    if (s) tags.set(s.toLowerCase(), s);
  }
  return [...tags.values()];
}
export function matchRecord(row, query) {
  const qc = row.review || {};
  if (
    (query.project && row.project !== query.project) ||
    (query.date && row.date !== query.date)
  )
    return false;
  if (
    (query.status === "done" && !qc.done) ||
    (query.status === "pending" && qc.done) ||
    (query.status === "offline" && row.status === "Ready")
  )
    return false;
  if (
    query.text &&
    ![row.name, row.alias, row.label, qc.note, ...(row.tags || [])]
      .join(" ")
      .toLowerCase()
      .includes(query.text.toLowerCase())
  )
    return false;
  for (const [key, value] of Object.entries(query.qc || {}))
    if (value && (qc[key] || "—") !== value) return false;
  const tags = new Set((row.tags || []).map((x) => x.toLowerCase()));
  return (
    !query.tags?.length ||
    query.tags[query.any ? "some" : "every"]((x) => tags.has(x.toLowerCase()))
  );
}
export function csvRecord(values) {
  return values
    .map((value) => {
      let s = String(value ?? "");
      if (/^\s*[=+@-]/.test(s)) s = "'" + s;
      return '"' + s.replaceAll('"', '""') + '"';
    })
    .join(",");
}
