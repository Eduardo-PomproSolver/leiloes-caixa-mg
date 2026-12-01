// Modelo de avaliação dos imóveis da Caixa (MG). Roda igual no Node (GitHub Actions)
// e no navegador (botão "Atualizar base"), sem dependências.
//   lerCsvCaixa(bytes)            -> { data, rows }
//   atualizarHistorico(H, data, itens)
//   calcular({ data, itens, CID, BAI, MERC, VERIF, HIST, status }) -> { meta, prem, top, imoveis }

// ---------------- texto e números ----------------
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toUpperCase().replace(/[^A-Z0-9]/g, '');

const MINUSC = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'na', 'no', 'nas', 'nos', 'a', 'o', 'por', 'sob', 'com']);
const ROMANOS = /^(i{1,3}|iv|v|vi{1,3}|ix|x{1,3}|xi{1,3}|xiv|xv)$/i;
const ACENTOS = Object.fromEntries(('são joão josé antônio conceição esperança acácias paraíso itapoã ' +
  'nações estância américa caiçara glória ipê ipês três vitória lúcia luís inácio sebastião ' +
  'cristóvão felício júlio césar família brasília goiânia pará paraná amazônia ribeirão açude ' +
  'jatobá jacarandá sabiá araçá independência bálsamo mônica fátima inês teresópolis petrópolis ' +
  'cândida cândido álvaro mário márcio flávio sérgio otávio túlio bárbara gávea jóquei país ' +
  'dália hortência orquídeas orquídea gardênia camélia begônia magnólia acácia céu lírio lírios ' +
  'sapucaí colônia rodoviária ferroviária universitário universitária guará córrego várzea ' +
  'várzeas caetés república cidadão belém jerusalém nazaré chácara chácaras sítio sítios ' +
  'município cônego getúlio ônibus praça').split(/\s+/).filter(Boolean)
  .map((w) => [w.normalize('NFD').replace(/[̀-ͯ]/g, ''), w]));

