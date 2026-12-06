/**
 * til-supabase.mjs
 *
 * Legger robotens filer (kalender, stengte dager, påminnelser) i
 * Supabase, der bare familien slipper til etter innlogging.
 *
 * Første gang flyttes også de manuelle filene (AKS-plan, lekser,
 * manuelt, middager) over fra data-branchen, men bare hvis de ikke
 * allerede ligger i Supabase. Det dere laster opp på tavlen
 * overskrives aldri.
 *
 * Mangler SUPABASE_URL eller SUPABASE_SERVICE_KEY, hoppes steget over
 * uten å stoppe resten av jobben.
 */

import { readFile } from 'node:fs/promises';

const url = process.env.SUPABASE_URL;
const nokkel = process.env.SUPABASE_SERVICE_KEY;
const familie = process.env.FAMILIE_ID;
const repo = process.env.GITHUB_REPOSITORY;

if (!url || !nokkel || !familie) {
  console.log('Supabase-secrets mangler. Hopper over.');
  process.exit(0);
}

const hoder = {
  apikey: nokkel,
  Authorization: `Bearer ${nokkel}`,
  'Content-Type': 'application/json'
};

async function lagre(navn, innhold) {
  const svar = await fetch(`${url}/rest/v1/tavle_data?on_conflict=familie,navn`, {
    method: 'POST',
    headers: { ...hoder, Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ familie, navn, innhold, oppdatert: new Date().toISOString() })
  });
  if (!svar.ok) throw new Error(`${navn}: ${svar.status} ${await svar.text()}`);
  console.log(`Lagret ${navn}`);
}

// ── Robotens egne filer, hver kjøring ──
for (const navn of ['kalender', 'stengt', 'paaminnelser']) {
  try {
    const innhold = JSON.parse(await readFile(`data/${navn}.json`, 'utf8'));
    await lagre(navn, innhold);
  } catch (e) {
    if (e.code === 'ENOENT') console.log(`data/${navn}.json finnes ikke. Hopper over.`);
    else throw e;
  }
}

// ── Manuelle filer: bare hvis Supabase ikke har dem fra før ──
const finnes = await fetch(
  `${url}/rest/v1/tavle_data?familie=eq.${encodeURIComponent(familie)}&select=navn`,
  { headers: hoder });
const har = new Set(finnes.ok ? (await finnes.json()).map(r => r.navn) : []);

for (const navn of ['aks', 'lekser', 'manuelt', 'middager']) {
  if (har.has(navn) || !repo) continue;
  const svar = await fetch(`https://raw.githubusercontent.com/${repo}/data/${navn}.json`);
  if (!svar.ok) { console.log(`${navn}.json finnes ikke på data-branchen.`); continue; }
  await lagre(navn, await svar.json());
  console.log(`Flyttet ${navn} fra data-branchen.`);
}
