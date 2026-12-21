import { fetchBytes } from '../fetch-bytes.js';
import url from './agents.bin?url&no-inline';

export const fetchAgents = () => fetchBytes(url);

// The rest of the family, for the list of agents: fetched apart, so the five main ones never wait for it.
export async function fetchMoreAgents() {
  const [{ default: file }, { default: manifest }] = await Promise.all([
    import('./more.bin?url&no-inline'),
    import('./more.json'),
  ]);
  return { buffer: await fetchBytes(file), manifest };
}
