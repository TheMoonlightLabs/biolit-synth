/**
 * BioLitSynth — Curated Cross-Disciplinary Science Briefings
 * Every paper cited below was verified against EuropePMC or arXiv APIs.
 */

export const BRIEFINGS = {
  "biotech-climate": {
    id: "biotech-climate",
    title: "Biotech × Climate Tech: Carbon Fixation, Enzyme Engineering & Bioprospecting",
    updated: "2026-12-26",
    summary:
      "Cross-disciplinary synthesis connecting photosynthetic efficiency, ML-assisted enzyme engineering, marine microbial bioprospecting, and cell-free biomanufacturing for climate mitigation.",
    suggested_queries: [
      "synthetic biology carbon capture",
      "machine learning enzyme engineering PETase",
      "cell-free gene expression biomanufacturing",
      "marine microbial bioprospecting",
    ],
    papers: [
      {
        title: "Perspectives on improving photosynthesis to increase crop yield",
        authors: ["Croce R", "Carmo-Silva E", "Cho YB", "Ort DR", "Zhu XG"],
        year: 2024,
        venue: "Plant Cell",
        doi: "10.1093/plcell/koae132",
        pmcid: "PMC11449117",
        url: "https://europepmc.org/article/PMC/PMC11449117",
        takeaway:
          "Maps concrete engineering levers across light harvesting, Rubisco kinetics, and photorespiratory bypasses to boost carbon assimilation and crop resilience.",
      },
      {
        title: "Opportunities and Challenges for Machine Learning-Assisted Enzyme Engineering",
        authors: ["Yang J", "Li FZ", "Arnold FH"],
        year: 2024,
        venue: "ACS Central Science",
        doi: "10.1021/acscentsci.3c01275",
        pmcid: "PMC10906252",
        url: "https://europepmc.org/article/PMC/PMC10906252",
        takeaway:
          "Synthesizes how ML-guided directed evolution accelerates design of industrial biocatalysts (plastic-degrading PETases, CO2-fixing enzymes) while highlighting low-N data bottlenecks.",
      },
      {
        title: "Global marine microbial diversity and its potential in bioprospecting",
        authors: ["Chen J", "Jia Y", "Sun Y", "Fan G"],
        year: 2024,
        venue: "Nature",
        doi: "10.1038/s41586-024-07891-2",
        pmcid: "PMC11390488",
        url: "https://europepmc.org/article/PMC/PMC11390488",
        takeaway:
          "Catalogs vast uncharacterized marine microbial genomes as a reservoir for novel extremophilic enzymes, CRISPR systems, and plastic/carbon-cycling pathways.",
      },
      {
        title: "Cell-Free Gene Expression: Methods and Applications",
        authors: ["Hunt AC", "Rasor BJ", "Seki K", "Karim AS", "Jewett MC"],
        year: 2025,
        venue: "Chemical Reviews",
        doi: "10.1021/acs.chemrev.4c00116",
        pmcid: "PMC11719329",
        url: "https://europepmc.org/article/PMC/PMC11719329",
        takeaway:
          "Comprehensive blueprint for cell-free metabolic prototyping, enabling rapid screening of synthetic CO2-fixation and green-chemistry pathways without cellular toxicity constraints.",
      },
    ],
  },
  "computational-bio": {
    id: "computational-bio",
    title: "Computational Biology & Materials AI: Solvation, Benchmarks & Porous Capture",
    updated: "2026-12-26",
    summary:
      "Recent arXiv breakthroughs spanning equivariant neural solvation models for 10k-atom proteins, statistical rigor in biological AI leaderboards, and topological prediction of CO2 adsorption in MOFs.",
    suggested_queries: [
      "equivariant neural network protein solvation",
      "biological AI benchmarks ProteinGym",
      "MOF carbon dioxide adsorption topology",
    ],
    papers: [
      {
        title: "DFT-level continuum solvation from small molecules to proteins with an equivariant neural network",
        authors: ["Yang Y", "Hsu HH", "Lin ST"],
        year: 2026,
        venue: "arXiv (physics.chem-ph)",
        arxiv_id: "2612.40956v1",
        url: "https://arxiv.org/abs/2612.40956v1",
        takeaway:
          "CosMACE achieves 86x speedup over DFT solvation for peptides and scales to 10,357-atom proteins on a single GPU with 1-3% median error in sigma-profiles.",
      },
      {
        title: "Experimental design and scoring shape model rankings across biological AI benchmarks",
        authors: ["Cai T", "Zhou G", "Fan ZQ", "Kow AWC", "Lv GY"],
        year: 2026,
        venue: "arXiv (cs.AI)",
        arxiv_id: "2612.40659v1",
        url: "https://arxiv.org/abs/2612.40659v1",
        takeaway:
          "Analyzes 530 entrants across 840 tasks; shows 12/16 benchmark configurations lack a statistically resolved single winner and argues for reporting confidence sets.",
      },
      {
        title: "Commutative algebra decodes the structural origins of gas adsorption and diffusion in porous materials",
        authors: ["He et al."],
        year: 2026,
        venue: "arXiv",
        arxiv_id: "2612.40482v1",
        url: "https://arxiv.org/abs/2612.40482v1",
        takeaway:
          "Applies localized persistent commutative algebra to MOFs and zeolites, showing cage-enclosing atomic attachments strongly govern CO2 adsorption.",
      },
    ],
  },
};

export function listBriefings() {
  return Object.values(BRIEFINGS).map(({ id, title, updated, summary, papers }) => ({
    id,
    title,
    updated,
    summary,
    paper_count: papers.length,
  }));
}

export function getBriefing(topicId) {
  return BRIEFINGS[topicId] || null;
}
