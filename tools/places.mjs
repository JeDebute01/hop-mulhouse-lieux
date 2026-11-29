// Convertit des données OpenStreetMap en la liste de lieux de l'appli Hop Mulhouse.
//   node tools/places.mjs entree.opl sortie.json AAAA-MM-JJ    (sortie d'osmium, voir maj.sh)
//   node tools/places.mjs export.json sortie.json              (export brut d'Overpass)
import fs from 'node:fs';

const BOX = [47.66, 7.07, 47.89, 7.57]; // sud, ouest, nord, est : la zone du réseau Soléa

const AMENITY = {
  toilets: ['wc', 'WC publics'], pharmacy: ['health', 'Pharmacie'], atm: ['cash', 'Distributeur'], bank: ['cash', 'Banque avec distributeur'],
  restaurant: ['eat', 'Restaurant'], fast_food: ['eat', 'Restauration rapide'], cafe: ['eat', 'Café'], bar: ['eat', 'Bar'], pub: ['eat', 'Pub'], ice_cream: ['eat', 'Glacier'],
};
const FOOD = { supermarket: 'Supermarché', convenience: 'Supérette', greengrocer: 'Primeur', butcher: 'Boucherie', frozen_food: 'Surgelés', seafood: 'Poissonnerie', cheese: 'Fromagerie', deli: 'Traiteur', general: 'Épicerie', farm: 'Vente à la ferme' };
const SHOP = {
  alcohol: 'Caviste', beauty: 'Institut de beauté', bicycle: 'Vélos', books: 'Librairie', car: 'Concession auto', car_repair: 'Garage auto',
  chemist: 'Droguerie', clothes: 'Vêtements', computer: 'Informatique', confectionery: 'Confiserie', cosmetics: 'Parfumerie et cosmétiques',
  department_store: 'Grand magasin', doityourself: 'Bricolage', dry_cleaning: 'Pressing', electronics: 'Électronique', florist: 'Fleuriste',
  furniture: 'Meubles', gift: 'Cadeaux', hairdresser: 'Coiffeur', hardware: 'Quincaillerie', jewelry: 'Bijouterie', kiosk: 'Kiosque', laundry: 'Laverie',
  mall: 'Centre commercial', mobile_phone: 'Téléphonie', newsagent: 'Presse', optician: 'Opticien', perfumery: 'Parfumerie', pet: 'Animalerie',
  second_hand: 'Occasion', shoes: 'Chaussures', sports: 'Articles de sport', tobacco: 'Tabac', toys: 'Jouets', travel_agency: 'Agence de voyages', variety_store: 'Bazar',
  car_parts: 'Pièces auto', gas: 'Bouteilles de gaz', kitchen: 'Cuisines', garden_centre: 'Jardinerie', interior_decoration: 'Décoration',
  funeral_directors: 'Pompes funèbres', wine: 'Caviste', motorcycle: 'Motos', stationery: 'Papeterie', tattoo: 'Tatouage', paint: 'Peinture',
  chocolate: 'Chocolaterie', hearing_aids: 'Audioprothésiste', outpost: 'Point de retrait', leather: 'Maroquinerie', pet_grooming: 'Toilettage',
  fabric: 'Tissus', 'e-cigarette': 'Cigarettes électroniques', craft: 'Loisirs créatifs', caravan: 'Camping-cars', baby_goods: 'Puériculture',
  antiques: 'Antiquités', sewing: 'Couture',
};

/** Horaires OpenStreetMap (« Mo-Sa 08:00-19:00; Su off ») en abrégé français. */
export function hoursText(h) {
  const days = { Mo: 'Lu', Tu: 'Ma', We: 'Me', Th: 'Je', Fr: 'Ve', Sa: 'Sa', Su: 'Di' };
  const months = { Jan: 'janv.', Feb: 'févr.', Mar: 'mars', Apr: 'avr.', May: 'mai', Jun: 'juin', Jul: 'juil.', Aug: 'août', Sep: 'sept.', Oct: 'oct.', Nov: 'nov.', Dec: 'déc.' };
  return String(h)
    .replace(/24\/7/g, '24 h/24, 7 j/7')
    .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su)\b/g, (d) => days[d])
    .replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, (m) => months[m])
    .replace(/\bPH\b/g, 'jours fériés').replace(/\b(off|closed)\b/g, 'fermé')
    .replace(/,(?=\p{L})/gu, ', ')
    .replace(/\s*;\s*/g, ' ; ');
}

function classify(tags) {
  // « convenience;gas » : la première valeur est l'activité principale.
  const shop = String(tags.shop || '').split(';')[0];
  if (shop && shop !== 'vacant' && shop !== 'no') {
    if (shop === 'bakery') return ['bakery', 'Boulangerie'];
    if (shop === 'pastry') return ['bakery', 'Pâtisserie'];
    if (FOOD[shop]) return ['food', FOOD[shop]];
    return ['shop', SHOP[shop] || 'Magasin'];
  }
  const a = AMENITY[tags.amenity];
  if (!a) return null;
  if (tags.amenity === 'bank' && tags.atm !== 'yes') return null;
  if (a[0] === 'wc' && (tags.access === 'private' || tags.access === 'no')) return null;
  return a;
}

