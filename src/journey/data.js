import { fetchBytes } from '../shared/fetch-bytes.js';
import url from './glyphs.bin?url&no-inline';

export const fetchGlyphs = () => fetchBytes(url);
