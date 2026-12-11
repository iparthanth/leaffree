// Exports the app taxonomy to JSON so the Python label maps can be checked
// against the real crop/disease ids. Usage: node scripts/export-taxonomy.mjs
import fs from 'node:fs';
import { buildTaxonomy } from '../src/taxonomy.js';

const { crops, classMap } = buildTaxonomy();
const out = {
  crops: crops.map((c) => ({
    id: c.id,
    name: c.name,
    diseases: c.diseases.map((d) => d.id),
  })),
  classes: [...classMap.keys()],
};
fs.mkdirSync('.eval', { recursive: true });
fs.writeFileSync('.eval/taxonomy.json', JSON.stringify(out, null, 1));
console.log(`${out.crops.length} crops, ${out.classes.length} classes -> .eval/taxonomy.json`);
