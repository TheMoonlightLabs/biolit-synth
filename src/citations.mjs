/**
 * BioLitSynth — Citation Formatters (BibTeX, APA, RIS).
 */

function sanitizeBibKey(paper) {
  const firstAuthor = (paper.authors?.[0] || "unknown")
    .split(/\s+/)
    .pop()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const year = paper.year || "nd";
  const firstWord = (paper.title || "paper")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .split(/\s+/)
    .find((w) => w.length > 3) || "work";
  return `${firstAuthor || "ref"}${year}${firstWord}`;
}

export function formatBibtex(paper) {
  const key = sanitizeBibKey(paper);
  const type = paper.source === "arxiv" && !paper.doi ? "misc" : "article";
  const authors = (paper.authors || []).join(" and ") || "Unknown";
  const fields = [
    `  title = {${paper.title || ""}}`,
    `  author = {${authors}}`,
  ];
  if (paper.year) fields.push(`  year = {${paper.year}}`);
  if (paper.venue) fields.push(`  journal = {${paper.venue}}`);
  if (paper.doi) fields.push(`  doi = {${paper.doi}}`);
  if (paper.arxiv_id) fields.push(`  eprint = {${paper.arxiv_id}}`);
  if (paper.url) fields.push(`  url = {${paper.url}}`);

  return `@${type}{${key},\n${fields.join(",\n")}\n}`;
}

export function formatApa(paper) {
  const authors = paper.authors || [];
  let authorStr = "Unknown.";
  if (authors.length === 1) {
    authorStr = `${authors[0]}.`;
  } else if (authors.length > 1 && authors.length <= 5) {
    authorStr = `${authors.slice(0, -1).join(", ")}, & ${authors[authors.length - 1]}.`;
  } else if (authors.length > 5) {
    authorStr = `${authors.slice(0, 3).join(", ")}, et al.`;
  }
  const yearStr = paper.year ? `(${paper.year}).` : "(n.d.).";
  const venueStr = paper.venue ? ` ${paper.venue}.` : "";
  const linkStr = paper.doi
    ? ` https://doi.org/${paper.doi}`
    : paper.url
      ? ` ${paper.url}`
      : "";
  return `${authorStr} ${yearStr} ${paper.title}.${venueStr}${linkStr}`.trim();
}

export function formatRis(paper) {
  const lines = ["TY  - JOUR"];
  if (paper.title) lines.push(`TI  - ${paper.title}`);
  for (const a of paper.authors || []) {
    lines.push(`AU  - ${a}`);
  }
  if (paper.year) lines.push(`PY  - ${paper.year}`);
  if (paper.venue) lines.push(`JO  - ${paper.venue}`);
  if (paper.doi) lines.push(`DO  - ${paper.doi}`);
  if (paper.url) lines.push(`UR  - ${paper.url}`);
  lines.push("ER  -");
  return lines.join("\n");
}
