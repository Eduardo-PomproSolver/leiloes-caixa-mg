// Lê o CSV da Caixa e grava site/data/imoveis.json (custos, margem, nota 0-100, mercado,
// veredito e rankings) e dados/historico.json (primeira aparição, mudanças de preço, saídas).
// O cálculo em si está em site/modelo.mjs, o mesmo usado pelo botão "Atualizar base" do site.
//
// Uso: node scripts/processar.mjs [csv1 csv2 ...]
//   Sem argumentos pega todos os .csv de entrada/ (qualquer nome), processa em ordem de data
//   e no fim deixa só o mais novo como entrada/Lista_imoveis_MG.csv. Com vários arquivos,
//   processa em ordem (útil para montar o histórico a partir de listas antigas).
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, renameSync, unlinkSync } from 'node:fs';
import { lerCsvCaixa, itensDoCsv, atualizarHistorico, calcular } from '../site/modelo.mjs';

const lerJson = (f, def) => existsSync(f) ? JSON.parse(readFileSync(f, 'utf8').replace(/^﻿/, '')) : def;
const CID = lerJson('dados/cidades_mg.json', { cidades: {} }).cidades;
const BAI = lerJson('dados/bairros.json', {});
const MERC = lerJson('dados/mercado.json', {});
const VERIF = lerJson('dados/verificacao.json', {});
const STATUS = lerJson('dados/status_download.json', null);
const HIST = lerJson('dados/historico.json', { ultimaData: null, imoveis: {}, saidas: [] });

const CANON = 'entrada/Lista_imoveis_MG.csv';
let arquivos = process.argv.slice(2);
const modoEntrada = !arquivos.length;
if (modoEntrada) {
  arquivos = readdirSync('entrada').filter((f) => /\.csv$/i.test(f)).map((f) => 'entrada/' + f)
    .map((f) => { try { return [f, lerCsvCaixa(readFileSync(f)).data]; } catch { console.log(`Ignorado (não é a lista da Caixa): ${f}`); return null; } })
    .filter(Boolean).sort((x, y) => x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0).map((x) => x[0]);
  if (!arquivos.length) throw new Error('Nenhum CSV da Caixa em entrada/');
}

let data, itens;
for (const f of arquivos) {
  const l = lerCsvCaixa(readFileSync(f));
  data = l.data; itens = itensDoCsv(l.rows);
  atualizarHistorico(HIST, data, itens);
  console.log(`${f}: lista de ${data}, ${itens.length} imóveis`);
}
const out = calcular({ data, itens, CID, BAI, MERC, VERIF, HIST, status: STATUS });
// dados auxiliares para o botão "Atualizar base" recalcular no navegador
out.aux = { cid: CID, bai: BAI, merc: MERC, verif: VERIF, saidas: HIST.saidas };

mkdirSync('site/data', { recursive: true });
writeFileSync('site/data/imoveis.json', JSON.stringify(out));
writeFileSync('dados/historico.json', JSON.stringify(HIST));
if (modoEntrada) {
  const novo = arquivos.at(-1);
  for (const f of arquivos.slice(0, -1)) if (f !== CANON) unlinkSync(f);
  if (novo !== CANON) { if (existsSync(CANON)) unlinkSync(CANON); renameSync(novo, CANON); }
}
const { meta, top } = out;
console.log(`OK: ${meta.total} imóveis, ${meta.cidades} cidades, lista de ${data}. Top fin ${top.fin.length}, à vista ${top.vista.length}, SFI ${top.sfi.length}.`);
if (meta.semCidade.length) console.log('Cidades sem dados do IBGE:', meta.semCidade.join(', '));
