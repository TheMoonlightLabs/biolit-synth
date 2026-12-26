/**
 * BioLitSynth — Cloudflare Worker Core Handler
 * Federated scientific literature search across EuropePMC & arXiv + Citation Export + Briefings.
 * Optional metered POST /api/batch-cite gated via paygate-402 (x402 + Stripe Bearer API keys).
 */

import {
  parseEuropePmcResponse,
  parseArxivAtomXml,
  mergeAndDedupePapers,
} from "./parsers.mjs";
import { formatBibtex, formatApa, formatRis } from "./citations.mjs";
import { listBriefings, getBriefing } from "./briefings.mjs";
import { build402Response, verifySignedApiKey, verifyX402Payment } from "./paygate.mjs";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-API-Key, PAYMENT-SIGNATURE, X-PAYMENT",
};

const DEFAULT_PAY_TO = "0x000000000000000000000000000000000000dEaD";
const DEFAULT_NETWORK = "eip155:84532";
const BASE_SEPOLIA_USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
const BATCH_CITE_PRICE_ATOMIC = "2000"; // $0.002 USDC

function jsonResponse(data, status = 200, cacheSeconds = 0, extraHeaders = {}) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    ...CORS_HEADERS,
    ...extraHeaders,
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
      headers: { "User-Agent": "BioLitSynth/0.2 (open-science-aggregator)" },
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

async function resolveSingleCitation(q, format, fetchImpl = fetch) {
  const isArxiv = /^\d{4}\.\d{4,5}(v\d+)?$/i.test(q);
  let papers = isArxiv
    ? await searchArxiv(q, 1, "relevance", fetchImpl)
    : await searchEuropePmc(q, 1, "relevance", fetchImpl);
  if (!papers.length && !isArxiv) {
    papers = await searchArxiv(q, 1, "relevance", fetchImpl);
  }
  if (!papers.length) return null;
  const paper = papers[0];
  const citation = format === "bibtex" ? formatBibtex(paper) : format === "apa" ? formatApa(paper) : formatRis(paper);
  return { query: q, title: paper.title || null, citation };
}

export async function handleRequest(request, fetchImpl = fetch, env = {}) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (request.method === "GET" && path === "/.well-known/x402") {
    return jsonResponse({
      x402Version: 2,
      service: "BioLitSynth",
      version: "0.2.1",
      facilitator: env.X402_FACILITATOR_URL || "https://x402.org/facilitator",
      network: env.X402_NETWORK || DEFAULT_NETWORK,
      payTo: env.X402_PAY_TO || DEFAULT_PAY_TO,
      endpoints: [
        {
          method: "POST",
          path: "/api/batch-cite",
          priceUsd: "0.002",
          usdcAtomic: BATCH_CITE_PRICE_ATOMIC,
          description: "Batch citation export (1..10 DOIs/arXiv IDs/titles in bibtex|apa|ris)",
        },
      ],
    });
  }

  if (request.method === "POST" && path === "/api/batch-cite") {
    const payTo = env.X402_PAY_TO || DEFAULT_PAY_TO;
    const network = env.X402_NETWORK || DEFAULT_NETWORK;
    const asset = env.X402_ASSET || BASE_SEPOLIA_USDC;
    const requirements = {
      scheme: "exact",
      network,
      amount: BATCH_CITE_PRICE_ATOMIC,
      asset,
      payTo,
      maxTimeoutSeconds: 60,
      resource: url.toString(),
      description: "Batch citation export (1..10 queries)",
    };

    let rail = null;
    const auth = request.headers.get("Authorization");
    const apiKey = auth?.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : request.headers.get("X-API-Key");
    if (apiKey && env.PAYGATE_API_KEY_SECRET) {
      const verified = await verifySignedApiKey(apiKey, env.PAYGATE_API_KEY_SECRET);
      if (verified.ok) rail = "stripe";
    }
    if (!rail) {
      const x402 = await verifyX402Payment({ request, env, requirements, fetchImpl });
      if (!x402.present) {
        return build402Response({ resource: url.toString(), description: requirements.description, payTo, network, amountAtomic: BATCH_CITE_PRICE_ATOMIC, asset });
      }
      if (!x402.ok) {
        return build402Response({ resource: url.toString(), description: requirements.description, payTo, network, amountAtomic: BATCH_CITE_PRICE_ATOMIC, asset, error: x402.error });
      }
      rail = "x402";
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ ok: false, error: "Invalid JSON body" }, 400);
    }
    const queries = body?.queries;
    const format = String(body?.format || "bibtex").toLowerCase();
    if (!Array.isArray(queries) || queries.length === 0 || queries.length > 10) {
      return jsonResponse({ ok: false, error: "Provide 1..10 queries in { queries: [...], format: 'bibtex'|'apa'|'ris' }" }, 400);
    }
    if (!["bibtex", "apa", "ris"].includes(format)) {
      return jsonResponse({ ok: false, error: "Format must be 'bibtex', 'apa', or 'ris'" }, 400);
    }

    const results = await Promise.all(
      queries.map(async (rawQ) => {
        const q = String(rawQ || "").trim();
        if (!q || q.length > 240) return { query: q, ok: false, error: "invalid_query_length" };
        try {
          const hit = await resolveSingleCitation(q, format, fetchImpl);
          return hit ? { ok: true, ...hit } : { query: q, ok: false, error: "not_found" };
        } catch (err) {
          return { query: q, ok: false, error: String(err.message || err) };
        }
      })
    );
    return jsonResponse({ ok: true, format, count: results.length, results }, 200, 0, { "X-Paygate-Rail": rail });
  }

  if (request.method !== "GET") {
    return jsonResponse({ ok: false, error: "Method not allowed; use GET (or POST /api/batch-cite)" }, 405);
  }

  if (path === "/" || path === "/health") {
    return jsonResponse({
      ok: true,
      service: "BioLitSynth",
      version: "0.2.1",
      description: "Federated open-science literature search & synthesis API (EuropePMC + arXiv)",
      endpoints: [
        "GET /health",
        "GET /api/search?q=<query>&sources=europepmc,arxiv&limit=10&sort=relevance|date|citations (free)",
        "GET /api/cite?q=<doi_or_title>&format=bibtex|apa|ris (free)",
        "GET /api/briefings (free)",
        "GET /api/briefings/<topic_id> (free)",
        "GET /.well-known/x402",
        "POST /api/batch-cite ($0.002 USDC via x402 or Stripe Bearer API key)",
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

    try {
      const hit = await resolveSingleCitation(q, format, fetchImpl);
      if (!hit) return jsonResponse({ ok: false, error: "No matching paper found" }, 404);
      return textResponse(hit.citation, "text/plain; charset=utf-8", 200);
    } catch (err) {
      return jsonResponse({ ok: false, error: `Upstream lookup failed: ${err.message}` }, 502);
    }
  }

  return jsonResponse({ ok: false, error: "Not found" }, 404);
}

export default {
  async fetch(request, env = {}) {
    return handleRequest(request, fetch, env);
  },
};