// "JARDIM DAS ACACIAS II" -> "Jardim das Acácias II"
export function titulo(s) {
  return String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase().split(' ').map((w0, i) => {
    if (!w0) return w0;
    const w = w0.replace(/^([("'.\-]*)([a-z]+)(.*)$/, (m, p, core, suf) => p + (ACENTOS[core] ?? core) + suf);
    const bare = w.replace(/[^a-z0-9/]/gi, '');
    if (ROMANOS.test(bare)) return w.toUpperCase();
    if (/^(bh|mg|br|sn|s\/n|cep|iapi|cohab|jk|der)$/i.test(bare)) return w.toUpperCase();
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

// ---------------- leitura do CSV ----------------
// Latin-1, ';', título e data de geração nas primeiras linhas antes do cabeçalho.
export function lerCsvCaixa(buf) {
  const txt = new TextDecoder('latin1').decode(buf);
  const linhas = txt.split(/\r?\n/);
  let data = null;
  const iHead = linhas.findIndex((l) => /N.{1,2} do im[oó]vel/i.test(l));
  if (iHead < 0) throw new Error('Cabeçalho do CSV da Caixa não encontrado');
  for (const l of linhas.slice(0, iHead + 1)) {
    const m = l.match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (m) { data = `${m[3]}-${m[2]}-${m[1]}`; break; }
  }
  const head = linhas[iHead].split(';').map((s) => s.trim());
  const rows = [];
  for (const l of linhas.slice(iHead + 1)) {
    if (!l.trim()) continue;
    const cols = l.split(';').map((s) => s.trim());
    if (!/^\d{6,}$/.test(cols[0])) continue;
    const o = {};
    head.forEach((h, i) => { o[h] = cols[i] ?? ''; });
    rows.push(o);
  }
  return { data, head, rows };
}
export function pareceCsvCaixa(buf) {
  const ini = new TextDecoder('latin1').decode(buf.slice(0, 600));
  return /Lista de Im/i.test(ini) && ini.includes(';') && !/<html|<head|captcha/i.test(ini);
}

const rx = (pat, s) => { const m = String(s).match(pat); return m ? Number(m[1]) : 0; };
// Linhas do CSV -> itens brutos
export function itensDoCsv(rows) {
  const col = (o, chave) => { const k = Object.keys(o).find((k) => norm(k).includes(chave)); return k ? o[k] : ''; };
  return rows.map((o) => {
    const desc = col(o, 'DESCRICAO');
    return {
      id: col(o, 'NDOIMOVEL') || Object.values(o)[0],
      cidadeRaw: col(o, 'CIDADE'), bairroRaw: col(o, 'BAIRRO'), endRaw: col(o, 'ENDERECO'),
      p: num(col(o, 'PRECO')), a: num(col(o, 'VALORDEAVALIACAO')), d: num(col(o, 'DESCONTO')),
      fin: /^s/i.test(col(o, 'FINANCIAMENTO')), desc, tipo: desc.split(',')[0].trim() || 'Imóvel',
      modRaw: col(o, 'MODALIDADE'), link: col(o, 'LINK'),
      aTot: rx(/([\d.]+) de [aá]rea total/i, desc), aPriv: rx(/([\d.]+) de [aá]rea privativa/i, desc),
      aTer: rx(/([\d.]+) de [aá]rea do terreno/i, desc), q: rx(/(\d+) qto/i, desc),
      vg: /[1-9]\d* vaga/i.test(desc),
    };
  }).filter((x) => x.p && x.a);
}

// ---------------- premissas (todas do documento de método) ----------------
export const PREM = {
  itbi: 0.045,
  reforma: { Apto: 0.05, Casa: 0.08, Outros: 0.05, Terreno: 0 },
  debitos: { Apto: 0.04, Outros: 0.04, Casa: 0.02, Terreno: 0.02 }, sfiMult: 1.5,
  leiloeiro: 0.05, desocupacao: 0.03,
  giro: { Apto: 10, Casa: 12, Outros: 18, Terreno: 24 },
  carrego: 0.015,
  revenda: { Apto: 0.95, Casa: 0.95, Outros: 0.88, Terreno: 0.85 },
  corretagem: 0.06,
  pesos: { marg: 0.30, liq: 0.15, val: 0.15, bai: 0.125, prod: 0.125, mod: 0.10, m2: 0.05 },
  modNota: { VDO: 5, VO: 4, LIC: 3.3, SFI: 2 },
};
const sc = (x, a, b) => (Math.min(Math.max(x, a), b) - a) / (b - a) * 100;
const r2 = (x) => x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100;
const r0 = (x) => x == null || !Number.isFinite(x) ? null : Math.round(x);
const r4 = (x) => x == null || !Number.isFinite(x) ? null : Math.round(x * 10000) / 10000;

function modalidade(s) {
  const n = norm(s);
  if (n.includes('LEILAO')) return 'SFI';
  if (n.includes('VENDADIRETA')) return 'VDO';
  if (n.includes('VENDAONLINE')) return 'VO';
  return 'LIC';
}
function grupo(tipo) {
  const n = norm(tipo);
  if (n.startsWith('APARTAMENTO')) return 'Apto';
  if (n.startsWith('CASA') || n.startsWith('SOBRADO')) return 'Casa';
  if (n.startsWith('TERRENO') || n.startsWith('LOTE')) return 'Terreno';
  return 'Outros';
}
const ehNicho = (tipo) => /GLEBA|RURAL|GALPAO|PREDIO|FAZENDA|SITIO|CHACARA/.test(norm(tipo));
const ehAreaTerreno = (tipo) => /TERRENO|LOTE|GLEBA|RURAL|FAZENDA|SITIO/.test(norm(tipo));
const ehComercial = (tipo) => /LOJA|SALA|GALPAO|PREDIO|COMERCIAL/.test(norm(tipo));
const margem = (roi, raa) => 0.6 * sc(roi, -0.15, 0.6) + 0.4 * sc(raa, -0.15, 0.7);
const anual = (roi, m) => 1 + roi > 0 ? Math.pow(1 + roi, 12 / m) - 1 : -1;

// ---------------- histórico ----------------
export function atualizarHistorico(HIST, data, itens) {
  if (HIST.ultimaData && data && data < HIST.ultimaData) return;
  const vistos = new Set();
  for (const it of itens) {
    vistos.add(it.id);
    const h = HIST.imoveis[it.id] ?? (HIST.imoveis[it.id] = { ini: data, h: [] });
    h.ult = data;
    const last = h.h.at(-1);
    if (!last || Math.abs(last[1] - it.p) > 0.5) h.h.push([data, r2(it.p)]);
    delete h.saiu;
  }
  if (HIST.ultimaData && data !== HIST.ultimaData) {
    for (const [id, h] of Object.entries(HIST.imoveis)) {
      if (!vistos.has(id) && !h.saiu) {
        h.saiu = data;
        HIST.saidas.unshift({ id, data, c: h.c, b: h.b, p: h.h.at(-1)?.[1] });
      }
    }
  }
  for (const it of itens) { const h = HIST.imoveis[it.id]; h.c = titulo(it.cidadeRaw); h.b = titulo(it.bairroRaw); }
  const lim = new Date(Date.parse(data) - 90 * 864e5).toISOString().slice(0, 10);
  HIST.saidas = HIST.saidas.filter((s) => s.data >= lim).slice(0, 400);
  HIST.ultimaData = data;
}

// ---------------- cálculo completo ----------------
export function calcular({ data: dataLista, itens, CID = {}, BAI = {}, MERC = {}, VERIF = {}, HIST, status = null, processado = new Date().toISOString() }) {
  const porCidade = {};
  for (const it of itens) (porCidade[norm(it.cidadeRaw)] ??= []).push(it);
  const faltando = new Set();
  for (const it of itens) {
    const k = norm(it.cidadeRaw), ci = CID[k];
    if (!ci) faltando.add(it.cidadeRaw);
    it.ck = k;
    it.c = ci?.nome ?? titulo(it.cidadeRaw);
    it.b = titulo(it.bairroRaw);
    it.e = titulo(it.endRaw).replace(/\s*,\s*$/, '').replace(/,\s*,/g, ',');
    it.pop = ci?.pop ?? 10; it.cre = ci?.cre ?? 0; it.polo = ci?.polo ?? 1;
    it.est = porCidade[k].length;
    it.e100 = it.est / (it.pop / 100);
    it.porte = it.pop >= 300 ? 'A' : it.pop >= 100 ? 'B' : it.pop >= 40 ? 'C' : 'D';
    it.g = grupo(it.tipo);
    it.m = modalidade(it.modRaw);
    const ar = ehAreaTerreno(it.tipo) ? it.aTer : (it.aPriv || it.aTot || it.aTer);
    it.ar = ar > 0 ? ar : null;
    const v = VERIF[it.id];
    if (v?.p) it.p = v.p;
    if (v?.fin != null) it.fin = v.fin;
    it.pm2 = it.ar ? it.p / it.ar : null;
    it.lm2 = it.ar ? it.a / it.ar : null;
    it.d = it.a > 0 ? (1 - it.p / it.a) * 100 : it.d;
  }
  // régua de R$/m²: mediana do laudo/m² do grupo na cidade (>=5), senão do grupo no mesmo porte
  const regCid = {}, regPorte = {};
  for (const it of itens) if (it.lm2) {
    (regCid[it.ck + '|' + it.g] ??= []).push(it.lm2);
    (regPorte[it.porte + '|' + it.g] ??= []).push(it.lm2);
  }
  for (const it of itens) {
    const lc = regCid[it.ck + '|' + it.g];
    it.rg = lc && lc.length >= 5 ? median(lc) : median(regPorte[it.porte + '|' + it.g] ?? []);
    it.rgFonte = lc && lc.length >= 5 ? 'cidade' : 'porte';
  }

  const P = PREM.pesos;
  for (const it of itens) {
    const { p, a, g, m } = it;
    const sfi = m === 'SFI';
    it.gi = PREM.giro[g];
    it.ci = p * PREM.itbi;
    it.cr = a * PREM.reforma[g];
    it.cd = a * PREM.debitos[g] * (sfi ? PREM.sfiMult : 1);
    it.cl = sfi ? p * PREM.leiloeiro : 0;
    it.cs = (g === 'Casa' || g === 'Apto') ? a * PREM.desocupacao : 0;
    it.cc = a * PREM.carrego * it.gi / 12;
    it.ct = p + it.ci + it.cr + it.cd + it.cl + it.cs + it.cc;
    it.h = PREM.revenda[g];
    it.vl = a * it.h * (1 - PREM.corretagem);
    it.lu = it.vl - it.ct;
    it.roi = it.lu / it.ct;
    it.raa = anual(it.roi, it.gi);

    // nota do bairro
    const obj = (g === 'Apto' || g === 'Casa') && it.lm2 && it.rg ? Math.min(5, Math.max(1, 3 + 2 * Math.log2(it.lm2 / it.rg))) : 3;
    const tbRaw = BAI[norm(it.cidadeRaw)] ?? Object.entries(BAI).find(([k]) => norm(k) === norm(it.cidadeRaw))?.[1];
    const tb = tbRaw ? Object.fromEntries(Object.entries(tbRaw).map(([k, v]) => [k === '_default' ? '_default' : norm(k), v])) : null;
    let qual = tb ? (tb[norm(it.bairroRaw)] ?? tb._default ?? null) : null;
    if (qual == null && norm(it.bairroRaw) === 'CENTRO') qual = 3.5;
    it.nbai = qual != null ? 0.65 * qual + 0.35 * obj : obj;

    // nota do produto
    const pp = [];
    let np;
    if (ehNicho(it.tipo)) { np = 1; pp.push(['Nicho (rural, gleba, galpão ou prédio): fixo em 1', 0]); }
    else {
      np = { Apto: 3.5, Casa: 3.2, Terreno: 2, Outros: 1.5 }[g];
      pp.push([`Base ${g === 'Apto' ? 'apartamento' : g === 'Casa' ? 'casa' : g === 'Terreno' ? 'terreno' : 'comercial/outros'}`, np]);
      const add = (cond, v, t) => { if (cond) { np += v; pp.push([t, v]); } };
      add(it.q >= 2 && it.q <= 3, 0.6, '2 ou 3 quartos');
      add(it.vg, 0.5, 'Tem vaga');
      add(it.ar && it.ar < 35 && g !== 'Terreno', -0.5, 'Menos de 35 m²');
      add((g === 'Apto' || g === 'Casa') && a <= 350000, 0.4, 'Laudo até R$ 350 mil (MCMV na revenda)');
      add(g === 'Terreno' && it.ar && it.ar <= 600 && it.polo >= 4, 0.8, 'Terreno até 600 m² em cidade polo');
      add(a > 1e6 && it.pop < 300, -1, 'Laudo acima de R$ 1 mi em cidade < 300 mil hab.');
      np = Math.min(5, Math.max(1, np));
    }
    it.pp = pp.map(([t, v]) => [t, r2(v)]);
    it.nmod = PREM.modNota[m];

    const sMarg = margem(it.roi, it.raa);
    const sLiq = Math.max(0, 0.6 * sc(Math.log10(it.pop), Math.log10(8), Math.log10(800)) + 0.4 * sc(it.polo, 1, 5) - 0.15 * sc(it.e100, 5, 40));
    const sVal = 0.55 * sc(it.cre, -5, 40) + 0.45 * sc(it.polo, 1, 5);
    const sBai = sc(it.nbai, 1, 5);
    const sProd = sc(np, 1, 5);
    const sMod = sc(it.nmod, 2, 5);
    const sM2 = it.pm2 && it.rg ? sc(1 - it.pm2 / it.rg, -0.5, 0.6) : 50;
    it.s = [sMarg, sLiq, sVal, sBai, sProd, sMod, sM2];
    it.pen = VERIF[it.id]?.pen ?? 0;
    it.sc = P.marg * sMarg + P.liq * sLiq + P.val * sVal + P.bai * sBai + P.prod * sProd + P.mod * sMod + P.m2 * sM2 - it.pen;

    // mercado: pesquisa manual se houver; senão estimativa paramétrica
    const mk = MERC[it.id];
    let vp, vmin, vmax, ap, amin, amax, conf, estm;
    if (mk) { ({ vp, vmin, vmax, ap, amin, amax } = mk); conf = mk.conf ?? 'média'; estm = false; }
    else {
      const fv = it.pop >= 100 ? 0.90 : it.pop >= 40 ? 0.80 : 0.65;
      vp = a * fv * (g === 'Terreno' ? 0.85 : 1); vmin = vp * 0.85; vmax = vp * 1.12;
      const fa = g === 'Terreno' || /GLEBA|RURAL|FAZENDA|SITIO/.test(norm(it.tipo)) ? 0
        : (g === 'Outros' && ehComercial(it.tipo)) ? 0.006 : it.pop >= 100 ? 0.0055 : 0.0042;
      ap = a * fa; amin = ap * 0.85; amax = ap * 1.15; conf = 'estimativa'; estm = true;
    }
    const ctM = it.ct + (mk?.extraMes ?? 0) * it.gi;
    const luM = vp * (1 - PREM.corretagem) - ctM;
    const roiM = luM / ctM, raaM = anual(roiM, it.gi), rend = ap * 12 * 0.85 / ctM;
    const sMargM = margem(roiM, raaM);
    it.scm = it.sc - P.marg * sMarg + P.marg * sMargM;
    it.sMargM = sMargM;
    it.mk = { vp, vmin, vmax, ap, amin, amax, conf, est: estm, lu: luM, roi: roiM, raa: raaM, rend, lei: mk?.lei ?? null, comps: mk?.comps ?? [] };
    it.st = VERIF[it.id]?.st ?? 'Na lista';
    it.ob = VERIF[it.id]?.ob ?? '';
    it.sp = { pop: it.pop, polo: it.polo, e100: it.e100, cre: it.cre, nbai: it.nbai, qual, obj, nprod: np, nmod: it.nmod, pm2: it.pm2, rg: it.rg, rgf: it.rgFonte };
  }

  // cadastros duplicados: mesma cidade + endereço até a unidade + área + laudo
  const dupMap = {};
  for (const it of itens) {
    const mu = it.endRaw.match(/^(.*?\b(?:APTO|APT|AP|APARTAMENTO|CASA|UNIDADE|SALA|LOJA)\.?\s*\d+[A-Z]?)\b/i);
    const k = [it.ck, norm(mu ? mu[1] : it.endRaw), r0(it.ar ?? 0), r0(it.a)].join('|');
    (dupMap[k] ??= []).push(it);
  }
  for (const grp of Object.values(dupMap)) if (grp.length > 1) {
    grp.forEach((it, i) => { it.dup = grp.filter((o) => o !== it).map((o) => o.id); it.dupSec = i > 0; });
  }

  // alertas e veredito (calculado DEPOIS dos números)
  const brl = (v) => 'R$ ' + Math.round(v).toLocaleString('pt-BR');
  const pct = (v) => (v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + '%';
  const NOMES = ['margem', 'liquidez da cidade', 'valorização', 'bairro', 'produto', 'modalidade', 'preço por m²'];
  for (const it of itens) {
    const al = [];
    if (it.m === 'SFI') al.push(it.d > 0.5 ? 'Leilão SFI já abaixo do laudo (2º leilão): condomínio, IPTU e 5% de leiloeiro ficam com o comprador.' : 'Leilão SFI no 1º leilão: o lance mínimo é o laudo ou a dívida. Espere o 2º leilão (Lei 9.514, art. 27).');
    if (it.m === 'VO' || it.m === 'LIC') al.push('Disputa por lance: o preço final pode subir acima do mínimo.');
    if (it.g === 'Terreno') al.push('Terreno: giro lento (24 meses) e crédito com cota e prazo menores.');
    if (/RURAL|GLEBA|FAZENDA|SITIO/.test(norm(it.tipo))) al.push('Imóvel rural/gleba: nicho com poucos compradores; confira georreferenciamento e CCIR.');
    if (it.e100 > 25) al.push(`Muito estoque da Caixa na cidade (${it.est} imóveis, ${it.e100.toFixed(0)} por 100 mil hab.): concorrência na revenda.`);
    if (it.pop < 20) al.push('Cidade com menos de 20 mil habitantes: revenda lenta.');
    if (it.d >= 55) al.push('Desconto de 55% ou mais: costuma indicar ocupação, ação judicial ou laudo inflado. Leia o edital.');
    if (it.g === 'Casa' || it.g === 'Apto') al.push('Verifique se o imóvel está ocupado antes de dar lance.');
    if (it.dup) al.push(`Possível cadastro duplicado com ${it.dup.join(', ')}: confira qual código está ativo.`);
    if (it.mk.est) al.push('Venda e aluguel são estimativas paramétricas sobre o laudo, não pesquisa de anúncios.');
    if ((it.g === 'Terreno' || it.g === 'Outros') && it.fin) al.push('Terreno e comercial têm regras de crédito diferentes: a simulação é um teto otimista.');
    it.al = al;

    const { roi, rend, lu, vp } = it.mk;
    const sfi1 = it.m === 'SFI' && it.d <= 0.5;
    const morad = it.g === 'Apto' || it.g === 'Casa';
    let r, cls;
    if (sfi1) { r = 'Aguardar 2º leilão'; cls = 'cautela'; }
    else if (roi < 0) { if (rend >= 0.08 && morad) { r = 'Só para renda'; cls = 'renda'; } else { r = 'Evitar'; cls = 'evitar'; } }
    else if (it.scm >= 68 && roi >= 0.15) {
      cls = 'comprar';
      r = it.m === 'VDO' ? (it.fin ? 'Comprar' : 'Comprar (à vista)') : it.m === 'SFI' ? 'Comprar (dar lance no leilão)' : 'Comprar (dar lance)';
    }
    else if (it.scm >= 55 && roi >= 0.05) { r = 'Cautela'; cls = 'cautela'; }
    else if (rend >= 0.08 && morad) { r = 'Só para renda'; cls = 'renda'; }
    else if (roi >= 0) { r = 'Cautela'; cls = 'cautela'; }
    else { r = 'Evitar'; cls = 'evitar'; }
    if (it.dupSec) { r = 'Verificar cadastro'; cls = 'cautela'; }

    const idx = it.s.map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]);
    const forte = NOMES[idx[0][1]], fraco = NOMES[idx.at(-1)[1]];
    let mot = roi >= 0
      ? `Revendendo a ${brl(vp)} pelo mercado, sobram ${brl(lu)} (ROI ${pct(roi)} em ${it.gi} meses). Ponto forte: ${forte}; ponto fraco: ${fraco}.`
      : `Pelo mercado (${brl(vp)}) a revenda dá prejuízo de ${brl(-lu)}.` + (rend > 0 ? ` Aluguel rende ${pct(rend)} ao ano sobre o custo.` : '') + ` Ponto fraco: ${fraco}.`;
    if (MERC[it.id]?.ver) { r = MERC[it.id].ver; cls = MERC[it.id].cls ?? cls; mot = MERC[it.id].motivo ?? mot; }
    it.ver = { r, cls, mot };
  }

  // rankings
  const elegivel = (it) => !it.dupSec && it.st !== 'Saiu do portal' && it.st !== 'Excluído';
  const ord = (a, b) => b.scm - a.scm;
  const top = {
    fin: itens.filter((it) => elegivel(it) && it.fin && it.m !== 'SFI').sort(ord).slice(0, 15).map((it) => it.id),
    vista: itens.filter((it) => elegivel(it) && !it.fin && it.m !== 'SFI').sort(ord).slice(0, 15).map((it) => it.id),
    sfi: itens.filter((it) => elegivel(it) && it.m === 'SFI' && it.d > 0.5).sort(ord).slice(0, 12).map((it) => it.id),
  };

  // saída
  const diasDesde = (d) => d ? Math.round((Date.parse(dataLista) - Date.parse(d)) / 864e5) : null;
  const imoveis = itens.map((it) => {
    const h = HIST?.imoveis?.[it.id] ?? { ini: dataLista, h: [[dataLista, it.p]] };
    const hp = h.h;
    return {
      id: it.id, c: it.c, ck: it.ck, b: it.b, e: it.e, t: it.tipo, g: it.g, m: it.m, fin: it.fin,
      ar: r2(it.ar), q: it.q, vg: it.vg, p: r2(it.p), a: r2(it.a), d: r2(it.d), pm2: r0(it.pm2), lm2: r0(it.lm2), rg: r0(it.rg),
      ci: r0(it.ci), cr: r0(it.cr), cd: r0(it.cd), cl: r0(it.cl), cs: r0(it.cs), cc: r0(it.cc), ct: r0(it.ct), gi: it.gi, h: it.h,
      vl: r0(it.vl), lu: r0(it.lu), roi: r4(it.roi), raa: r4(it.raa),
      s: it.s.map(r2), sm: r2(it.sMargM), sp: Object.fromEntries(Object.entries(it.sp).map(([k, v]) => [k, typeof v === 'number' ? r2(v) : v])),
      pp: it.pp, pen: it.pen, sc: r2(it.sc), scm: r2(it.scm),
      pop: it.pop, cre: it.cre, polo: it.polo, est: it.est, e100: r2(it.e100),
      st: it.st, ob: it.ob, al: it.al,
      mk: Object.fromEntries(Object.entries(it.mk).map(([k, v]) => [k, typeof v === 'number' ? (Math.abs(v) < 5 ? r4(v) : r0(v)) : v])),
      ver: it.ver, dup: it.dup ?? null, dupSec: !!it.dupSec,
      ini: h.ini, dias: diasDesde(h.ini), hp, pant: hp.length > 1 ? hp.at(-2)[1] : null, lk: it.link, desc: it.desc,
    };
  });
  const primeiraLista = Object.values(HIST?.imoveis ?? {}).reduce((mn, h) => !mn || h.ini < mn ? h.ini : mn, null) ?? dataLista;
  const meta = {
    dataLista, processado,
    total: imoveis.length, cidades: new Set(imoveis.map((x) => x.ck)).size,
    fin: imoveis.filter((x) => x.fin).length,
    porMod: Object.fromEntries(['VDO', 'VO', 'LIC', 'SFI'].map((m) => [m, imoveis.filter((x) => x.m === m).length])),
    novos7: imoveis.filter((x) => x.dias != null && x.dias <= 7 && x.ini !== primeiraLista).length,
    reduzidos: imoveis.filter((x) => x.pant && x.p < x.pant - 0.5).length,
    saidas: (HIST?.saidas ?? []).slice(0, 60),
    primeiraLista,
    download: status ?? { ok: null, msg: 'Sem tentativa automática registrada' },
    pesquisa: Object.keys(MERC).length,
    semCidade: [...faltando],
  };
  return { meta, prem: PREM, top, imoveis };
}
