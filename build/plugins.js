import { readFile } from 'node:fs/promises';
import { indexable, missing, values } from './site.js';

const fill = (text) => text.replace(/%([A-Z_]+)%/g, (_, key) => values[key]);

// Fills in %KEY% in the pages with the values from src/site.config.js.
export const siteConfig = {
  name: 'site-config',
  buildStart() {
    if (missing.length)
      this.warn(
        `NOT READY TO PUBLISH: search engines are blocked until these are set in src/site.config.js: ${missing.join(', ')}`,
      );
  },
  transformIndexHtml: {
    order: 'pre',
    handler: (html) =>
      fill(
        html.replace('%ROBOTS%', indexable ? 'index, follow, max-image-preview:large' : 'noindex'),
      ),
  },
};

// Puts the stylesheet inside the page, so the first paint does not wait for another request.
export const inlineStyles = {
  name: 'inline-styles',
  apply: 'build',
  enforce: 'post',
  generateBundle(_, bundle) {
    const used = new Set();
    for (const page of Object.values(bundle)) {
      if (!page.fileName.endsWith('.html')) continue;
      page.source = page.source.replace(
        /<link rel="stylesheet"[^>]*href="\/([^"]+)"[^>]*>/g,
        (_, file) => {
          used.add(file);
          return `<style>${bundle[file].source.trim()}</style>`;
        },
      );
    }
    for (const file of used) delete bundle[file];
  },
};

const text = (html) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Structured data for search engines, taken from the page itself so it can never disagree with it.
function structuredData(html) {
  const description = html.match(/<meta name="description" content="([^"]+)"/)[1];
  const questions = [...html.matchAll(/<dt>(.*?)<\/dt>\s*<dd>(.*?)<\/dd>/gs)];
  const business = {
    '@type': 'ProfessionalService',
    '@id': `${values.DOMAIN}/#business`,
    name: values.NAME,
    url: `${values.DOMAIN}/`,
    description,
    image: `${values.DOMAIN}/og-image.png`,
    areaServed: 'BR',
    address: { '@type': 'PostalAddress', addressLocality: values.CITY, addressCountry: 'BR' },
  };
  const faq = {
    '@type': 'FAQPage',
    mainEntity: questions.map(([, question, answer]) => ({
      '@type': 'Question',
      name: text(question),
      acceptedAnswer: { '@type': 'Answer', text: text(answer) },
    })),
  };
  const site = {
    '@type': 'WebSite',
    name: values.NAME,
    url: `${values.DOMAIN}/`,
    inLanguage: 'pt-BR',
  };
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': [site, business, faq] });
}

// Crawlers that read pages for AI assistants and AI search. They are welcome by name, on top of the general rule.
const AI_CRAWLERS = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-User',
  'Claude-SearchBot',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot-Extended',
  'Amazonbot',
  'meta-externalagent',
  'CCBot',
];

const robots = () =>
  indexable
    ? `${['*', ...AI_CRAWLERS].map((agent) => `User-agent: ${agent}\nAllow: /\n`).join('\n')}\nSitemap: ${values.DOMAIN}/sitemap.xml\n`
    : 'User-agent: *\nDisallow: /\n';

const sitemap = () =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  `  <url><loc>${values.DOMAIN}/</loc><lastmod>${new Date().toISOString().slice(0, 10)}</lastmod></url>\n</urlset>\n`;

// Everything search engines and AI assistants look for: robots.txt, sitemap.xml, llms.txt and structured data.
export const discovery = {
  name: 'discovery',
  apply: 'build',
  transformIndexHtml: {
    order: 'pre',
    handler: (html, { filename }) =>
      filename.endsWith('index.html')
        ? html.replace(
            '</head>',
            `<script type="application/ld+json">${structuredData(fill(html))}</script>\n</head>`,
          )
        : html,
  },
  async generateBundle() {
    const emit = (fileName, source) => this.emitFile({ type: 'asset', fileName, source });
    emit('robots.txt', robots());
    emit('sitemap.xml', sitemap());
    emit('llms.txt', fill(await readFile(new URL('./llms.txt', import.meta.url), 'utf8')));
  },
};
