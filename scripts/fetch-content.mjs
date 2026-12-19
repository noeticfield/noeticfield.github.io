/**
 * Zero-dependency automated content aggregator for Noetic Field.
 * Fetches peer-reviewed papers, preprints, and verified YouTube lectures:
 *  - PubMed E-utilities API
 *  - arXiv Atom API
 *  - OpenAlex Works API
 *  - YouTube Channel RSS Feeds
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'src', 'data');
const ARTICLES_PATH = path.join(DATA_DIR, 'articles.json');
const VIDEOS_PATH = path.join(DATA_DIR, 'videos.json');
const FEATURED_VIDEOS_PATH = path.join(DATA_DIR, 'featured-videos.json');
const META_PATH = path.join(DATA_DIR, 'meta.json');

const USER_AGENT = 'NoeticFieldBot/1.0 (https://noeticfield.github.io; open-science aggregator)';
const MAX_ARTICLES = 180;
const MAX_VIDEOS = 90;

const TOPIC_RULES = [
  {
    topic: 'NDE',
    regex: /near[- ]death|nde\b|cardiac arrest|resuscitation|recalled experience of death|out-of-body|terminal lucidity|deathbed/i,
  },
  {
    topic: 'Quantum Mind',
    regex: /orch[- ]?or|objective reduction|quantum consciousness|quantum mind|microtubule|tubulin|decoherence.*conscious|conscious.*decoherence|quantum brain|quantum biology.*mind|quantum cognition/i,
  },
  {
    topic: 'Non-Locality',
    regex: /non[- ]local|nonlocal|idealism|panpsychism|filter theory|transmission theory|entangle.*conscious|conscious.*entangle|psi\b|precognition/i,
  },
  {
    topic: 'Neuroscience & Philosophy',
    regex: /integrated information|iit\b|hard problem|qualia|phenomenal|neural correlates|consciousness|conscious experience|gamma oscillations/i,
  },
];

const VIDEO_FILTER_REGEX =
  /near[- ]death|\bnde\b|conscious|consciousness|quantum.*(mind|brain|conscious|reality|observer|physics|decoherence)|(mind|brain|conscious).*quantum|decoherence|orch[- ]?or|non[- ]local|nonlocal|idealism|panpsychism|afterlife|resuscitation|lucid dying|qualia|hard problem|penrose|hameroff|kastrup|greyson|parnia|hoffman|chalmers|faggin|van lommel|sheldrake/i;

function decodeEntities(text = '') {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateText(text = '', maxLen = 280) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 120 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

function normalizeTitleKey(title = '') {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function classifyTopics(text = '', fallback = 'Neuroscience & Philosophy') {
  const matched = [];
  for (const rule of TOPIC_RULES) {
    if (rule.regex.test(text)) {
      matched.push(rule.topic);
    }
  }
  if (matched.length === 0) matched.push(fallback);
  return matched.slice(0, 3);
}

function parseDateIso(raw) {
  if (!raw) return new Date().toISOString().slice(0, 10);
  const cleaned = String(raw).trim();
  // PubMed dates look like "2024 May 14" or "2024 Dec" or "2024"
  const yearMonthDay = cleaned.match(/^(\d{4})[-\s/](\d{1,2})[-\s/](\d{1,2})/);
  if (yearMonthDay) {
    const [, y, m, d] = yearMonthDay;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  const parsed = new Date(cleaned);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  const yearOnly = cleaned.match(/(\d{4})/);
  return yearOnly ? `${yearOnly[1]}-01-01` : new Date().toISOString().slice(0, 10);
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(url, {
      ...options,
      headers: {
        'User-Agent': USER_AGENT,
        ...(options.headers || {}),
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.ok) return res;
    if ((res.status >= 500 || res.status === 429) && attempt === 0) {
      await new Promise((r) => setTimeout(r, 1500));
      continue;
    }
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
}

function reconstructAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== 'object') return '';
  const words = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      words[pos] = word;
    }
  }
  return words.filter(Boolean).join(' ').trim();
}

function extractXmlTags(block, tagName) {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'g');
  const out = [];
  let m;
  while ((m = re.exec(block)) !== null) {
    out.push(m[1]);
  }
  return out;
}

function extractFirstXmlTag(block, tagName) {
  return extractXmlTags(block, tagName)[0] ?? '';
}

function isRelevantResearch(title = '', abstract = '') {
  const combined = `${title} ${abstract}`;
  return /near[- ]death|nde\b|cardiac arrest.*conscious|conscious.*cardiac arrest|recalled experience of death|orch[- ]?or|orchestrated objective reduction|quantum.*conscious|conscious.*quantum|microtubule.*quantum|decoherence.*conscious|non[- ]local.*conscious|nonlocal.*conscious|terminal lucidity|integrated information theory/i.test(
    combined
  );
}

async function fetchPubMed() {
  const queries = [
    { term: '"near-death experience"[Title/Abstract]', defaultTopic: 'NDE' },
    {
      term: '("quantum consciousness"[Title/Abstract] OR "Orch OR"[Title/Abstract] OR "orchestrated objective reduction"[Title/Abstract])',
      defaultTopic: 'Quantum Mind',
    },
    {
      term: '("non-local consciousness"[Title/Abstract] OR "nonlocal consciousness"[Title/Abstract] OR "terminal lucidity"[Title/Abstract])',
      defaultTopic: 'Non-Locality',
    },
  ];

  const pmidTopicHint = new Map();
  for (const q of queries) {
    const searchUrl = new URL('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi');
    searchUrl.searchParams.set('db', 'pubmed');
    searchUrl.searchParams.set('term', q.term);
    searchUrl.searchParams.set('sort', 'pub date');
    searchUrl.searchParams.set('retmax', '18');
    searchUrl.searchParams.set('retmode', 'json');

    const res = await fetchWithTimeout(searchUrl.toString());
    const data = await res.json();
    const idList = data?.esearchresult?.idlist || [];
    for (const id of idList) {
      if (!pmidTopicHint.has(id)) pmidTopicHint.set(id, q.defaultTopic);
    }
    await new Promise((r) => setTimeout(r, 420));
  }

  const ids = Array.from(pmidTopicHint.keys());
  if (ids.length === 0) return [];

  await new Promise((r) => setTimeout(r, 420));
  const summaryUrl = new URL('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi');
  summaryUrl.searchParams.set('db', 'pubmed');
  summaryUrl.searchParams.set('id', ids.join(','));
  summaryUrl.searchParams.set('retmode', 'json');

  const summaryRes = await fetchWithTimeout(summaryUrl.toString());
  const summaryJson = await summaryRes.json();
  const result = summaryJson?.result || {};

  // Also fetch abstracts via efetch XML
  const abstractMap = new Map();
  try {
    const efetchUrl = new URL('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi');
    efetchUrl.searchParams.set('db', 'pubmed');
    efetchUrl.searchParams.set('id', ids.join(','));
    efetchUrl.searchParams.set('retmode', 'xml');
    const xmlRes = await fetchWithTimeout(efetchUrl.toString());
    const xml = await xmlRes.text();
    const articlesXml = extractXmlTags(xml, 'PubmedArticle');
    for (const art of articlesXml) {
      const pmid = decodeEntities(extractFirstXmlTag(art, 'PMID'));
      const absParts = extractXmlTags(art, 'AbstractText').map((part) => decodeEntities(part));
      if (pmid && absParts.length > 0) {
        abstractMap.set(pmid, absParts.join(' '));
      }
    }
  } catch {
    // Graceful fallback if efetch fails
  }

  const articles = [];
  for (const pmid of ids) {
    const item = result[pmid];
    if (!item || !item.title) continue;
    const title = decodeEntities(item.title).replace(/\.$/, '');
    const authors = Array.isArray(item.authors)
      ? item.authors
          .slice(0, 4)
          .map((a) => a.name)
          .filter(Boolean)
          .join(', ') + (item.authors.length > 4 ? ' et al.' : '')
      : 'PubMed Indexed';
    const abstract = abstractMap.get(pmid) || '';
    const hint = pmidTopicHint.get(pmid) || 'NDE';
    const topics = classifyTopics(`${title} ${abstract}`, hint);
    const doiObj = Array.isArray(item.articleids)
      ? item.articleids.find((x) => x.idtype === 'doi')
      : null;
    const pmcObj = Array.isArray(item.articleids)
      ? item.articleids.find((x) => x.idtype === 'pmc')
      : null;

    articles.push({
      id: `pubmed:${pmid}`,
      doi: doiObj?.value || null,
      title,
      authors,
      journal: item.fulljournalname || item.source || 'PubMed',
      publishedAt: parseDateIso(item.pubdate || item.epubdate),
      source: 'PubMed',
      url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
      pdfUrl: pmcObj?.value ? `https://pmc.ncbi.nlm.nih.gov/articles/${pmcObj.value}/pdf/` : null,
      openAccess: Boolean(pmcObj?.value),
      abstract: truncateText(abstract, 300),
      topics,
    });
  }

  return articles;
}

async function fetchArXiv() {
  const queries = [
    {
      q: 'all:"quantum decoherence" AND all:consciousness',
      defaultTopic: 'Quantum Mind',
    },
    {
      q: 'all:"Orch-OR" OR (all:microtubule AND all:quantum AND all:consciousness)',
      defaultTopic: 'Quantum Mind',
    },
    {
      q: 'all:"integrated information theory" AND all:consciousness',
      defaultTopic: 'Neuroscience & Philosophy',
    },
  ];

  const items = new Map();
  for (const query of queries) {
    const url = new URL('https://export.arxiv.org/api/query');
    url.searchParams.set('search_query', query.q);
    url.searchParams.set('sortBy', 'submittedDate');
    url.searchParams.set('sortOrder', 'descending');
    url.searchParams.set('max_results', '12');

    const res = await fetchWithTimeout(url.toString());
    const xml = await res.text();
    const entries = extractXmlTags(xml, 'entry');

    for (const entry of entries) {
      const rawId = decodeEntities(extractFirstXmlTag(entry, 'id'));
      const arxivId = rawId.replace(/^https?:\/\/arxiv\.org\/abs\//, '').replace(/v\d+$/, '');
      if (!arxivId || items.has(arxivId)) continue;

      const title = decodeEntities(extractFirstXmlTag(entry, 'title'));
      const summary = decodeEntities(extractFirstXmlTag(entry, 'summary'));
      if (!title) continue;

      const authorBlocks = extractXmlTags(entry, 'author');
      const authorNames = authorBlocks
        .map((b) => decodeEntities(extractFirstXmlTag(b, 'name')))
        .filter(Boolean);
      const authors =
        authorNames.slice(0, 4).join(', ') + (authorNames.length > 4 ? ' et al.' : '');

      const published = decodeEntities(extractFirstXmlTag(entry, 'published'));
      const topics = classifyTopics(`${title} ${summary}`, query.defaultTopic);

      items.set(arxivId, {
        id: `arxiv:${arxivId}`,
        doi: null,
        title,
        authors: authors || 'arXiv Preprint',
        journal: 'arXiv Preprint',
        publishedAt: parseDateIso(published),
        source: 'arXiv',
        url: `https://arxiv.org/abs/${arxivId}`,
        pdfUrl: `https://arxiv.org/pdf/${arxivId}.pdf`,
        openAccess: true,
        abstract: truncateText(summary, 300),
        topics,
      });
    }
  }

  return Array.from(items.values());
}

async function fetchOpenAlex() {
  const queries = [
    { search: '"near-death experience"', defaultTopic: 'NDE' },
    { search: '"orchestrated objective reduction" OR "quantum consciousness"', defaultTopic: 'Quantum Mind' },
    { search: '"non-local consciousness" OR "terminal lucidity"', defaultTopic: 'Non-Locality' },
  ];

  const works = new Map();
  for (const q of queries) {
    const url = new URL('https://api.openalex.org/works');
    url.searchParams.set('search', q.search);
    url.searchParams.set('sort', 'publication_date:desc');
    url.searchParams.set('per-page', '20');
    url.searchParams.set('filter', 'type:article,language:en');

    const res = await fetchWithTimeout(url.toString());
    const data = await res.json();
    const results = Array.isArray(data?.results) ? data.results : [];

    for (const w of results) {
      const title = decodeEntities(w.title || '');
      if (!title) continue;
      const abstract = reconstructAbstract(w.abstract_inverted_index);
      if (!isRelevantResearch(title, abstract)) continue;

      const doiRaw = w.doi ? w.doi.replace(/^https?:\/\/doi\.org\//i, '') : null;
      const openAlexShortId = String(w.id || '').replace(/^https?:\/\/openalex\.org\//i, '');
      const key = doiRaw ? `doi:${doiRaw.toLowerCase()}` : `oa:${openAlexShortId}`;
      if (works.has(key)) continue;

      const authorList = Array.isArray(w.authorships)
        ? w.authorships
            .map((a) => a?.author?.display_name)
            .filter(Boolean)
        : [];
      const authors =
        authorList.slice(0, 4).join(', ') + (authorList.length > 4 ? ' et al.' : '');

      const landingUrl =
        w.primary_location?.landing_page_url ||
        (doiRaw ? `https://doi.org/${doiRaw}` : w.id);
      const pdfUrl = w.best_oa_location?.pdf_url || w.open_access?.oa_url || null;
      const journal = w.primary_location?.source?.display_name || 'OpenAlex Indexed';
      const topics = classifyTopics(`${title} ${abstract}`, q.defaultTopic);

      works.set(key, {
        id: `openalex:${openAlexShortId}`,
        doi: doiRaw,
        title,
        authors: authors || 'OpenAlex Indexed',
        journal,
        publishedAt: parseDateIso(w.publication_date || String(w.publication_year || '')),
        source: 'OpenAlex',
        url: landingUrl,
        pdfUrl,
        openAccess: Boolean(w.open_access?.is_oa || pdfUrl),
        abstract: truncateText(abstract, 300),
        topics,
      });
    }
  }

  return Array.from(works.values());
}

async function fetchYouTubeFeeds() {
  const channels = [
    {
      name: 'IANDS',
      id: 'UCC9YP9YcX9JWwCjA_8tZYng',
      dedicated: true,
      defaultTopic: 'NDE',
    },
    {
      name: 'Essentia Foundation',
      id: 'UCHKZdDf09_8vVHm102fu0sg',
      dedicated: true,
      defaultTopic: 'Non-Locality',
    },
    {
      name: 'Closer To Truth',
      id: 'UCl9StMQ79LtEvlrskzjoYbQ',
      dedicated: false,
      defaultTopic: 'Neuroscience & Philosophy',
    },
    {
      name: 'New Thinking Allowed',
      id: 'UCFk448YbGITLnzplK7jwNcw',
      dedicated: false,
      defaultTopic: 'Non-Locality',
    },
    {
      name: 'Theories of Everything',
      id: 'UCdWIQh9DGG6uhJk8eyIFl1w',
      dedicated: false,
      defaultTopic: 'Quantum Mind',
    },
    {
      name: 'The Diary Of A CEO',
      id: 'UCGq-a57w-aPwyi3pW7XLiHw',
      dedicated: false,
      defaultTopic: 'Neuroscience & Philosophy',
    },
  ];

  const videos = [];
  const channelStats = [];

  for (const ch of channels) {
    try {
      const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${ch.id}`;
      const res = await fetchWithTimeout(feedUrl);
      const xml = await res.text();
      const entries = extractXmlTags(xml, 'entry');
      let added = 0;

      for (const entry of entries) {
        const videoId = decodeEntities(extractFirstXmlTag(entry, 'yt:videoId'));
        const title = decodeEntities(extractFirstXmlTag(entry, 'title'));
        const published = decodeEntities(extractFirstXmlTag(entry, 'published'));
        const description = decodeEntities(extractFirstXmlTag(entry, 'media:description'));
        const linkMatch = entry.match(/<link[^>]+rel="alternate"[^>]+href="([^"]+)"/);
        const link = linkMatch ? linkMatch[1] : `https://www.youtube.com/watch?v=${videoId}`;

        if (!videoId || !title) continue;
        // Skip YouTube Shorts URLs or obvious #shorts clips
        if (link.includes('/shorts/') || /#shorts\b/i.test(title)) continue;

        if (!ch.dedicated && !VIDEO_FILTER_REGEX.test(`${title} ${description.slice(0, 240)}`)) {
          continue;
        }

        videos.push({
          id: videoId,
          title,
          channel: ch.name,
          channelId: ch.id,
          publishedAt: parseDateIso(published),
          url: `https://www.youtube.com/watch?v=${videoId}`,
          thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          description: truncateText(description, 190),
          topics: classifyTopics(`${title} ${description}`, ch.defaultTopic),
        });
        added += 1;
      }
      channelStats.push({ channel: ch.name, ok: true, count: added });
    } catch (err) {
      channelStats.push({ channel: ch.name, ok: false, error: err.message });
    }
  }

  return { videos, channelStats };
}

async function readJsonSafe(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function mergeArticles(existing, incoming) {
  const byId = new Map();
  const titleIndex = new Map();

  const scoreItem = (a) =>
    (a.openAccess ? 4 : 0) +
    (a.pdfUrl ? 3 : 0) +
    (a.abstract ? 2 : 0) +
    (a.doi ? 1 : 0);

  const upsert = (item) => {
    if (!item?.id || !item?.title) return;
    const titleKey = normalizeTitleKey(item.title);
    const dupId = titleIndex.get(titleKey);
    const targetKey = byId.has(item.id) ? item.id : dupId;

    if (targetKey && byId.has(targetKey)) {
      const prev = byId.get(targetKey);
      const mergedTopics = Array.from(new Set([...(prev.topics || []), ...(item.topics || [])])).slice(0, 3);
      const preferred = scoreItem(item) > scoreItem(prev) ? item : prev;
      const secondary = preferred === item ? prev : item;
      byId.set(targetKey, {
        ...preferred,
        doi: preferred.doi || secondary.doi || null,
        pdfUrl: preferred.pdfUrl || secondary.pdfUrl || null,
        openAccess: Boolean(preferred.openAccess || secondary.openAccess),
        abstract:
          (preferred.abstract?.length || 0) >= (secondary.abstract?.length || 0)
            ? preferred.abstract
            : secondary.abstract,
        topics: mergedTopics,
      });
    } else {
      byId.set(item.id, item);
      if (titleKey) titleIndex.set(titleKey, item.id);
    }
  };

  for (const item of existing) upsert(item);
  for (const item of incoming) upsert(item);

  return Array.from(byId.values())
    .sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)))
    .slice(0, MAX_ARTICLES);
}

function mergeVideos(existing, incoming, featured = []) {
  const byId = new Map();
  for (const v of existing) {
    if (v?.id) byId.set(v.id, v);
  }
  for (const v of incoming) {
    if (v?.id) byId.set(v.id, v);
  }
  for (const v of featured) {
    if (v?.id) byId.set(v.id, { ...v, curated: true });
  }
  const all = Array.from(byId.values()).sort((a, b) =>
    String(b.publishedAt).localeCompare(String(a.publishedAt))
  );
  const curated = all.filter((v) => v.curated);
  const rest = all.filter((v) => !v.curated).slice(0, Math.max(0, MAX_VIDEOS - curated.length));
  return [...curated, ...rest].sort((a, b) =>
    String(b.publishedAt).localeCompare(String(a.publishedAt))
  );
}

async function main() {
  await fs.mkdir(DATA_DIR, { recursive: true });

  const existingArticles = await readJsonSafe(ARTICLES_PATH, []);
  const existingVideos = await readJsonSafe(VIDEOS_PATH, []);
  const featuredVideos = await readJsonSafe(FEATURED_VIDEOS_PATH, []);

  const sourceStatus = {};
  const collectedArticles = [];

  for (const [name, fn] of [
    ['PubMed', fetchPubMed],
    ['arXiv', fetchArXiv],
    ['OpenAlex', fetchOpenAlex],
  ]) {
    try {
      const list = await fn();
      collectedArticles.push(...list);
      sourceStatus[name] = { ok: true, fetched: list.length };
      console.log(`[${name}] fetched ${list.length} records`);
    } catch (err) {
      sourceStatus[name] = { ok: false, error: err.message };
      console.warn(`[${name}] failed: ${err.message}`);
    }
  }

  let collectedVideos = [];
  try {
    const { videos, channelStats } = await fetchYouTubeFeeds();
    collectedVideos = videos;
    sourceStatus.YouTube = { ok: true, fetched: videos.length, channels: channelStats };
    console.log(`[YouTube] fetched ${videos.length} lectures across ${channelStats.length} channels`);
  } catch (err) {
    sourceStatus.YouTube = { ok: false, error: err.message };
    console.warn(`[YouTube] failed: ${err.message}`);
  }

  const finalArticles = mergeArticles(existingArticles, collectedArticles);
  const finalVideos = mergeVideos(existingVideos, collectedVideos, featuredVideos);

  const meta = {
    lastUpdated: new Date().toISOString(),
    articleCount: finalArticles.length,
    videoCount: finalVideos.length,
    sources: sourceStatus,
  };

  await fs.writeFile(ARTICLES_PATH, `${JSON.stringify(finalArticles, null, 2)}\n`, 'utf8');
  await fs.writeFile(VIDEOS_PATH, `${JSON.stringify(finalVideos, null, 2)}\n`, 'utf8');
  await fs.writeFile(META_PATH, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');

  console.log(
    `Saved ${finalArticles.length} articles and ${finalVideos.length} videos to ${DATA_DIR}`
  );
}

main().catch((err) => {
  console.error('Fatal error in fetch-content.mjs:', err);
  process.exit(1);
});
