// Funções compartilhadas pelos scripts.
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toUpperCase().replace(/[^A-Z0-9]/g, '');

const MINUSC = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'na', 'no', 'nas', 'nos', 'a', 'o', 'por', 'sob', 'com']);
const ROMANOS = /^(i{1,3}|iv|v|vi{1,3}|ix|x{1,3}|xi{1,3}|xiv|xv)$/i;
const SIGLAS = new Set(['BH', 'MG', 'BR', 'SN', 'S/N', 'CEP', 'IAPI', 'COHAB', 'JK', 'DER', 'APTO', 'AP', 'LT', 'QD', 'BL']);

// Acentos das palavras mais comuns em nomes de bairros e ruas (a Caixa manda sem acento).
const ACENTOS = Object.fromEntries(('são joão josé antônio conceição esperança acácias paraíso itapoã ' +
  'nações estância américa caiçara glória ipê ipês três vitória lúcia luís luíz inácio sebastião ' +
  'cristóvão felício júlio césar vicência conjunto+ alvorada+ jardim+ família políticas ' +
  'brasília goiânia pará paraná amazônia ribeirão açude jatobá jacarandá sabiá araçá ' +
  'eldorado+ planalto+ recreio+ independência liberdade+ santa+ glórias bálsamo ' +
  'pôr pólo mônica fátima aparecida+ inês beatriz+ tereza+ teresópolis petrópolis ' +
  'esplanada+ granja+ cândida cândido álvaro mário márcio flávio sérgio otávio túlio ' +
  'bárbara benedito+ gávea jóquei país países régis rubéns dália violeta+ hortência ' +
  'orquídeas orquídea gardênia camélia begônia magnólia acácia bosque+ céu sol+ lírio lírios ' +
  'castanheiras+ palmeiras+ mangueiras+ figueiras+ paineiras+ eucaliptos+ sapucaí lagoa+ ' +
  'colônia rodoviária ferroviária industrial+ comercial+ residencial+ habitacional+ ' +
  'universitário universitária são-joão bandeirantes+ guaraní tupã itaú guará ' +
  'boa+ vista+ horizonte+ ponte+ cachoeira+ córrego várzea várzeas morada+ moradas+ ' +
  'caetés pampulha+ veneza+ república cidadão nossa+ senhora+ belém jerusalém nazaré ' +
  'chácara chácaras sítio sítios fazenda+ município cônego padre+ monsenhor+ marechal+ ' +
  'getúlio juscelino tancredo+ ônibus avenida+ rodovia+ travessa+ praça').split(/\s+/)
  .filter(w => w && !w.endsWith('+'))
  .map(w => [w.normalize('NFD').replace(/[̀-ͯ]/g, ''), w]));

// "JARDIM DAS ACACIAS II" -> "Jardim das Acácias II"
export function titulo(s) {
  return String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase().split(' ').map((w0, i) => {
    if (!w0) return w0;
    const w = w0.replace(/^([("'.\-]*)([a-z]+)(.*)$/, (m, p, core, suf) => p + (ACENTOS[core] ?? core) + suf);
    const bare = w.replace(/[^a-z0-9/]/gi, '');
    if (ROMANOS.test(bare)) return w.toUpperCase();
    if (SIGLAS.has(bare.toUpperCase()) && bare.length <= 5 && /^(bh|mg|br|sn|s\/n|cep|iapi|cohab|jk|der)$/i.test(bare)) return w.toUpperCase();
    if (i > 0 && MINUSC.has(w)) return w;
    return w.replace(/^([("'.\-]*)(\p{L})/u, (m, p, c) => p + c.toUpperCase())
      .replace(/([-/])(\p{L})/gu, (m, p, c) => p + c.toUpperCase());
  }).join(' ');
}

// Número no padrão brasileiro "1.234,56"; aceita também "41.91" (desconto vem assim).
export function num(x) {
  const s = String(x ?? '').trim();
  if (!s || s === 'nan') return null;
  const v = s.includes(',') ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s);
  return Number.isFinite(v) ? v : null;
}

export const median = (arr) => {
  const a = arr.filter(Number.isFinite).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

// Lê o CSV da Caixa (Latin-1, ';', título e data nas primeiras linhas).
export function lerCsvCaixa(buf) {
  const txt = new TextDecoder('latin1').decode(buf);
  const linhas = txt.split(/\r?\n/);
  let data = null;
  const iHead = linhas.findIndex(l => /N.{1,2} do im[oó]vel/i.test(l));
  if (iHead < 0) throw new Error('Cabeçalho do CSV da Caixa não encontrado');
  for (const l of linhas.slice(0, iHead + 1)) {
    const m = l.match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (m) { data = `${m[3]}-${m[2]}-${m[1]}`; break; }
  }
  const head = linhas[iHead].split(';').map(s => s.trim());
  const rows = [];
  for (const l of linhas.slice(iHead + 1)) {
    if (!l.trim()) continue;
    const cols = l.split(';').map(s => s.trim());
    if (!/^\d{6,}$/.test(cols[0])) continue;
    const o = {};
    head.forEach((h, i) => { o[h] = cols[i] ?? ''; });
    rows.push(o);
  }
  return { data, head, rows };
}

// Confere se o conteúdo baixado é mesmo o CSV (e não uma página de CAPTCHA).
export function pareceCsvCaixa(buf) {
  const ini = new TextDecoder('latin1').decode(buf.slice(0, 600));
  return /Lista de Im/i.test(ini) && ini.includes(';') && !/<html|<head|captcha/i.test(ini);
}
