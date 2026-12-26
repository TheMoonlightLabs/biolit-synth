#!/usr/bin/env node
/**
 * BioLitSynth CLI — Query EuropePMC + arXiv from the terminal and export BibTeX/APA/RIS.
 * Usage:
 *   node src/cli.mjs search "synthetic biology carbon capture" --limit 5 --sort citations
 *   node src/cli.mjs briefing biotech-climate
 */

import { handleRequest } from "./worker-core.mjs";

const [, , cmd, ...args] = process.argv;

async function main() {
  if (!cmd || cmd === "--help" || cmd === "-h") {
    console.log("BioLitSynth CLI");
    console.log("  node src/cli.mjs search <query> [--limit N] [--sort relevance|date|citations] [--sources europepmc,arxiv]");
    console.log("  node src/cli.mjs cite <doi_or_arxiv> [--format bibtex|apa|ris]");
    console.log("  node src/cli.mjs briefing [biotech-climate|computational-bio]");
    process.exit(0);
  }

  if (cmd === "briefing") {
    const topic = args[0] || "";
    const url = topic
      ? `https://biolit.local/api/briefings/${encodeURIComponent(topic)}`
      : "https://biolit.local/api/briefings";
    const res = await handleRequest(new Request(url));
    console.log(await res.text());
    return;
  }

  if (cmd === "search") {
    const query = args[0];
    if (!query) {
      console.error("Error: missing search query");
      process.exit(1);
    }
    const params = new URLSearchParams({ q: query });
    for (let i = 1; i < args.length; i += 2) {
      const flag = args[i];
      const val = args[i + 1];
      if (flag === "--limit" && val) params.set("limit", val);
      if (flag === "--sort" && val) params.set("sort", val);
      if (flag === "--sources" && val) params.set("sources", val);
    }
    const res = await handleRequest(new Request(`https://biolit.local/api/search?${params.toString()}`));
    console.log(await res.text());
    return;
  }

  if (cmd === "cite") {
    const query = args[0];
    if (!query) {
      console.error("Error: missing DOI, arXiv ID, or title");
      process.exit(1);
    }
    const formatIdx = args.indexOf("--format");
    const format = formatIdx !== -1 && args[formatIdx + 1] ? args[formatIdx + 1] : "bibtex";
    const res = await handleRequest(
      new Request(`https://biolit.local/api/cite?q=${encodeURIComponent(query)}&format=${encodeURIComponent(format)}`)
    );
    console.log(await res.text());
    return;
  }

  console.error(`Unknown command: ${cmd}`);
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
