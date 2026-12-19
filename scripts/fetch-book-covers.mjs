import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BOOKS_JSON = path.join(ROOT, 'src', 'data', 'books.json');
const OUT_DIR = path.join(ROOT, 'public', 'images', 'books');

const KNOWN_ISBNS = {
  'moody-life-after-life': ['9780712602730', '9780062517395', '055312174X'],
  'segarra-the-life-beyond': ['9781841816845', '9788408291282', '9788408319856'],
  'batthyany-threshold': ['9781250782281', '9781915590664'],
  'tucker-return-to-life': ['9781250063364'],
  'peters-at-heavens-door': ['9781982150426', '9781982150440'],
  'al-khalili-life-on-the-edge': ['9780552167819', '9780307986825'],
  'goff-galileos-error': ['9781524761891', '9781524761884'],
  'seth-being-you': ['9780571337774', '9780571337767', '9781524772872'],
};

function extractIsbn(book) {
  if (book.isbn) return [String(book.isbn).replace(/[-\s]/g, '')];
  const m = String(book.url || '').match(/\/isbn\/(\d{10,13})/i);
  const list = [];
  if (m) list.push(m[1]);
  if (KNOWN_ISBNS[book.id]) list.push(...KNOWN_ISBNS[book.id]);
  return list;
}

async function fetchImageBytes(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'NoeticFieldBot/1.0 (https://noeticfield.github.io)' },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) return null;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct.startsWith('image/')) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 4000) return null;
  const ext = ct.includes('png') ? 'png' : ct.includes('webp') ? 'webp' : 'jpg';
  return { buf, ext, bytes: buf.length };
}

async function tryGoogleBooks(query) {
  const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=3`;
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) return null;
  const data = await res.json();
  const items = Array.isArray(data?.items) ? data.items : [];
  for (const item of items) {
    const links = item?.volumeInfo?.imageLinks;
    const rawThumb = links?.thumbnail || links?.smallThumbnail;
    if (!rawThumb) continue;
    const highUrl = rawThumb
      .replace(/^http:\/\//i, 'https://')
      .replace(/&edge=curl/gi, '')
      .replace(/zoom=1/i, 'zoom=2');
    const img = await fetchImageBytes(highUrl).catch(() => null);
    if (img) return img;
    const fallbackImg = await fetchImageBytes(rawThumb.replace(/^http:\/\//i, 'https://')).catch(() => null);
    if (fallbackImg) return fallbackImg;
  }
  return null;
}

async function tryOpenLibrarySearch(title, author) {
  const firstAuthor = String(author || '').split(/[&,]/)[0].trim();
  const url = `https://openlibrary.org/search.json?title=${encodeURIComponent(title)}&author=${encodeURIComponent(firstAuthor)}&limit=5`;
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) return null;
  const data = await res.json();
  const docs = Array.isArray(data?.docs) ? data.docs : [];
  for (const d of docs) {
    if (d.cover_i) {
      const img = await fetchImageBytes(
        `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg?default=false`
      ).catch(() => null);
      if (img) return img;
    }
  }
  return null;
}

async function main() {
  const force = process.argv.includes('--force');
  await fs.mkdir(OUT_DIR, { recursive: true });
  const books = JSON.parse(await fs.readFile(BOOKS_JSON, 'utf8'));
  const summary = [];

  for (const book of books) {
    if (book.type !== 'Book') {
      book.cover = null;
      summary.push({ id: book.id, status: 'paper-plate' });
      continue;
    }

    if (!force && book.cover) {
      const existingPath = path.join(ROOT, 'public', book.cover.replace(/^\//, ''));
      const st = await fs.stat(existingPath).catch(() => null);
      if (st && st.isFile() && st.size >= 4000) {
        summary.push({ id: book.id, status: 'existing', bytes: st.size, cover: book.cover });
        continue;
      }
    }

    const isbns = extractIsbn(book);
    let img = null;
    let source = null;

    for (const isbn of isbns) {
      img = await fetchImageBytes(`https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`).catch(
        () => null
      );
      if (img) {
        source = `openlibrary-isbn:${isbn}`;
        break;
      }
      img = await tryGoogleBooks(`isbn:${isbn}`).catch(() => null);
      if (img) {
        source = `googlebooks-isbn:${isbn}`;
        break;
      }
    }

    if (!img) {
      const shortTitle = book.title.split(':')[0].trim();
      const firstAuthor = String(book.author || '').split(/[&,]/)[0].trim();
      img = await tryOpenLibrarySearch(shortTitle, firstAuthor).catch(() => null);
      if (img) source = 'openlibrary-search';
    }

    if (!img) {
      const shortTitle = book.title.split(':')[0].trim();
      const firstAuthor = String(book.author || '').split(/[&,]/)[0].trim();
      img = await tryGoogleBooks(`intitle:"${shortTitle}" inauthor:"${firstAuthor}"`).catch(() => null);
      if (img) source = 'googlebooks-search';
    }

    if (img) {
      const filename = `${book.id}.${img.ext}`;
      await fs.writeFile(path.join(OUT_DIR, filename), img.buf);
      book.cover = `/images/books/${filename}`;
      summary.push({ id: book.id, status: 'downloaded', source, bytes: img.bytes, cover: book.cover });
    } else {
      book.cover = null;
      summary.push({ id: book.id, status: 'missing' });
    }
  }

  await fs.writeFile(BOOKS_JSON, `${JSON.stringify(books, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
