/**
 * BioLitSynth — Cloudflare Worker Core Handler
 * Federated scientific literature search across EuropePMC & arXiv + Citation Export + Briefings.
 */

import {
  parseEuropePmcResponse,
  parseArxivAtomXml,
  mergeAndDedupePapers,
} from "./parsers.mjs";
import { formatBibtex, formatApa, formatRis } from "./citations.mjs";
import { listBriefings, getBriefing } from "./briefings.mjs";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function jsonResponse(data, status = 200, cacheSeconds = 0) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    ...CORS_HEADERS,
  };
  if (cacheSeconds > 0) {
    headers["Cache-Control"] = `public, max-age=${cacheSeconds}`;
  }
  return new Response(JSON.stringify(data, null, 2), { status, headers });
}

function textResponse(text, contentType = "text/plain; charset=utf-8", status = 200) {
  return new Response(text, {
    status,
    headers: {
      "Content-Type": contentType,
      ...CORS_HEADERS,
    },
  });
}

async function fetchWithTimeout(url, timeoutMs = 8000, fetchImpl = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetchImpl(url, {
      signal: controller.signal,
      headers: { "User-Agent": "BioLitSynth/0.1 (open-science-aggregator)" },
    });
    return resp;
  } finally {
    clearTimeout(timer);
  }
}

async function searchEuropePmc(query, limit, sort, fetchImpl = fetch) {
  const sortParam = sort === "citations" ? "&sort=CITED+desc" : sort === "date" ? "&sort=P_PDATE_D+desc" : "";
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(query)}&format=json&resultType=core&pageSize=${limit}${sortParam}`;
  const resp = await fetchWithTimeout(url, 8000, fetchImpl);
  if (!resp.ok) throw new Error(`EuropePMC HTTP ${resp.status}`);
  const data = await resp.json();
  return parseEuropePmcResponse(data);
}

async function searchArxiv(query, limit, sort, fetchImpl = fetch) {
  const sortBy = sort === "date" ? "submittedDate" : "relevance";
  const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&start=0&max_results=${limit}&sortBy=${sortBy}&sortOrder=descending`;
  const resp = await fetchWithTimeout(url, 8000, fetchImpl);
  if (!resp.ok) throw new Error(`arXiv HTTP ${resp.status}`);
  const xml = await resp.text();
  return parseArxivAtomXml(xml);
}

export async function handleRequest(request, fetchImpl = fetch) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (request.method !== "GET") {
    return jsonResponse({ ok: false, error: "Method not allowed; use GET" }, 405);
  }

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (path === "/" || path === "/health") {
    return jsonResponse({
      ok: true,
      service: "BioLitSynth",
      version: "0.1.0",
      description: "Federated open-science literature search & synthesis API (EuropePMC + arXiv)",
      endpoints: [
        "GET /health",
        "GET /api/search?q=<query>&sources=europepmc,arxiv&limit=10&sort=relevance|date|citations",
        "GET /api/cite?q=<doi_or_title>&format=bibtex|apa|ris",
        "GET /api/briefings",
        "GET /api/briefings/<topic_id>",
      ],
    });
  }

  if (path === "/api/briefings") {
    return jsonResponse({ ok: true, briefings: listBriefings() }, 200, 300);
  }

  if (path.startsWith("/api/briefings/")) {
    const topicId = decodeURIComponent(path.slice("/api/briefings/".length));
    const briefing = getBriefing(topicId);
    if (!briefing) {
      return jsonResponse({ ok: false, error: `Unknown briefing topic '${topicId}'` }, 404);
    }
    return jsonResponse({ ok: true, briefing }, 200, 300);
  }

  if (path === "/api/search") {
    const q = (url.searchParams.get("q") || "").trim();
    if (!q || q.length > 240) {
      return jsonResponse({ ok: false, error: "Query parameter 'q' is required (1..240 chars)" }, 400);
    }

    const rawSources = (url.searchParams.get("sources") || "europepmc,arxiv")
      .toLowerCase()
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s === "europepmc" || s === "arxiv");
    const sources = rawSources.length ? [...new Set(rawSources)] : ["europepmc", "arxiv"];

    const parsedLimit = Number.parseInt(url.searchParams.get("limit") || "8", 10);
    const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 20) : 8;

    const rawSort = (url.searchParams.get("sort") || "relevance").toLowerCase();
    const sort = ["relevance", "date", "citations"].includes(rawSort) ? rawSort : "relevance";

    const tasks = [];
    const errors = {};

    if (sources.includes("europepmc")) {
      tasks.push(
        searchEuropePmc(q, limit, sort, fetchImpl).catch((err) => {
          errors.europepmc = String(err.message || err);
          return [];
        })
      );
    }
    if (sources.includes("arxiv")) {
      tasks.push(
        searchArxiv(q, limit, sort, fetchImpl).catch((err) => {
          errors.arxiv = String(err.message || err);
          return [];
        })
      );
    }

    const settled = await Promise.all(tasks);
    const combined = mergeAndDedupePapers(settled.flat(), sort).slice(0, limit * 2);

    return jsonResponse(
      {
        ok: true,
        query: q,
        sources,
        sort,
        count: combined.length,
        errors: Object.keys(errors).length ? errors : undefined,
        papers: combined,
      },
      200,
      120
    );
  }

  if (path === "/api/cite") {
    const q = (url.searchParams.get("q") || "").trim();
    const format = (url.searchParams.get("format") || "bibtex").toLowerCase();
    if (!q || q.length > 240) {
      return jsonResponse({ ok: false, error: "Query parameter 'q' (DOI, arXiv ID, or title) is required" }, 400);
    }
    if (!["bibtex", "apa", "ris"].includes(format)) {
      return jsonResponse({ ok: false, error: "Format must be 'bibtex', 'apa', or 'ris'" }, 400);
    }

    const isArxiv = /^\d{4}\.\d{4,5}(v\d+)?$/i.test(q);
    let papers = [];
    try {
      papers = isArxiv
        ? await searchArxiv(q, 1, "relevance", fetchImpl)
        : await searchEuropePmc(q, 1, "relevance", fetchImpl);
      if (!papers.length && !isArxiv) {
        papers = await searchArxiv(q, 1, "relevance", fetchImpl);
      }
    } catch (err) {
      return jsonResponse({ ok: false, error: `Upstream lookup failed: ${err.message}` }, 502);
    }

    if (!papers.length) {
      return jsonResponse({ ok: false, error: "No matching paper found" }, 404);
    }

    const paper = papers[0];
    const formatted =
      format === "bibtex" ? formatBibtex(paper) : format === "apa" ? formatApa(paper) : formatRis(paper);
    return textResponse(formatted, "text/plain; charset=utf-8", 200);
  }

  return jsonResponse({ ok: false, error: "Not found" }, 404);
}

export default {
  async fetch(request) {
    return handleRequest(request);
  },
};
