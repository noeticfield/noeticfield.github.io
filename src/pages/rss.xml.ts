import type { APIRoute } from 'astro';
import articles from '../data/articles.json';
import videos from '../data/videos.json';

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const GET: APIRoute = ({ site }) => {
  const origin = site ?? new URL('https://noeticfield.github.io');

  const combined = [
    ...articles.slice(0, 25).map((a) => ({
      title: `[${a.source}] ${a.title}`,
      link: a.url,
      guid: a.id,
      date: a.publishedAt,
      description: a.abstract || `${a.authors} — ${a.journal}`,
    })),
    ...videos.slice(0, 10).map((v) => ({
      title: `[Lecture · ${v.channel}] ${v.title}`,
      link: v.url,
      guid: `yt:${v.id}`,
      date: v.publishedAt,
      description: v.description || `Video dialogue from ${v.channel}`,
    })),
  ].sort((a, b) => String(b.date).localeCompare(String(a.date)));

  const itemsXml = combined
    .map((item) => {
      const pubDate = item.date
        ? new Date(`${item.date}T00:00:00Z`).toUTCString()
        : new Date().toUTCString();
      return `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(item.link)}</link>
      <guid isPermaLink="false">${escapeXml(item.guid)}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${escapeXml(item.description)}</description>
    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Noetic Field — Consciousness, NDE &amp; Quantum Reality</title>
    <link>${origin.href}</link>
    <description>Automated open-science feed indexing peer-reviewed studies, preprints, and lectures on NDEs, quantum mind hypotheses, and non-local consciousness.</description>
    <language>en-us</language>
    <atom:link href="${new URL('/rss.xml', origin).href}" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>
`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
    },
  });
};
