/**
 * BioLitSynth — Parsers & Normalizers for EuropePMC JSON and arXiv Atom XML.
 * Zero external dependencies; runs in both Node.js 22 and Cloudflare Workers.
 */

export function decodeXmlEntities(str) {
  if (!str) return "";
  return String(str)
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeDoi(doi) {
  if (!doi) return null;
  const cleaned = String(doi)
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .toLowerCase();
  return cleaned || null;
}

export function normalizeTitleKey(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function parseEuropePmcResponse(json) {
  const results = json?.resultList?.result;
  if (!Array.isArray(results)) return [];

  return results
    .map((item) => {
      const doi = normalizeDoi(item.doi);
      const pmid = item.pmid ? String(item.pmid) : null;
      const pmcid = item.pmcid ? String(item.pmcid) : null;
      const title = String(item.title || "").replace(/\.$/, "").trim();
      const authors = item.authorString
        ? String(item.authorString)
            .replace(/\.$/, "")
            .split(/,\s*/)
            .map((a) => a.trim())
            .filter(Boolean)
        : [];
      const year = item.pubYear ? Number(item.pubYear) : null;
      const url = pmcid
        ? `https://europepmc.org/article/PMC/${pmcid}`
        : pmid
          ? `https://europepmc.org/article/MED/${pmid}`
          : doi
            ? `https://doi.org/${doi}`
            : null;

      return {
        id: doi ? `doi:${doi}` : pmid ? `pmid:${pmid}` : `epmc:${item.id || "unknown"}`,
        source: "europepmc",
        title,
        authors,
        year: Number.isFinite(year) ? year : null,
        published: item.firstPublicationDate || (year ? `${year}-01-01` : null),
        venue: item.journalTitle || item.bookTitle || "EuropePMC",
        doi,
        pmid,
        pmcid,
        arxiv_id: null,
        url,
        pdf_url: pmcid ? `https://europepmc.org/backend/ptpmcrender.fcgi?accid=${pmcid}&blobtype=pdf` : null,
        open_access: item.isOpenAccess === "Y",
        citations: typeof item.citedByCount === "number" ? item.citedByCount : 0,
        abstract: item.abstractText ? decodeXmlEntities(item.abstractText).slice(0, 600) : null,
        categories: item.pubType ? String(item.pubType).split(/;\s*/).slice(0, 3) : [],
      };
    })
    .filter((p) => p.title.length > 0);
}

function extractTag(xml, tagName) {
  const re = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const m = xml.match(re);
  return m ? decodeXmlEntities(m[1]) : null;
}

function extractAllTags(xml, tagName) {
  const re = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "gi");
  const out = [];
  let m;
  while ((m = re.exec(xml)) !== null) {
    out.push(decodeXmlEntities(m[1]));
  }
  return out;
}

export function parseArxivAtomXml(xml) {
  if (!xml || typeof xml !== "string") return [];
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/gi) || [];

  return entries
    .map((entry) => {
      const rawId = extractTag(entry, "id") || "";
      const arxivMatch = rawId.match(/arxiv\.org\/abs\/([^\s/]+)/i);
      const arxivId = arxivMatch ? arxivMatch[1] : null;
      const title = extractTag(entry, "title") || "";
      const summary = extractTag(entry, "summary");
      const published = extractTag(entry, "published");
      const year = published ? Number(published.slice(0, 4)) : null;
      const doi = normalizeDoi(extractTag(entry, "arxiv:doi"));

      const authorBlocks = entry.match(/<author>[\s\S]*?<\/author>/gi) || [];
      const authors = authorBlocks
        .map((blk) => extractTag(blk, "name"))
        .filter(Boolean);

      const catMatches = [...entry.matchAll(/<category[^>]*term="([^"]+)"/gi)];
      const categories = [...new Set(catMatches.map((m) => m[1]))].slice(0, 4);

      return {
        id: arxivId ? `arxiv:${arxivId}` : `arxiv:unknown`,
        source: "arxiv",
        title,
        authors,
        year: Number.isFinite(year) ? year : null,
        published: published ? published.slice(0, 10) : null,
        venue: categories[0] ? `arXiv (${categories[0]})` : "arXiv",
        doi,
        pmid: null,
        pmcid: null,
        arxiv_id: arxivId,
        url: arxivId ? `https://arxiv.org/abs/${arxivId}` : rawId || null,
        pdf_url: arxivId ? `https://arxiv.org/pdf/${arxivId}` : null,
        open_access: true,
        citations: null,
        abstract: summary ? summary.slice(0, 600) : null,
        categories,
      };
    })
    .filter((p) => p.title.length > 0);
}

/**
 * Merge and deduplicate papers from multiple sources by DOI or normalized title.
 * Prefers EuropePMC metadata when both exist, enriching with arXiv ID/PDF link.
 */
export function mergeAndDedupePapers(papers, sort = "relevance") {
  const byDoi = new Map();
  const byTitle = new Map();
  const merged = [];

  for (const paper of papers) {
    const titleKey = normalizeTitleKey(paper.title);
    const existing = (paper.doi && byDoi.get(paper.doi)) || (titleKey && byTitle.get(titleKey));

    if (existing) {
      if (!existing.arxiv_id && paper.arxiv_id) existing.arxiv_id = paper.arxiv_id;
      if (!existing.pdf_url && paper.pdf_url) existing.pdf_url = paper.pdf_url;
      if (!existing.abstract && paper.abstract) existing.abstract = paper.abstract;
      if (existing.citations == null && paper.citations != null) existing.citations = paper.citations;
      if (!existing.sources.includes(paper.source)) existing.sources.push(paper.source);
    } else {
      const clone = { ...paper, sources: [paper.source] };
      merged.push(clone);
      if (clone.doi) byDoi.set(clone.doi, clone);
      if (titleKey) byTitle.set(titleKey, clone);
    }
  }

  if (sort === "date") {
    merged.sort((a, b) => (b.published || "").localeCompare(a.published || ""));
  } else if (sort === "citations") {
    merged.sort((a, b) => (b.citations ?? -1) - (a.citations ?? -1));
  }

  return merged;
}
