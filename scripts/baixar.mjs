// Tenta baixar a lista de imóveis de MG direto do portal da Caixa.
// O portal usa um bloqueador de robôs (Radware Bot Manager) que costuma responder
// com uma página de CAPTCHA. Este script NÃO tenta contornar o bloqueio: faz uma
// requisição simples; se vier o CSV, salva em entrada/; se vier o CAPTCHA, registra
// o motivo em dados/status_download.json e mantém a base atual.
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { pareceCsvCaixa, lerCsvCaixa } from './util.mjs';

const URL = 'https://venda-imoveis.caixa.gov.br/listaweb/Lista_imoveis_MG.csv';
const agora = new Date().toISOString();
const status = { tentativa: agora, url: URL };
mkdirSync('dados', { recursive: true });
mkdirSync('entrada', { recursive: true });

try {
  const r = await fetch(URL, { headers: { 'Accept': 'text/csv,*/*' }, signal: AbortSignal.timeout(60000) });
  const buf = new Uint8Array(await r.arrayBuffer());
  if (r.ok && pareceCsvCaixa(buf)) {
    const { data, rows } = lerCsvCaixa(buf);
    const atual = existsSync('entrada/Lista_imoveis_MG.csv') ? lerCsvCaixa(readFileSync('entrada/Lista_imoveis_MG.csv')).data : null;
    if (!atual || data >= atual) writeFileSync('entrada/Lista_imoveis_MG.csv', buf);
    Object.assign(status, { ok: true, dataLista: data, linhas: rows.length, msg: `CSV baixado (lista de ${data}, ${rows.length} imóveis)` });
  } else {
    const ini = new TextDecoder('latin1').decode(buf.slice(0, 400));
    const captcha = /captcha|bot manager|radware/i.test(ini);
    Object.assign(status, {
      ok: false, http: r.status,
      msg: captcha ? 'Portal da Caixa respondeu com CAPTCHA (bloqueio de robôs); base mantida' : `Resposta inesperada (HTTP ${r.status}); base mantida`,
    });
  }
} catch (e) {
  Object.assign(status, { ok: false, msg: `Falha de rede: ${e.message}; base mantida` });
}
writeFileSync('dados/status_download.json', JSON.stringify(status, null, 2));
console.log(status.msg);
