import test from "node:test";
import assert from "node:assert/strict";
import {
  decodeXmlEntities,
  normalizeDoi,
  parseEuropePmcResponse,
  parseArxivAtomXml,
  mergeAndDedupePapers,
} from "../src/parsers.mjs";
import { formatBibtex, formatApa, formatRis } from "../src/citations.mjs";
import { handleRequest } from "../src/worker-core.mjs";

test("decodeXmlEntities decodes named/numeric entities and strips inline HTML tags", () => {
  assert.equal(decodeXmlEntities("CO&#8322; &amp; <sup>1-3</sup> &lt;enzyme&gt;"), "CO₂ & 1-3 <enzyme>");
});

test("normalizeDoi strips URL prefix and lowercases", () => {
  assert.equal(normalizeDoi("https://doi.org/10.1038/S41586-024-07891-2"), "10.1038/s41586-024-07891-2");
  assert.equal(normalizeDoi(""), null);
});

test("parseEuropePmcResponse parses JSON into unified paper schema", () => {
  const sample = {
    resultList: {
      result: [
        {
          id: "38435522",
          pmid: "38435522",
          pmcid: "PMC10906252",
          doi: "10.1021/acscentsci.3c01275",
          title: "Opportunities and Challenges for Machine Learning-Assisted Enzyme Engineering.",
          authorString: "Yang J, Li FZ, Arnold FH.",
          journalTitle: "ACS Cent Sci",
          pubYear: "2024",
          isOpenAccess: "Y",
          citedByCount: 162,
          firstPublicationDate: "2024-02-05",
        },
      ],
    },
  };
  const papers = parseEuropePmcResponse(sample);
  assert.equal(papers.length, 1);
  assert.equal(papers[0].doi, "10.1021/acscentsci.3c01275");
  assert.equal(papers[0].open_access, true);
  assert.equal(papers[0].citations, 162);
  assert.deepEqual(papers[0].authors, ["Yang J", "Li FZ", "Arnold FH"]);
});

test("parseArxivAtomXml parses Atom feed entries", () => {
  const xml = `<feed>
    <entry>
      <id>http://arxiv.org/abs/2612.40956v1</id>
      <title>DFT-level continuum solvation</title>
      <summary>CosMACE is 86x faster than DFT.</summary>
      <published>2026-12-24T13:14:48Z</published>
      <category term="physics.chem-ph" />
      <author><name>Yue Yang</name></author>
      <author><name>Shiang-Tai Lin</name></author>
    </entry>
  </feed>`;
  const papers = parseArxivAtomXml(xml);
  assert.equal(papers.length, 1);
  assert.equal(papers[0].arxiv_id, "2612.40956v1");
  assert.equal(papers[0].year, 2026);
  assert.deepEqual(papers[0].authors, ["Yue Yang", "Shiang-Tai Lin"]);
});

test("mergeAndDedupePapers merges duplicate titles across sources", () => {
  const merged = mergeAndDedupePapers([
    {
      id: "doi:10.1000/abc",
      source: "europepmc",
      title: "Engineered Carbon Fixation",
      authors: ["A. Smith"],
      year: 2025,
      doi: "10.1000/abc",
      arxiv_id: null,
      pdf_url: null,
      citations: 42,
    },
    {
      id: "arxiv:2501.00001",
      source: "arxiv",
      title: "Engineered Carbon Fixation!",
      authors: ["A. Smith"],
      year: 2025,
      doi: null,
      arxiv_id: "2501.00001",
      pdf_url: "https://arxiv.org/pdf/2501.00001",
      citations: null,
    },
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].arxiv_id, "2501.00001");
  assert.equal(merged[0].citations, 42);
  assert.deepEqual(merged[0].sources, ["europepmc", "arxiv"]);
});

test("citation formatters produce valid BibTeX, APA, and RIS", () => {
  const paper = {
    source: "europepmc",
    title: "Cell-Free Gene Expression",
    authors: ["Hunt AC", "Jewett MC"],
    year: 2025,
    venue: "Chem Rev",
    doi: "10.1021/acs.chemrev.4c00116",
    url: "https://europepmc.org/article/PMC/PMC11719329",
  };
  assert.match(formatBibtex(paper), /@article\{.*2025cell/);
  assert.match(formatApa(paper), /Hunt AC, & Jewett MC\. \(2025\)\./);
  assert.match(formatRis(paper), /TY  - JOUR[\s\S]*ER  -/);
});

test("handleRequest serves /health, /api/briefings, and validates /api/search", async () => {
  const healthRes = await handleRequest(new Request("https://example.workers.dev/health"));
  assert.equal(healthRes.status, 200);
  const healthJson = await healthRes.json();
  assert.equal(healthJson.service, "BioLitSynth");

  const briefRes = await handleRequest(new Request("https://example.workers.dev/api/briefings/biotech-climate"));
  assert.equal(briefRes.status, 200);
  const briefJson = await briefRes.json();
  assert.equal(briefJson.briefing.papers.length, 4);

  const badSearch = await handleRequest(new Request("https://example.workers.dev/api/search"));
  assert.equal(badSearch.status, 400);
});
