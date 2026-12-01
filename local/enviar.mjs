// Roda no SEU computador (o portal da Caixa recusa servidores em nuvem, como o GitHub Actions).
// Baixa a lista de MG uma vez, confere se é mesmo o CSV e envia para entrada/ no repositório.
// O GitHub Actions processa o arquivo e publica o site em ~2 minutos.
// Requer Node 20+ e o GitHub CLI logado (gh auth login). Uso: node enviar.mjs
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'Eduardo-PomproSolver/leiloes-caixa-mg';
const CAMINHO = 'entrada/Lista_imoveis_MG.csv';
const URL = 'https://venda-imoveis.caixa.gov.br/listaweb/Lista_imoveis_MG.csv';
const LOG = join(dirname(fileURLToPath(import.meta.url)), 'enviar.log');
const log = (m) => { const l = `${new Date().toISOString()} ${m}`; console.log(l); try { appendFileSync(LOG, l + '\n'); } catch { /* sem log */ } };

function gh() {
  const cands = ['gh', join(process.env.LOCALAPPDATA || '', 'Microsoft/WinGet/Packages/GitHub.cli_Microsoft.Winget.Source_8wekyb3d8bbwe/bin/gh.exe'), 'C:/Program Files/GitHub CLI/gh.exe'];
  for (const c of cands) { try { execFileSync(c, ['--version'], { stdio: 'ignore' }); return c; } catch { /* tenta o próximo */ } }
  throw new Error('GitHub CLI (gh) não encontrado');
}

try {
  const r = await fetch(URL, { headers: { Accept: 'text/csv,*/*' }, signal: AbortSignal.timeout(90000) });
  const buf = new Uint8Array(await r.arrayBuffer());
  const ini = new TextDecoder('latin1').decode(buf.slice(0, 600));
  if (!r.ok || !/Lista de Im/i.test(ini) || /<html|captcha/i.test(ini)) {
    log(`Caixa não entregou o CSV (HTTP ${r.status}${/captcha/i.test(ini) ? ', CAPTCHA' : ''}). Nada enviado.`);
    process.exit(1);
  }
  const data = (ini.match(/(\d{2})\/(\d{2})\/(\d{4})/) || []).slice(1).reverse().join('-');
  const GH = gh();
  const token = execFileSync(GH, ['auth', 'token'], { encoding: 'utf8' }).trim();
  const api = `https://api.github.com/repos/${REPO}/contents/${CAMINHO}`;
  const H = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'leiloes-caixa-mg-local' };
  const atual = await fetch(api, { headers: H });
  const meta = atual.ok ? await atual.json() : null;
  const b64 = Buffer.from(buf).toString('base64');
  if (meta?.content && meta.content.replace(/\s/g, '') === b64) { log(`Lista de ${data} já está no repositório. Nada a fazer.`); process.exit(0); }
  const put = await fetch(api, {
    method: 'PUT', headers: H,
    body: JSON.stringify({ message: `Lista da Caixa de ${data} (envio automático do computador local)`, content: b64, sha: meta?.sha }),
  });
  if (!put.ok) throw new Error(`GitHub respondeu ${put.status}: ${(await put.text()).slice(0, 200)}`);
  log(`Lista de ${data} enviada (${buf.length} bytes). O site atualiza em ~2 minutos.`);
} catch (e) {
  log('Erro: ' + e.message);
  process.exit(1);
}
