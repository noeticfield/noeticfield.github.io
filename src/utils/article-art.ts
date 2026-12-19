const ARTICLE_IMAGES: Record<string, string[]> = {
  NDE: ['/images/articles/nde-1.jpg', '/images/articles/nde-2.jpg'],
  'Quantum Mind': ['/images/articles/quantum-1.jpg', '/images/articles/quantum-2.jpg'],
  'Non-Locality': ['/images/articles/nonlocal-1.jpg', '/images/articles/nonlocal-2.jpg'],
  'Neuroscience & Philosophy': ['/images/articles/neuro-1.jpg', '/images/articles/neuro-2.jpg'],
};

const FALLBACK_IMAGES = [
  '/images/articles/nde-1.jpg',
  '/images/articles/quantum-1.jpg',
  '/images/articles/nonlocal-1.jpg',
  '/images/articles/neuro-1.jpg',
];

function stableHash(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

export function getArticleImage(article: { id?: string; topics?: string[] }): string {
  const primaryTopic = article.topics?.[0] ?? '';
  const pool = ARTICLE_IMAGES[primaryTopic] ?? FALLBACK_IMAGES;
  const idx = stableHash(article.id || primaryTopic || 'noetic') % pool.length;
  return pool[idx];
}
