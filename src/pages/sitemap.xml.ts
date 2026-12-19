import type { APIRoute } from 'astro';
import meta from '../data/meta.json';

const ROUTES = [
  '/',
  '/articles/',
  '/videos/',
  '/library/',
  '/guides/',
  '/about/',
  '/contact/',
  '/books/what-we-carry-with-us/',
  '/books/what-we-leave-behind/',
];

export const GET: APIRoute = ({ site }) => {
  const origin = site ?? new URL('https://noeticfield.github.io');
  const lastmod = (meta?.lastUpdated || new Date().toISOString()).slice(0, 10);

  const urls = ROUTES.map((route) => {
    const loc = new URL(route, origin).href;
    const priority = route === '/' ? '1.0' : route === '/guides/' ? '0.9' : '0.8';
    return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <priority>${priority}</priority>\n  </url>`;
  }).join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
};
