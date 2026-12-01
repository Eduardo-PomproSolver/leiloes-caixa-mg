// Roda no SEU computador, pelo Agendador de Tarefas do Windows (a cada 15 minutos).
// 1) Se houver na pasta Downloads uma lista da Caixa mais nova que a do repositório
//    (Lista_imoveis_MG*.csv, baixada por você no navegador), envia para entrada/.
// 2) Senão, tenta UMA vez por dia baixar a lista direto do portal. Se a Caixa responder
//    com CAPTCHA ou bloqueio, não insiste nem tenta contornar: só registra no log.
// O envio dispara o GitHub Actions, que processa e publica o site em ~2 minutos.
// Requer Node 20+ e o GitHub CLI logado (gh auth login). Uso: node enviar.mjs
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const REPO = 'Eduardo-PomproSolver/leiloes-caixa-mg';
const CAMINHO = 'entrada/Lista_imoveis_MG.csv';
const URL = 'https://venda-imoveis.caixa.gov.br/listaweb/Lista_imoveis_MG.csv';
const AQUI = dirname(fileURLToPath(import.meta.url));
const LOG = join(AQUI, 'enviar.log'), ESTADO = join(AQUI, 'estado.json');
const DOWNLOADS = join(homedir(), 'Downloads');
const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const log = (m) => { const l = `${new Date().toISOString()} ${m}`; console.log(l); try { appendFileSync(LOG, l + '\n'); } catch { /* sem log */ } };

const ini = (buf) => new TextDecoder('latin1').decode(buf.slice(0, 600));
const ehLista = (buf) => /Lista de Im/i.test(ini(buf)) && ini(buf).includes(';') && !/<html|<head|captcha/i.test(ini(buf));
const dataLista = (buf) => { const m = ini(buf).match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };

function gh() {
  const cands = ['gh', join(process.env.LOCALAPPDATA || '', 'Microsoft/WinGet/Packages/GitHub.cli_Microsoft.Winget.Source_8wekyb3d8bbwe/bin/gh.exe'), 'C:/Program Files/GitHub CLI/gh.exe'];
  for (const c of cands) { try { execFileSync(c, ['--version'], { stdio: 'ignore' }); return c; } catch { /* tenta o próximo */ } }
  throw new Error('GitHub CLI (gh) não encontrado');
}

async function main() {
  const token = execFileSync(gh(), ['auth', 'token'], { encoding: 'utf8' }).trim();
  const api = `https://api.github.com/repos/${REPO}/contents/${CAMINHO}`;
  const H = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'leiloes-caixa-mg-local' };
  const r0 = await fetch(api, { headers: H });
  const meta = r0.ok ? await r0.json() : null;
  const dRepo = meta?.content ? dataLista(Buffer.from(meta.content, 'base64')) : null;

  const enviar = async (buf, origem) => {
    const d = dataLista(buf);
    const put = await fetch(api, {
      method: 'PUT', headers: H,
      body: JSON.stringify({ message: `Lista da Caixa de ${d} (${origem})`, content: Buffer.from(buf).toString('base64'), sha: meta?.sha }),
    });
    if (!put.ok) throw new Error(`GitHub respondeu ${put.status}: ${(await put.text()).slice(0, 200)}`);
    log(`Lista de ${d} enviada (${origem}). Repositório tinha ${dRepo}. O site atualiza em ~2 minutos.`);
  };

  // 1) lista baixada por você no navegador
  let melhor = null;
  if (existsSync(DOWNLOADS)) {
    for (const f of readdirSync(DOWNLOADS).filter((f) => /^Lista_imoveis_MG.*\.csv$/i.test(f))) {
      try {
        const p = join(DOWNLOADS, f), buf = new Uint8Array(readFileSync(p));
        const d = ehLista(buf) && dataLista(buf);
        if (d && (!melhor || d > melhor.d || (d === melhor.d && statSync(p).mtimeMs > melhor.t))) melhor = { d, buf, f, t: statSync(p).mtimeMs };
      } catch { /* arquivo ilegível */ }
    }
  }
  if (melhor && (!dRepo || melhor.d > dRepo)) return enviar(melhor.buf, `arquivo ${melhor.f} da pasta Downloads`);

  // 2) uma tentativa por dia direto no portal
  const est = existsSync(ESTADO) ? JSON.parse(readFileSync(ESTADO, 'utf8')) : {};
  if (est.tentativa === hoje) { log(`Repositório com a lista de ${dRepo}; download direto já tentado hoje. Nada a fazer.`); return; }
  writeFileSync(ESTADO, JSON.stringify({ ...est, tentativa: hoje }));
  const r = await fetch(URL, { headers: { Accept: 'text/csv,*/*' }, signal: AbortSignal.timeout(90000) });
  const buf = new Uint8Array(await r.arrayBuffer());
  if (!r.ok || !ehLista(buf)) {
    log(`Caixa não entregou o CSV (HTTP ${r.status}${/captcha/i.test(ini(buf)) ? ', CAPTCHA' : ''}). Repositório segue com a lista de ${dRepo}. Baixe no navegador para atualizar.`);
    return;
  }
  const d = dataLista(buf);
  if (dRepo && d <= dRepo) { log(`Portal ainda com a lista de ${d}, igual à do repositório. Nada a fazer.`); return; }
  return enviar(buf, 'download direto do computador local');
}

main().catch((e) => { log('Erro: ' + e.message); process.exit(1); });