/** Réponse Overpass → liste de lieux. */
export function parse(json) {
  if (!json || !Array.isArray(json.elements) || /error/i.test(json.remark || '')) throw new Error('réponse incomplète');
  const out = [];
  for (const e of json.elements) {
    const tags = e.tags || {}, c = classify(tags);
    const lat = Number(e.lat ?? e.center?.lat), lon = Number(e.lon ?? e.center?.lon);
    if (!c || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const extra = [];
    if (c[0] === 'wc') {
      if (tags.access === 'customers') extra.push('Réservés aux clients');
      if (tags.fee === 'no') extra.push('Gratuits'); else if (tags.fee === 'yes') extra.push('Payants');
    }
    if (tags.wheelchair === 'yes') extra.push('Accessible en fauteuil');
    const street = tags['addr:street'] ? `${tags['addr:housenumber'] || ''} ${tags['addr:street']}`.trim() : '';
    out.push({
      id: e.type + e.id, cat: c[0], kind: c[1], lat, lon, extra, street,
      name: String(tags.name || tags.brand || (c[0] === 'cash' ? tags.operator : '') || c[1]),
      hours: tags.opening_hours ? hoursText(tags.opening_hours) : '',
    });
  }
  return out;
}

/** Texte OPL : les caractères spéciaux sont écrits %code%. */
const unescapeOpl = (s) => s.replace(/%([0-9a-fA-F]+)%/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));

/** Sortie OPL d'osmium → éléments au format Overpass, les chemins et relations réduits à leur centre. */
function readOpl(text) {
  const nodes = new Map(), ways = new Map(), found = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    const [head, ...fields] = line.split(' ');
    const type = { n: 'node', w: 'way', r: 'relation' }[head[0]], id = head.slice(1);
    const get = (key) => fields.find((f) => f[0] === key)?.slice(1) || '';
    const tags = Object.fromEntries(get('T').split(',').filter(Boolean).map((t) => t.split('=').map(unescapeOpl)));
    if (type === 'node') {
      const x = get('x'), y = get('y');
      if (x === '' || y === '') continue;
      nodes.set(id, [Number(y), Number(x)]);
      found.push({ type, id, tags, points: () => [nodes.get(id)] });
    } else if (type === 'way') {
      const refs = get('N').split(',').filter(Boolean).map((r) => r.slice(1).split('x')[0]);
      ways.set(id, refs);
      found.push({ type, id, tags, points: () => refs.map((r) => nodes.get(r)) });
    } else if (type === 'relation') {
      const members = get('M').split(',').filter(Boolean).map((m) => m.split('@')[0]);
      found.push({ type, id, tags, points: () => members.flatMap((m) => (m[0] === 'n' ? [nodes.get(m.slice(1))] : m[0] === 'w' ? (ways.get(m.slice(1)) || []).map((r) => nodes.get(r)) : [])) });
    }
  }
  const middle = (values) => (Math.min(...values) + Math.max(...values)) / 2;
  const elements = [];
  for (const { type, id, tags, points } of found) {
    const known = points().filter(Boolean);
    if (!Object.keys(tags).length || !known.length) continue;
    elements.push({ type, id, tags, lat: middle(known.map((p) => p[0])), lon: middle(known.map((p) => p[1])) });
  }
  return { elements };
}

const [input, output, day] = process.argv.slice(2);
if (!input || !output) throw new Error('usage : node places.mjs entree sortie.json [AAAA-MM-JJ]');
const text = fs.readFileSync(input, 'utf8');
const source = input.endsWith('.opl') ? readOpl(text) : JSON.parse(text);
const date = day || String(source.osm3s?.timestamp_osm_base || '').slice(0, 10);
if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw new Error('date de l’extraction absente');
const [south, west, north, east] = BOX;
const list = parse(source).filter((p) => p.lat > south - 0.005 && p.lat < north + 0.005 && p.lon > west - 0.005 && p.lon < east + 0.005);
// Une extraction ratée ne doit jamais remplacer une bonne liste.
const before = fs.existsSync(output) ? JSON.parse(fs.readFileSync(output, 'utf8')).rows.length : 0;
if (list.length < 1500 || list.length < before * 0.7) throw new Error(`extraction trop petite : ${list.length} lieux (liste actuelle : ${before})`);
const round = (x) => Math.round(x * 1e6) / 1e6;
list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
const rows = list.map((p) => JSON.stringify([p.id, p.cat, p.kind, round(p.lat), round(p.lon), p.name, p.street, p.hours, p.extra.join('|')]));
// Un lieu par ligne : les changements d'une semaine à l'autre restent lisibles.
fs.writeFileSync(output, `{"date":"${date}","box":${JSON.stringify(BOX)},"rows":[\n${rows.join(',\n')}\n]}\n`);
const per = {};
for (const p of list) per[p.cat] = (per[p.cat] || 0) + 1;
console.log(date, list.length, 'lieux', per);
