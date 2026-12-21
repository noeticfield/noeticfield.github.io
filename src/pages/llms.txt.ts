import type { APIRoute } from 'astro';
import author from '../data/author.json';
import books from '../data/books.json';
import organizations from '../data/organizations.json';
import articles from '../data/articles.json';
import videos from '../data/videos.json';
import meta from '../data/meta.json';

const guides = [
  {
    id: 'aware-ii',
    question: 'What did the AWARE II clinical study find about consciousness during cardiac arrest?',
  },
  {
    id: 'orch-or-decoherence',
    question: 'How does the Orch-OR theory respond to the quantum decoherence critique in warm brains?',
  },
  {
    id: 'nonlocal-consciousness',
    question: 'What does non-local consciousness mean in clinical research and philosophy of mind?',
  },
  {
    id: 'nde-vs-hypoxia',
    question: 'How do researchers distinguish near-death experiences from ordinary hypoxic hallucinations?',
  },
  {
    id: 'terminal-lucidity',
    question: 'Why does terminal lucidity challenge strictly linear brain-damage models of memory?',
  },
  {
    id: 'hard-problem-idealism',
    question: 'How do the hard problem of consciousness and analytic idealism relate to materialism?',
  },
  {
    id: 'iit-and-ai',
    question: 'Can computational artificial intelligence be conscious according to Integrated Information Theory?',
  },
  {
    id: 'evaluating-research',
    question: 'How can readers critically evaluate peer-reviewed studies and preprints on consciousness?',
  },
];

export const GET: APIRoute = ({ site }) => {
  const origin = (site?.href ?? 'https://noeticfield.github.io/').replace(/\/$/, '');
  const updated = (meta?.lastUpdated || new Date().toISOString()).slice(0, 10);

  const bookSections = author.books.map((book) => {
    const tocLines = book.toc
      .map((group) => `- ${group.part}: ${group.items.join('; ')}`)
      .join('\n');

    return [
      `### ${book.title} (${book.volumeLabel}, ${book.pages} pages)`,
      `- Subtitle: ${book.subtitle}`,
      `- Author: ${author.name}`,
      `- DOI: ${book.doiUrl}`,
      `- Zenodo Record: ${book.zenodoUrl}`,
      ...(book.openLibraryUrl ? [`- Open Library: ${book.openLibraryUrl}`] : []),
      `- Online Reader & Overview: ${origin}${book.readOnlineUrl}/`,
      `- Direct PDF Download (${book.fileSize}): ${origin}${book.downloadUrl}`,
      `- Summary: ${book.description}`,
      ...(book.epigraph ? [`- Epigraph: "${book.epigraph}"`] : []),
      `- Table of Contents:`,
      tocLines,
    ].join('\n');
  });

  const guideLines = guides.map(
    (item) => `- [${item.question}](${origin}/guides/#${item.id})`
  );

  const libraryLines = books.map(
    (book) =>
      `- [${book.title}](${book.url}) — ${book.author} (${book.year}, ${book.category}, ${book.type})`
  );

  const orgLines = organizations.map(
    (org) => `- [${org.name}](${org.url}) — ${org.focus} (${org.affiliation})`
  );

  const latestPaperLines = articles
    .slice(0, 10)
    .map(
      (paper) =>
        `- [${paper.title}](${paper.url}) — ${paper.authors} (${paper.source}, ${paper.publishedAt})`
    );

  const lines = [
    '# Noetic Field — Consciousness, NDE & Quantum Reality',
    '',
    `> Independent open-science online project created by ${author.name}. Noetic Field indexes peer-reviewed research, physics preprints, recorded scientific lectures, foundational literature, and research archives covering near-death experiences (NDEs), quantum mind hypotheses (Orch-OR, quantum biology), non-local consciousness, terminal lucidity, and philosophy of mind. It also hosts free open-edition PDFs and online reader pages for ${author.name}'s two original books.`,
    '',
    `Last archive update: ${updated}`,
    `Author ORCID: ${author.orcidUrl}`,
    '',
    '## Core Pages',
    `- [Home](${origin}/): Overview, seasonal observatory theme, inquiry pillars, featured books, and recent research.`,
    `- [Research & Preprints](${origin}/articles/): ${articles.length} indexed papers and preprints from PubMed, arXiv, and OpenAlex.`,
    `- [Lectures & Dialogues](${origin}/videos/): ${videos.length} curated talks and interviews from IANDS, Essentia Foundation, Closer To Truth, New Thinking Allowed, Theories of Everything, and The Diary Of A CEO (DOAC).`,
    `- [Curated Library](${origin}/library/): ${books.length} foundational books and landmark papers plus ${organizations.length} primary research archives and organizations.`,
    `- [Key Questions & Guides](${origin}/guides/): 8 evidence-grounded Q&A primers covering AWARE II, Orch-OR decoherence, terminal lucidity, analytic idealism, and IIT.`,
    `- [About & Author](${origin}/about/): Editorial stance, open-science sources, and profile of ${author.name}.`,
    `- [Contact & Submissions](${origin}/contact/): Direct message form to suggest studies/books or contact the editor.`,
    `- [RSS Feed](${origin}/rss.xml): Syndicated updates of indexed papers and lectures.`,
    `- [Sitemap](${origin}/sitemap.xml): Full list of canonical site URLs.`,
    '',
    `## Original Books by ${author.name}`,
    '',
    ...bookSections.flatMap((section) => [section, '']),
    '## Key Questions & Guides',
    ...guideLines,
    '',
    `## Curated Library (${books.length} Works)`,
    ...libraryLines,
    '',
    `## Research Archives & Organizations (${organizations.length} Projects)`,
    ...orgLines,
    '',
    '## Latest Indexed Papers',
    ...latestPaperLines,
    '',
  ];

  return new Response(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
};
