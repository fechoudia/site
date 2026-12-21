import { site } from '../src/site.config.js';

// On Vercel the production address is known at build time, so DOMAIN may stay unset until a custom one exists.
const vercelDomain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const isPlaceholder = (value) => value.includes('[');

export const values = {
  ...site,
  DOMAIN: isPlaceholder(site.DOMAIN) && vercelDomain ? `https://${vercelDomain}` : site.DOMAIN,
};
export const missing = Object.keys(values).filter((key) => isPlaceholder(values[key]));

// Search engines are only let in once nothing provisional is left on the pages.
export const indexable = missing.length === 0;
