/* Leilões Caixa MG: painel em JavaScript puro, gráficos em SVG feitos à mão.
   As abas são botões (não links #hash) para funcionar também dentro de iframes com sandbox.
   Os dados publicados vêm cifrados (data/imoveis.enc) e só abrem com a senha do painel. */
import { lerCsvCaixa, itensDoCsv, atualizarHistorico, calcular } from './modelo.mjs';

// ---------------- utilidades ----------------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const ok = (v) => v != null && Number.isFinite(v);
const brl = (v) => ok(v) ? 'R$ ' + nf0.format(Math.round(v)) : '—';
const brlK = (v) => {
  if (!ok(v)) return '—';
  const a = Math.abs(v), s = v < 0 ? '−' : '';
  if (a >= 1e6) return s + 'R$ ' + (a / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' mi';
  if (a >= 1e4) return s + 'R$ ' + nf0.format(a / 1e3) + ' mil';
  return s + 'R$ ' + nf0.format(a);
};
const pct = (v, d = 0) => ok(v) ? (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }) + '%' : '—';
const n1 = (v) => ok(v) ? v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '—';
const n0 = (v) => ok(v) ? nf0.format(v) : '—';
const dataBR = (iso) => iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—';
const media = (a) => { const b = a.filter(ok); return b.length ? b.reduce((s, x) => s + x, 0) / b.length : null; };
const mediana = (a) => { const b = a.filter(ok).sort((x, y) => x - y); if (!b.length) return null; const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const sc = (x, a, b) => (Math.min(Math.max(x, a), b) - a) / (b - a) * 100;
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sem armazenamento */ } };
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

const GRUPO = { Apto: 'Apartamento', Casa: 'Casa', Terreno: 'Terreno', Outros: 'Outros' };
const MODN = { VDO: 'Venda Direta Online', VO: 'Venda Online', LIC: 'Licitação Aberta', SFI: 'Leilão SFI' };
const MODS = ['VDO', 'VO', 'LIC', 'SFI'];
const VIC = { comprar: '▲', cautela: '●', renda: '◆', evitar: '▼' };
const CRIT = [
  ['Margem', 0.30], ['Liquidez da cidade', 0.15], ['Valorização', 0.15], ['Bairro', 0.125],
  ['Produto', 0.125], ['Modalidade', 0.10], ['Preço por m²', 0.05],
];
const notaCls = (v) => v >= 70 ? 'n-a' : v >= 55 ? 'n-b' : v >= 45 ? 'n-c' : 'n-d';
const notaH = (v) => `<span class="nota ${notaCls(v)}">${n1(v)}</span>`;
const verH = (ver) => `<span class="tag ${ver.cls}"><i aria-hidden="true">${VIC[ver.cls] ?? '●'}</i>${esc(ver.r)}</span>`;
const modH = (m) => `<span class="mod ${m}">${MODN[m]}</span>`;

// ---------------- estado ----------------
const FIN0 = { renda: 5500, taxa: 11.19, tr: 2.0, prazo: 420, sis: 'SAC', comp: 30, tarifa: 25, seg: 0.035 };
const F0 = { busca: '', cidade: '', grupo: '', mod: '', fin: '', preco: null, nota: 0, desc: 0, semSfi: false, novos: false, reduz: false, pesq: false };
const S = { D: null, I: [], by: {}, tab: 'geral', f: { ...F0 }, sort: {}, lim: 80, fin: { ...FIN0 }, gfin: null, aberto: null };
const ABAS = [
  ['geral', 'Visão geral'], ['fin', 'Top com financiamento'], ['vista', 'Top à vista'], ['simul', 'Financiamento'],
  ['sfi', 'Radar leilão SFI'], ['novid', 'Novidades'], ['cidades', 'Cidades'], ['base', 'Explorar base'], ['metodo', 'Método'],
];

// ---------------- financiamento SBPE (mesma conta do documento) ----------------
function fin(r, P0 = S.fin) {
  const im = Math.pow(1 + P0.taxa / 100, 1 / 12) - 1 + (P0.tr / 100) / 12;
  const n = P0.prazo, seg = P0.seg / 100, cotaPct = P0.sis === 'SAC' ? 0.8 : 0.7, cota = r.p * cotaPct;
  const pmt = im / (1 - Math.pow(1 + im, -n));
  const fac = P0.sis === 'SAC' ? (1 / n + im + seg) : (pmt + seg);
  const pmax = P0.renda * P0.comp / 100, pRenda = Math.max(0, (pmax - P0.tarifa) / fac);
  const P = Math.min(cota, pRenda), entrada = r.p - P;
  const parc1 = P > 0 ? P * fac + P0.tarifa : 0;
  const ult = P0.sis === 'SAC' ? P / n * (1 + im) + P0.tarifa : parc1;
  const juros = P0.sis === 'SAC' ? P * im * (n + 1) / 2 : P * pmt * n - P;
  const rendaNec = (cota * fac + P0.tarifa) / (P0.comp / 100);
  const custos = r.ci + r.cd + r.cl;
  return { P, entrada, entPct: entrada / r.p, parc1, ult, juros, rendaNec, custos, desemb: entrada + custos, limitada: pRenda < cota, cotaPct, fac, pmax, pRenda, sobra: (r.mk.ap || 0) * 0.85 - parc1 };
}

// ---------------- senha e carga ----------------
const KEY_LS = 'lcmg-chave';
const b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64e = (u) => btoa(String.fromCharCode(...new Uint8Array(u)));
let ENC = null;
async function chaveDaSenha(senha) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: b64d(ENC.salt), iterations: ENC.iter }, base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
}
async function abrirCom(chave) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(ENC.iv) }, chave, b64d(ENC.ct));
  const txt = await new Response(new Blob([pt]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return JSON.parse(txt);
}
const ssGet = (k) => { try { return sessionStorage.getItem(k); } catch { return null; } };
const ssSet = (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* sem armazenamento */ } };
const lsDel = (k) => { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch { /* sem armazenamento */ } };

async function carregar() {
  try {
    const r = await fetch('data/imoveis.enc', { cache: 'no-cache' });
    if (r.ok) {
      ENC = await r.json();
      const guardada = ssGet(KEY_LS) || lsGet(KEY_LS);
      if (guardada) {
        try {
          const k = await crypto.subtle.importKey('raw', b64d(guardada), { name: 'AES-GCM' }, true, ['decrypt']);
          return entrar(await abrirCom(k));
        } catch { lsDel(KEY_LS); }
      }
      mostrarTrava();
      return;
    }
    // sem arquivo cifrado (teste local): usa o JSON aberto
    const r2 = await fetch('data/imoveis.json', { cache: 'no-cache' });
    if (!r2.ok) throw new Error('HTTP ' + r2.status);
    entrar(await r2.json());
  } catch (e) {
    document.body.classList.remove('travado');
    $('#principal').innerHTML = `<div class="vazio">Não foi possível carregar a base (${esc(e.message)}). Tente recarregar a página.</div>`;
  }
}
function mostrarTrava() {
  document.body.classList.add('travado');
  const inp = $('#travaSenha');
  setTimeout(() => inp.focus(), 50);
  $('#verSenha').onclick = () => { inp.type = inp.type === 'password' ? 'text' : 'password'; inp.focus(); };
  $('#travaForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#travaBtn'), err = $('#travaErro'), card = $('#travaForm');
    btn.disabled = true; btn.textContent = 'Abrindo…'; err.textContent = '';
    try {
      const k = await chaveDaSenha(inp.value);
      const D = await abrirCom(k);
      const raw = b64e(await crypto.subtle.exportKey('raw', k));
      ssSet(KEY_LS, raw);
      if ($('#lembrar').checked) lsSet(KEY_LS, raw);
      inp.value = '';
      entrar(D);
    } catch {
      err.textContent = 'Senha incorreta. Tente de novo.';
      card.classList.remove('erro'); void card.offsetWidth; card.classList.add('erro');
      inp.select();
    } finally { btn.disabled = false; btn.textContent = 'Entrar'; }
  };
}

let ligado = false;
function entrar(D) {
  usarDados(D);
  document.body.classList.remove('travado');
  if (!ligado) { ligado = true; ligarFiltros(); ligarAtualizar(); const t = lsGet('lcmg-aba'); if (t && ABAS.some((a) => a[0] === t)) S.tab = t; }
  iniciar();
}
function usarDados(D) {
  S.D = D; S.I = D.imoveis; S.by = {};
  for (const x of S.I) {
    S.by[x.id] = x;
    x._q = norm([x.id, x.c, x.b, x.e, x.t].join(' '));
    x.novo = x.dias != null && x.dias <= 7 && x.ini !== D.meta.primeiraLista;
    x.reduz = x.hp && x.hp.length > 1 && x.p < x.hp[0][1] - 0.5;
    x.p0 = x.hp && x.hp.length ? x.hp[0][1] : x.p;
  }
}

// ---------------- atualizar base no navegador ----------------
function ligarAtualizar() {
  const modal = $('#modalAtt'), msg = $('#attMsg');
  const abrirM = () => {
    const m = S.D.meta;
    $('#attAtual').innerHTML = `O painel está com a lista da Caixa de <b>${dataBR(m.dataLista)}</b>${S.local ? ' (carregada neste navegador)' : `, publicada em ${dataBR(m.processado)}`}.`;
    msg.textContent = ''; msg.className = 'att-msg';
    modal.hidden = false; $('#attBaixar').focus();
  };
  const fecharM = () => { modal.hidden = true; };
  $('#btnAtt').addEventListener('click', abrirM);
  $('#attFechar').addEventListener('click', fecharM);
  modal.addEventListener('click', (e) => { if (e.target === modal) fecharM(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) fecharM(); });
  $('#attArquivo').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    msg.className = 'att-msg info'; msg.textContent = `Lendo ${f.name}…`;
    await new Promise((r) => setTimeout(r, 30));
    try {
      const buf = new Uint8Array(await f.arrayBuffer());
      const { data, rows } = lerCsvCaixa(buf);
      const atual = S.D.meta.dataLista;
      if (data && atual && data < atual) throw new Error(`este arquivo é a lista de ${dataBR(data)}, mais velha que a do painel (${dataBR(atual)})`);
      const itens = itensDoCsv(rows);
      if (!itens.length) throw new Error('nenhum imóvel encontrado no arquivo');
      const aux = S.D.aux || {};
      const HIST = { ultimaData: atual, imoveis: {}, saidas: [...(aux.saidas || S.D.meta.saidas || [])] };
      for (const x of S.I) HIST.imoveis[x.id] = { ini: x.ini, h: (x.hp || []).map((p) => [...p]), ult: atual, c: x.c, b: x.b };
      atualizarHistorico(HIST, data, itens);
      const out = calcular({ data, itens, CID: aux.cid || {}, BAI: aux.bai || {}, MERC: aux.merc || {}, VERIF: aux.verif || {}, HIST, status: { ok: true, msg: `Arquivo ${f.name} carregado no navegador` } });
      out.meta.primeiraLista = S.D.meta.primeiraLista || out.meta.primeiraLista;
      out.aux = { ...aux, saidas: HIST.saidas };
      S.local = true;
      usarDados(out); iniciar();
      const novos = out.imoveis.filter((x) => x.ini === data && data !== atual).length;
      msg.className = 'att-msg ok';
      msg.textContent = data === atual
        ? `Pronto: a lista de ${dataBR(data)} é a mesma que já estava no painel; ${n0(out.imoveis.length)} imóveis recalculados.`
        : `Pronto: lista de ${dataBR(data)} carregada, ${n0(out.imoveis.length)} imóveis, ${n0(novos)} novos desde ${dataBR(atual)}.`;
    } catch (err) {
      msg.className = 'att-msg erro';
      msg.textContent = 'Não deu para usar o arquivo: ' + err.message + '.';
    }
  });
}

function iniciar() {
  const m = S.D.meta;
  // a base está em dia quando a lista da Caixa tem até 2 dias em relação a hoje
  const idade = Math.round((Date.now() - Date.parse(m.dataLista + 'T12:00:00-03:00')) / 864e5);
  const emDia = idade <= 2;
  $('#datas').innerHTML = `
    <span class="chip-d">Lista da Caixa <b>${dataBR(m.dataLista)}</b></span>
    <span class="chip-d">Processado <b>${dataBR(m.processado)}</b></span>
    <span class="chip-d" title="Lista da Caixa de ${dataBR(m.dataLista)}"><i class="dot ${emDia ? '' : 'off'}"></i>${S.local ? 'Carregada neste navegador' : emDia ? 'Base em dia' : `Base de ${idade} dias atrás`}</span>`;
  // cidades no filtro
  const cont = {};
  for (const x of S.I) cont[x.ck] = cont[x.ck] || { c: x.c, n: 0 }, cont[x.ck].n++;
  $('#fCidade').innerHTML = '<option value="">Todas as cidades</option>' + Object.entries(cont)
    .sort((a, b) => a[1].c.localeCompare(b[1].c, 'pt-BR')).map(([k, v]) => `<option value="${k}">${esc(v.c)} (${v.n})</option>`).join('');
  if (S.f.cidade && !cont[S.f.cidade]) S.f.cidade = '';
  $('#fCidade').value = S.f.cidade;
  desenharAbas();
  render();
}

// ---------------- filtros ----------------
function passa(x, f = S.f) {
  if (f.busca && !x._q.includes(norm(f.busca))) return false;
  if (f.cidade && x.ck !== f.cidade) return false;
  if (f.grupo && x.g !== f.grupo) return false;
  if (f.mod && x.m !== f.mod) return false;
  if (f.fin === '1' && !x.fin) return false;
  if (f.fin === '0' && x.fin) return false;
  if (f.preco && x.p > f.preco) return false;
  if (f.nota && x.scm < f.nota) return false;
  if (f.desc && x.d < f.desc) return false;
  if (f.semSfi && x.m === 'SFI' && x.d <= 0.5) return false;
  if (f.novos && !x.novo) return false;
  if (f.reduz && !x.reduz) return false;
  if (f.pesq && x.mk.est) return false;
  return true;
}
const filtrados = () => S.I.filter((x) => passa(x));

function ligarFiltros() {
  const upd = () => { S.lim = 80; render(); };
  let tm;
  $('#fBusca').addEventListener('input', (e) => { clearTimeout(tm); tm = setTimeout(() => { S.f.busca = e.target.value.trim(); upd(); }, 180); });
  $('#fCidade').addEventListener('change', (e) => { S.f.cidade = e.target.value; upd(); });
  $('#fGrupo').addEventListener('change', (e) => { S.f.grupo = e.target.value; upd(); });
  $('#fMod').addEventListener('change', (e) => { S.f.mod = e.target.value; upd(); });
  $('#fPreco').addEventListener('input', (e) => { clearTimeout(tm); tm = setTimeout(() => { S.f.preco = Number(e.target.value) || null; upd(); }, 250); });
  $('#fNota').addEventListener('input', (e) => { S.f.nota = Number(e.target.value); $('#vNota').textContent = e.target.value; upd(); });
  $('#fDesc').addEventListener('input', (e) => { S.f.desc = Number(e.target.value); $('#vDesc').textContent = e.target.value + '%'; upd(); });
  for (const [id, k] of [['fSemSfi', 'semSfi'], ['fNovos', 'novos'], ['fReduz', 'reduz'], ['fPesq', 'pesq']]) {
    $('#' + id).addEventListener('change', (e) => { S.f[k] = e.target.checked; upd(); });
  }
  $('#fFin').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    $$('#fFin button').forEach((x) => x.classList.toggle('on', x === b));
    S.f.fin = b.dataset.v; upd();
  });
  $('#limpar').addEventListener('click', limparFiltros);
  $('#abrirFiltros').addEventListener('click', () => { $('#filtros').classList.add('on'); $('#veu').classList.add('on'); });
  $('#fecharFiltros').addEventListener('click', fecharTudo);
  $('#veu').addEventListener('click', fecharTudo);
  $('#fecharGaveta').addEventListener('click', fecharTudo);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharTudo(); });
}
function limparFiltros() {
  S.f = { ...F0 };
  $('#fBusca').value = ''; $('#fCidade').value = ''; $('#fGrupo').value = ''; $('#fMod').value = ''; $('#fPreco').value = '';
  $('#fNota').value = 0; $('#vNota').textContent = '0'; $('#fDesc').value = 0; $('#vDesc').textContent = '0%';
  ['fSemSfi', 'fNovos', 'fReduz', 'fPesq'].forEach((id) => { $('#' + id).checked = false; });
  $$('#fFin button').forEach((x) => x.classList.toggle('on', x.dataset.v === ''));
  S.lim = 80; render();
}
function filtrarCidade(ck) {
  S.f.cidade = ck; $('#fCidade').value = ck; irPara('base');
}

// ---------------- abas ----------------
function desenharAbas() {
  const t = S.D.top;
  const cnt = { fin: t.fin.length, vista: t.vista.length, sfi: t.sfi.length, novid: S.I.filter((x) => x.novo).length };
  $('#abas').innerHTML = ABAS.map(([k, n]) => `<button type="button" class="aba ${S.tab === k ? 'on' : ''}" data-aba="${k}">${n}${cnt[k] ? `<span class="cnt">${cnt[k]}</span>` : ''}</button>`).join('');
  $('#abas').onclick = (e) => { const b = e.target.closest('[data-aba]'); if (b) irPara(b.dataset.aba); };
}
function irPara(tab) {
  S.tab = tab; lsSet('lcmg-aba', tab); S.lim = 80;
  $$('#abas .aba').forEach((b) => b.classList.toggle('on', b.dataset.aba === tab));
  const b = $(`#abas [data-aba="${tab}"]`); if (b) b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ---------------- render ----------------
const VIEWS = {};
function render() {
  const lst = filtrados();
  $('#nFiltro').innerHTML = `<b>${n0(lst.length)}</b> de ${n0(S.I.length)} imóveis no filtro` + (['geral', 'base', 'cidades'].includes(S.tab) ? '' : '<br><small>Os filtros valem para Visão geral, Cidades e Explorar base.</small>');
  const el = $('#principal');
  el.innerHTML = VIEWS[S.tab](lst);
  desenharGraficos(el, lst);
}
let rzT;
window.addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(() => S.D && desenharGraficos($('#principal'), filtrados()), 150); });

document.addEventListener('click', (e) => {
  const th = e.target.closest('th[data-sort]');
  if (th) {
    const tb = th.dataset.tb, k = th.dataset.sort, cur = S.sort[tb];
    S.sort[tb] = cur && cur.k === k ? { k, dir: -cur.dir } : { k, dir: th.dataset.dir === 'asc' ? 1 : -1 };
    render(); return;
  }
  const ci = e.target.closest('[data-cidade]');
  if (ci) { e.preventDefault(); filtrarCidade(ci.dataset.cidade); return; }
  const im = e.target.closest('[data-id]');
  if (im && !e.target.closest('a')) { abrir(im.dataset.id); return; }
  if (e.target.closest('[data-limpar]')) { limparFiltros(); return; }
  const mais = e.target.closest('[data-mais]');
  if (mais) { S.lim += 120; render(); return; }
  const ir = e.target.closest('[data-ir]');
  if (ir) { irPara(ir.dataset.ir); }
});
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.rk[data-id], tr[data-id]')) { e.preventDefault(); abrir(e.target.dataset.id); }
});

// ---------------- tooltip ----------------
const tip = $('#tip');
document.addEventListener('pointerover', (e) => {
  const t = e.target.closest('[data-tip]');
  if (!t) return;
  tip.innerHTML = t.getAttribute('data-tip'); tip.classList.add('on'); moverTip(e);
});
document.addEventListener('pointermove', (e) => { if (tip.classList.contains('on')) moverTip(e); });
document.addEventListener('pointerout', (e) => { if (e.target.closest('[data-tip]') && !e.relatedTarget?.closest?.('[data-tip]')) tip.classList.remove('on'); });
function moverTip(e) {
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let x = e.clientX + 14, y = e.clientY + 14;
  if (x + w > innerWidth - 8) x = e.clientX - w - 14;
  if (y + h > innerHeight - 8) y = e.clientY - h - 14;
  tip.style.left = Math.max(8, x) + 'px'; tip.style.top = Math.max(8, y) + 'px';
}
const tipImovel = (x, extra = '') => esc(`<b>${esc(x.c)} · ${esc(x.b)}</b><br>${esc(GRUPO[x.g])} · ${MODN[x.m]}<br>Preço ${brl(x.p)} · desconto ${n1(x.d)}%<br>Nota de mercado <b>${n1(x.scm)}</b>${extra}`);

// ---------------- helpers de layout ----------------
function kpi(k, v, s = '', cls = '') { return `<div class="kpi ${cls}"><div class="k">${k}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`; }
function titulo(h, p, acoes = '') { return `<div class="secao-tit"><div><h2>${h}</h2>${p ? `<p>${p}</p>` : ''}</div>${acoes ? `<div class="acoes">${acoes}</div>` : ''}</div>`; }
function linhaImovel(x) { return `${esc(GRUPO[x.g] === x.t ? x.t : x.t)}${x.ar ? ' · ' + n0(x.ar) + ' m²' : ''}${x.q ? ' · ' + x.q + ' qto' + (x.q > 1 ? 's' : '') : ''}${x.vg ? ' · vaga' : ''}`; }

function tabela(tb, cols, rows, opts = {}) {
  const st = S.sort[tb] || opts.def || { k: cols.find((c) => c.k)?.k, dir: -1 };
  const c = cols.find((c) => c.k === st.k);
  if (c) {
    const g = c.v || ((x) => x[c.k]);
    rows = [...rows].sort((a, b) => { const va = g(a), vb = g(b); if (va == null) return 1; if (vb == null) return -1; return (typeof va === 'string' ? va.localeCompare(vb, 'pt-BR') : va - vb) * st.dir; });
  }
  const lim = opts.lim ?? rows.length;
  const head = cols.map((c) => `<th class="${c.n ? 'n' : ''} ${c.k ? 'ord' : ''} ${st.k === c.k ? (st.dir > 0 ? 'asc' : 'desc') : ''}" ${c.k ? `data-sort="${c.k}" data-tb="${tb}" data-dir="${c.asc ? 'asc' : 'desc'}"` : ''} scope="col">${c.h}</th>`).join('');
  const body = rows.slice(0, lim).map((x) => `<tr class="${opts.click === false ? '' : 'cl'}" ${opts.click === false ? '' : `data-id="${x.id}" tabindex="0"`}>${cols.map((c) => `<td class="${c.n ? 'n' : ''}">${c.f(x)}</td>`).join('')}</tr>`).join('');
  return `<div class="tabela-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${cols.length}" style="text-align:center;color:var(--muted);padding:30px">Nenhum imóvel com esses filtros.</td></tr>`}</tbody></table></div>`
    + (rows.length > lim ? `<div class="mais"><button type="button" class="btn sec" data-mais>Mostrar mais (${n0(rows.length - lim)} restantes)</button></div>` : '');
}

// ---------------- Visão geral ----------------
VIEWS.geral = (L) => {
  const m = S.D.meta;
  if (!L.length) return titulo('Visão geral') + '<div class="vazio">Nenhum imóvel com esses filtros. <button type="button" class="link" data-limpar>Limpar filtros</button></div>';
  const nFin = L.filter((x) => x.fin).length;
  const comprar = L.filter((x) => x.ver.cls === 'comprar');
  const best = [...L].sort((a, b) => b.scm - a.scm)[0];
  const topFin = S.D.top.fin.map((id) => S.by[id]).filter(Boolean);
  const entr = topFin.map((x) => fin(x).entrada);
  const descM = media(L.map((x) => x.d));
  const comDesc = L.filter((x) => x.d > 0.5);
  const lucM = mediana(L.map((x) => x.mk.roi));
  const novos = L.filter((x) => x.novo).length;
  const top10 = [...L].sort((a, b) => b.scm - a.scm).slice(0, 10);
  const sfi = L.filter((x) => x.m === 'SFI').length;
  const intro = `<div class="hero"><h2>${n0(L.length)} imóveis da Caixa em ${n0(new Set(L.map((x) => x.ck)).size)} cidades de Minas, ${n0(comprar.length)} com veredito <b>Comprar</b>.</h2>
    <p>Lista de ${dataBR(m.dataLista)}. ${n0(nFin)} aceitam financiamento (${pct(nFin / L.length)}) e ${n0(sfi)} estão em leilão SFI${sfi ? `, a maioria ainda no 1º leilão pelo valor do laudo` : ''}.
    A melhor nota de mercado é <b>${n1(best.scm)}</b>, em ${esc(best.c)} · ${esc(best.b)} (${esc(best.t.toLowerCase())} por ${brlK(best.p)}).
    O ROI mediano revendendo pelo mercado é de <b>${pct(lucM)}</b>${novos ? `, e ${n0(novos)} imóveis entraram na lista nos últimos 7 dias` : ''}.</p></div>`;
  return intro + `
  <div class="kpis">
    ${kpi('Imóveis no filtro', n0(L.length), `${n0(new Set(L.map((x) => x.ck)).size)} cidades`)}
    ${kpi('Aceitam financiamento', n0(nFin), pct(nFin / L.length) + ' do filtro')}
    ${kpi('Desconto médio', n1(descM) + '%', `${n0(comDesc.length)} abaixo do laudo`, 'l')}
    ${kpi('Veredito Comprar', n0(comprar.length), `${n0(L.filter((x) => x.ver.cls === 'cautela').length)} em cautela`)}
    ${kpi('Entrada do top financiável', brlK(mediana(entr)), `mediana · média ${brlK(media(entr))}`, 'l')}
    ${kpi('Melhor nota de mercado', n1(best.scm), `${esc(best.c)} · ${esc(best.b)}`)}
  </div>
  <div class="grid g2">
    <div class="card"><h3>Desconto × nota de mercado</h3><p class="dsc">Cada ponto é um imóvel; forma e cor indicam a modalidade. Desconto negativo = preço acima do laudo (leilão SFI pela dívida); abaixo de −50% fica na borda. Clique para abrir.</p>
      <div class="legenda">${MODS.map((k) => `<span>${forma(k, 12)}${MODN[k]}</span>`).join('')}</div>
      <div data-chart="dispersao"></div></div>
    <div class="card"><h3>Distribuição da nota de mercado</h3><p class="dsc">Quantos imóveis em cada faixa de 5 pontos. Em laranja, nota 70 ou mais.</p><div data-chart="hist"></div></div>
    <div class="card"><h3>Nota média por cidade</h3><p class="dsc">As 12 cidades com mais imóveis no filtro. Clique numa barra para filtrar a cidade.</p><div data-chart="cidades"></div></div>
    <div class="card"><h3>Imóveis por modalidade</h3><p class="dsc">Quantidade e desconto médio sobre o laudo.</p><div data-chart="mod"></div></div>
  </div>
  <div class="card" style="margin-top:18px"><h3>10 melhores do filtro</h3><p class="dsc">Ordenados pela nota de mercado. Clique numa linha para ver o detalhe.</p>
    ${tabela('top10', colsBase().slice(0, 9), top10, { def: { k: 'scm', dir: -1 } })}</div>`;
};

// ---------------- rankings ----------------
function cartao(x, i, modo) {
  const f = x.fin ? fin(x) : null;
  const dif = x.scm - x.sc;
  const ent = modo === 'fin'
    ? `<div class="met"><div class="k">Entrada</div><div class="v">${brlK(f.entrada)}</div><div class="s">${pct(f.entPct)} · 1ª parcela ${brl(f.parc1)}</div></div>`
    : `<div class="met"><div class="k">Capital total</div><div class="v">${brlK(x.ct)}</div><div class="s">preço + custos</div></div>`;
  return `<article class="rk" data-id="${x.id}" tabindex="0" aria-label="${esc(x.c + ' ' + x.b)}">
    <div class="rk-cab"><div class="rk-pos">${i + 1}</div>
      <div class="rk-tit"><h4>${esc(x.c)} · ${esc(x.b)}</h4><p>${linhaImovel(x)}</p>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${modH(x.m)}${x.novo ? '<span class="tag novo">Novo</span>' : ''}${x.reduz ? `<span class="tag novo">Preço caiu ${pct(1 - x.p / x.p0)}</span>` : ''}</div></div>
      <div class="rk-nota">${notaH(x.scm)}<small>laudo ${n1(x.sc)} (${dif >= 0 ? '+' : '−'}${n1(Math.abs(dif))})</small></div></div>
    <div class="rk-met">
      <div class="met"><div class="k">Preço</div><div class="v">${brlK(x.p)}</div><div class="s">${n1(x.d)}% abaixo do laudo</div></div>
      <div class="met"><div class="k">Venda provável</div><div class="v">${brlK(x.mk.vp)}</div><div class="s">laudo ${brlK(x.a)}${x.mk.est ? ' · est.' : ''}</div></div>
      <div class="met"><div class="k">Lucro mercado</div><div class="v">${brlK(x.mk.lu)}</div><div class="s">ROI ${pct(x.mk.roi)} · laudo ${pct(x.roi)}</div></div>
      <div class="met"><div class="k">Aluguel</div><div class="v">${x.mk.ap ? brlK(x.mk.ap) : '—'}</div><div class="s">${x.mk.ap ? 'rende ' + pct(x.mk.rend, 1) + ' a.a.' : 'sem aluguel'}</div></div>
      ${ent}
      <div class="met"><div class="k">Giro</div><div class="v">${x.gi} meses</div><div class="s">ROI a.a. ${pct(x.mk.raa)}</div></div>
    </div>
    <div class="rk-ver">${verH(x.ver)}<span>${esc(x.ver.mot)}</span></div>
  </article>`;
}
function rankingView(ids, modo, h, p, aviso = '') {
  const L = ids.map((id) => S.by[id]).filter(Boolean);
  return titulo(h, p) + aviso + (L.length ? `<div class="ranking">${L.map((x, i) => cartao(x, i, modo)).join('')}</div>` : '<div class="vazio">Nenhum imóvel atende aos critérios desta lista na lista atual da Caixa.</div>');
}
VIEWS.fin = () => rankingView(S.D.top.fin, 'fin', 'Top com financiamento',
  `Aceitam financiamento, fora do leilão SFI, sem cadastro duplicado, ordenados pela nota de mercado. A entrada usa a renda de ${brl(S.fin.renda)} (${S.fin.sis}, ${S.fin.prazo} meses); mude na aba Financiamento.`);
VIEWS.vista = () => rankingView(S.D.top.vista, 'vista', 'Top à vista',
  'Não aceitam financiamento (muitos aceitam FGTS), fora do leilão SFI, ordenados pela nota de mercado. No lugar da entrada aparece o capital total: preço mais ITBI, cartório, reforma, débitos, desocupação e carrego.');
VIEWS.sfi = () => rankingView(S.D.top.sfi, 'vista', 'Radar leilão SFI',
  'Imóveis em leilão SFI com preço já abaixo do laudo (2º leilão), ordenados pela nota de mercado.',
  `<div class="aviso"><span class="ic">⚖</span><div><b>Regras do leilão SFI.</b> No 1º leilão o lance mínimo é o valor do laudo; só no 2º leilão vale a dívida ou metade do laudo (Lei 9.514/1997, art. 27, com a redação da Lei 14.711/2023). Condomínio, IPTU atrasados e 5% de comissão do leiloeiro ficam com o comprador. Hoje há ${n0(S.I.filter((x) => x.m === 'SFI').length)} imóveis em leilão SFI, ${n0(S.I.filter((x) => x.m === 'SFI' && x.d > 0.5).length)} já abaixo do laudo.</div></div>`);

// ---------------- Financiamento ----------------
VIEWS.simul = () => {
  const P0 = S.fin;
  const L = S.I.filter((x) => x.fin && !x.dupSec);
  const R = L.map((x) => ({ x, f: fin(x) }));
  const imF = Math.pow(1 + P0.taxa / 100, 1 / 12) - 1 + (P0.tr / 100) / 12;
  const f0 = fin({ p: 1, ci: 0, cd: 0, cl: 0, mk: {} });
  const fmax = f0.pRenda;
  const limEnt = fmax / f0.cotaPct;
  const cabem = R.filter((r) => !r.f.limitada).length;
  const M = (k) => [media(R.map((r) => r.f[k])), mediana(R.map((r) => r.f[k]))];
  const [eM, eMd] = M('entrada'), [dM, dMd] = M('desemb'), [pM, pMd] = M('parc1'), [rM, rMd] = M('rendaNec');
  const inp = (k, lab, attrs) => `<label>${lab}<input class="inp" data-fin="${k}" value="${P0[k]}" ${attrs}></label>`;
  const cols = [
    { h: 'Imóvel', k: 'c', asc: true, v: (r) => r.x.c, f: (r) => `<b>${esc(r.x.c)}</b><span class="sub">${esc(r.x.b)} · ${esc(r.x.t)}</span>` },
    { h: 'Nota merc.', k: 'scm', n: 1, v: (r) => r.x.scm, f: (r) => notaH(r.x.scm) },
    { h: 'Preço', k: 'p', n: 1, v: (r) => r.x.p, f: (r) => brl(r.x.p) },
    { h: 'Financiado', k: 'P', n: 1, v: (r) => r.f.P, f: (r) => brl(r.f.P) },
    { h: 'Entrada', k: 'entrada', n: 1, v: (r) => r.f.entrada, f: (r) => `${brl(r.f.entrada)}<span class="sub">${pct(r.f.entPct)}${r.f.limitada ? ' · renda limita' : ''}</span>` },
    { h: 'Custos', k: 'custos', n: 1, v: (r) => r.f.custos, f: (r) => brl(r.f.custos) },
    { h: 'Desembolso', k: 'desemb', n: 1, v: (r) => r.f.desemb, f: (r) => brl(r.f.desemb) },
    { h: '1ª parcela', k: 'parc1', n: 1, v: (r) => r.f.parc1, f: (r) => brl(r.f.parc1) },
    { h: 'Renda necessária', k: 'rendaNec', n: 1, v: (r) => r.f.rendaNec, f: (r) => brl(r.f.rendaNec) },
    { h: 'Aluguel − parcela', k: 'sobra', n: 1, v: (r) => r.f.sobra, f: (r) => `<span style="color:${r.f.sobra >= 0 ? 'var(--ok)' : 'var(--bad)'}">${brl(r.f.sobra)}</span>` },
  ];
  const rows = R.map((r) => ({ ...r, id: r.x.id }));
  return titulo('Financiamento', 'Simulação pela linha SBPE da Caixa, a única aceita nos imóveis retomados. Mude os parâmetros e todo o painel recalcula (tops e detalhe dos imóveis).') + `
  <div class="card" style="margin-bottom:18px"><h3>Parâmetros</h3><p class="dsc">Cota máxima de 80% no SAC e 70% no Price. Seguro MIP/DFI estimado em ${P0.seg.toLocaleString('pt-BR', { maximumFractionDigits: 3 })}% do saldo por mês mais tarifa de ${brl(P0.tarifa)}.</p>
    <div class="params">
      ${inp('renda', 'Renda bruta (R$)', 'type="number" min="0" step="100"')}
      <label>Sistema<select class="inp" data-fin="sis"><option ${P0.sis === 'SAC' ? 'selected' : ''}>SAC</option><option ${P0.sis === 'Price' ? 'selected' : ''}>Price</option></select></label>
      ${inp('prazo', 'Prazo (meses)', 'type="number" min="60" max="420" step="12"')}
      ${inp('taxa', 'Juros (% a.a.)', 'type="number" min="0" step="0.01"')}
      ${inp('tr', 'TR (% a.a.)', 'type="number" min="0" step="0.1"')}
      ${inp('comp', 'Comprometimento (%)', 'type="number" min="5" max="50" step="1"')}
    </div></div>
  <div class="kpis k5">
    ${kpi('Entrada', brlK(eMd), 'mediana · média ' + brlK(eM), 'l')}
    ${kpi('Desembolso inicial', brlK(dMd), 'mediana · média ' + brlK(dM))}
    ${kpi('1ª parcela', brl(pMd), 'mediana · média ' + brl(pM))}
    ${kpi('Renda para a cota toda', brlK(rMd), 'mediana · média ' + brlK(rM))}
    ${kpi('Cabem com entrada mínima', `${n0(cabem)} de ${n0(R.length)}`, `entrada de ${pct(1 - f0.cotaPct)} do preço`, 'l')}
  </div>
  <div class="card" style="margin-bottom:18px"><h3>Quanto a renda financia</h3><p class="dsc">Com ${brl(P0.renda)} de renda e ${P0.comp}% de comprometimento, juros efetivos de ${pct(Math.pow(1 + imF, 12) - 1, 2)} a.a. (com TR).</p>
    <div class="quadro">
      <div class="q"><div class="v">${brl(f0.pmax)}</div><div class="k">parcela máxima (${P0.comp}% da renda)</div></div>
      <div class="q"><div class="v">${brl(fmax)}</div><div class="k">valor máximo financiado no ${P0.sis}</div></div>
      <div class="q"><div class="v">${brl(limEnt)}</div><div class="k">imóveis até esse preço saem com a entrada mínima de ${pct(1 - f0.cotaPct)}; acima disso a diferença vira entrada</div></div>
    </div></div>
  <div class="card"><h3>Todos os financiáveis (${n0(R.length)})</h3><p class="dsc">Desembolso = entrada + ITBI e cartório + débitos + leiloeiro. Média e mediana aparecem juntas porque poucos imóveis caros puxam a média para cima.</p>
    ${tabela('simul', cols, rows, { def: { k: 'scm', dir: -1 } })}</div>`;
};
document.addEventListener('change', (e) => {
  const k = e.target.dataset?.fin; if (!k) return;
  S.fin[k] = k === 'sis' ? e.target.value : Number(e.target.value) || FIN0[k];
  render();
});

// ---------------- Novidades ----------------
VIEWS.novid = () => {
  const m = S.D.meta;
  const novos = S.I.filter((x) => x.novo).sort((a, b) => b.scm - a.scm);
  const red = S.I.filter((x) => x.reduz).sort((a, b) => (1 - b.p / b.p0) - (1 - a.p / a.p0));
  const sai = m.saidas || [];
  const cols = colsBase();
  const colsRed = [
    { h: 'Imóvel', k: 'c', asc: true, f: (x) => `<b>${esc(x.c)}</b><span class="sub">${esc(x.b)} · ${esc(x.t)}</span>` },
    { h: 'Nota merc.', k: 'scm', n: 1, f: (x) => notaH(x.scm) },
    { h: 'Preço inicial', k: 'p0', n: 1, f: (x) => `${brl(x.p0)}<span class="sub">em ${dataBR(x.hp[0][0])}</span>` },
    { h: 'Preço atual', k: 'p', n: 1, f: (x) => brl(x.p) },
    { h: 'Queda', k: 'q', n: 1, v: (x) => 1 - x.p / x.p0, f: (x) => `<b style="color:var(--ok)">−${pct(1 - x.p / x.p0, 1)}</b>` },
    { h: 'Modalidade', k: 'm', asc: true, f: (x) => modH(x.m) },
    { h: 'Veredito', k: 'vr', asc: true, v: (x) => x.ver.r, f: (x) => verH(x.ver) },
  ];
  const colsSai = [
    { h: 'Saiu em', k: 'data', f: (s) => dataBR(s.data) },
    { h: 'Cidade', k: 'c', asc: true, f: (s) => esc(s.c || '—') },
    { h: 'Bairro', k: 'b', asc: true, f: (s) => esc(s.b || '—') },
    { h: 'Último preço', k: 'p', n: 1, f: (s) => brl(s.p) },
    { h: 'Nº do imóvel', k: 'id', f: (s) => `<span class="tab-num">${esc(s.id)}</span>` },
  ];
  return titulo('Novidades', `O painel guarda um histórico desde a lista de ${dataBR(m.primeiraLista)}: quando cada imóvel apareceu, cada mudança de preço e quem saiu da lista (vendido ou retirado).`) + `
  <div class="kpis k3">
    ${kpi('Novos nos últimos 7 dias', n0(novos.length), novos.length ? `melhor nota ${n1(novos[0].scm)}` : 'nenhum', 'l')}
    ${kpi('Com preço reduzido', n0(red.length), red.length ? `maior queda ${pct(1 - red[0].p / red[0].p0)}` : '')}
    ${kpi('Saíram da lista (90 dias)', n0(sai.length), sai.length ? `último em ${dataBR(sai[0].data)}` : '')}
  </div>
  <div class="grid">
    <div class="card"><h3>Novos na lista</h3><p class="dsc">Imóveis que apareceram pela primeira vez nos últimos 7 dias.</p>${tabela('novos', cols, novos, { def: { k: 'scm', dir: -1 }, lim: 50 })}</div>
    <div class="card"><h3>Preço reduzido</h3><p class="dsc">Preço atual contra o primeiro preço registrado no histórico.</p>${tabela('red', colsRed, red, { def: { k: 'q', dir: -1 }, lim: 50 })}</div>
    <div class="card"><h3>Saíram da lista</h3><p class="dsc">Imóveis que estavam numa lista anterior e não estão na de ${dataBR(m.dataLista)}.</p>${tabela('sai', colsSai, sai, { def: { k: 'data', dir: -1 }, click: false, lim: 60 })}</div>
  </div>`;
};

// ---------------- Cidades ----------------
function agrupaCidades(L) {
  const g = {};
  for (const x of L) {
    const c = g[x.ck] ??= { ck: x.ck, c: x.c, n: 0, pop: x.pop, cre: x.cre, polo: x.polo, e100: x.e100, liq: x.s[1], val: x.s[2], sum: 0, best: -1, bestX: null, fin: 0 };
    c.n++; c.sum += x.scm; if (x.fin) c.fin++;
    if (x.scm > c.best) { c.best = x.scm; c.bestX = x; }
  }
  return Object.values(g).map((c) => ({ ...c, avg: c.sum / c.n, id: c.ck }));
}
VIEWS.cidades = (L) => {
  const C = agrupaCidades(L);
  const cols = [
    { h: 'Cidade', k: 'c', asc: true, f: (c) => `<a href="#" data-cidade="${c.ck}"><b>${esc(c.c)}</b></a>` },
    { h: 'Imóveis', k: 'n', n: 1, f: (c) => n0(c.n) },
    { h: 'Financiáveis', k: 'fin', n: 1, f: (c) => n0(c.fin) },
    { h: 'População', k: 'pop', n: 1, f: (c) => n0(c.pop * 1000) },
    { h: 'Cresc. 2010–22', k: 'cre', n: 1, f: (c) => (c.cre >= 0 ? '+' : '') + n1(c.cre) + '%' },
    { h: 'Polo', k: 'polo', n: 1, f: (c) => c.polo },
    { h: 'Estoque /100 mil', k: 'e100', n: 1, f: (c) => n1(c.e100) },
    { h: 'Liquidez', k: 'liq', n: 1, f: (c) => n0(c.liq) },
    { h: 'Valorização', k: 'val', n: 1, f: (c) => n0(c.val) },
    { h: 'Nota média', k: 'avg', n: 1, f: (c) => n1(c.avg) },
    { h: 'Melhor nota', k: 'best', n: 1, f: (c) => notaH(c.best) },
  ];
  return titulo('Cidades', 'Liquidez (quantos compradores a cidade tem) contra valorização (crescimento da população e papel regional). Bolhas maiores têm mais imóveis; a cor mostra a melhor nota de mercado da cidade. Clique numa bolha para ver os imóveis dela.') + `
  <div class="card" style="margin-bottom:18px"><h3>Liquidez × valorização</h3>
    <div class="legenda"><span>Melhor nota de mercado:</span>${[['< 55', 1], ['55–62', 2], ['62–68', 3], ['68–74', 4], ['≥ 74', 5]].map(([t, i]) => `<span><svg width="12" height="12"><circle cx="6" cy="6" r="5.5" style="fill:var(--seq-${i})"/></svg>${t}</span>`).join('')}</div>
    <div data-chart="bolhas"></div></div>
  <div class="card"><h3>Tabela de cidades (${n0(C.length)})</h3><p class="dsc">Estoque por 100 mil habitantes alto significa concorrência do próprio banco na revenda.</p>
    ${tabela('cid', cols, C.map((c) => ({ ...c })), { def: { k: 'n', dir: -1 }, click: false })}</div>`;
};

// ---------------- Explorar base ----------------
function colsBase() {
  return [
    { h: 'Nota merc.', k: 'scm', n: 1, f: (x) => notaH(x.scm) + (x.mk.est ? ' <small style="color:var(--muted)">est.</small>' : '') },
    { h: 'Cidade', k: 'c', asc: true, f: (x) => `<b>${esc(x.c)}</b><span class="sub">${esc(x.b)}</span>` },
    { h: 'Tipo', k: 't', asc: true, f: (x) => `${esc(x.t)}<span class="sub">${x.ar ? n0(x.ar) + ' m²' : '—'}${x.q ? ' · ' + x.q + ' qto' : ''}</span>` },
    { h: 'Modalidade', k: 'm', asc: true, f: (x) => modH(x.m) },
    { h: 'Fin.', k: 'fin', v: (x) => x.fin ? 1 : 0, f: (x) => x.fin ? '<span class="tag comprar">Sim</span>' : '<span class="tag neutro">Não</span>' },
    { h: 'Preço', k: 'p', n: 1, f: (x) => brl(x.p) + (x.reduz ? `<span class="sub" style="color:var(--ok)">−${pct(1 - x.p / x.p0)} desde ${dataBR(x.hp[0][0])}</span>` : '') },
    { h: 'Desconto', k: 'd', n: 1, f: (x) => n1(x.d) + '%' },
    { h: 'ROI merc.', k: 'roim', n: 1, v: (x) => x.mk.roi, f: (x) => `<span style="color:${x.mk.roi >= 0 ? 'var(--ok)' : 'var(--bad)'}">${pct(x.mk.roi)}</span>` },
    { h: 'Veredito', k: 'vr', asc: true, v: (x) => x.ver.r, f: (x) => verH(x.ver) },
    { h: 'Laudo', k: 'a', n: 1, f: (x) => brl(x.a) },
    { h: 'R$/m²', k: 'pm2', n: 1, f: (x) => x.pm2 ? brl(x.pm2) : '—' },
    { h: 'Na lista desde', k: 'ini', f: (x) => dataBR(x.ini) + (x.novo ? ' <span class="tag novo">Novo</span>' : '') },
  ];
}
VIEWS.base = (L) => titulo('Explorar base', `Todos os ${n0(S.I.length)} imóveis da lista, seguindo os filtros. "est." indica nota de mercado com estimativa paramétrica (sem pesquisa de anúncios).`,
  `<span class="tag neutro">${n0(L.length)} no filtro</span>`)
  + `<div class="card">${tabela('base', colsBase(), L, { def: { k: 'scm', dir: -1 }, lim: S.lim })}</div>`;

// ---------------- Método ----------------
VIEWS.metodo = () => {
  const m = S.D.meta, P = S.D.prem;
  const repo = repoGit();
  const pesos = CRIT.map(([n, w]) => `<div class="peso-l"><span>${n}</span><div class="barra"><i style="width:${w / 0.30 * 100}%"></i></div><b class="tab-num">${pct(w, w * 1000 % 10 ? 1 : 0)}</b></div>`).join('');
  return titulo('Método', 'Como cada número do painel é calculado. Todas as premissas são editáveis no código e aparecem na conta de cada imóvel.') + `
  <div class="grid g2 metodo">
    <div class="card span2"><h3>Atualização da base</h3>
      <p>O portal da Caixa recusa downloads vindos de servidores em nuvem, então a lista <code>Lista_imoveis_MG.csv</code> é baixada uma vez por dia por um computador comum e enviada para a pasta <code>entrada/</code> do repositório. A cada novo arquivo, o GitHub Actions recalcula tudo e publica o site em cerca de 2 minutos. Lista atual: <b>${dataBR(m.dataLista)}</b>; processada em ${dataBR(m.processado)}.</p>
      <p>Se a base ficar velha (o topo mostra "Base de N dias atrás"), dá para atualizar à mão: baixe o CSV no portal e envie o arquivo para <code>entrada/</code>${repo ? ` (<a href="${repo}/upload/main/entrada" target="_blank" rel="noopener">enviar arquivo</a>)` : ''}, com qualquer nome.</p></div>
    <div class="card"><h3>Pesos da nota (0 a 100)</h3><p class="dsc">Cada critério vira 0–100 por uma escala linear com corte nas pontas: sc(x, a, b) = (min(max(x, a), b) − a) ÷ (b − a) × 100.</p><div class="pesos">${pesos}</div>
      <p>A <b>nota de mercado</b> troca só a margem: nota − 0,30 × margem pelo laudo + 0,30 × margem pelo mercado. Penalidades da matrícula (−8 ação judicial, gravame ou infração; −4 área não averbada) entram quando há conferência manual.</p></div>
    <div class="card"><h3>Premissas de custo e revenda</h3>
      <table><tbody>
        <tr><td>ITBI + cartório</td><td>${pct(P.itbi, 1)} do preço</td></tr>
        <tr><td>Reforma</td><td>apto 5%, casa 8%, comercial 5%, terreno 0% do laudo</td></tr>
        <tr><td>Débitos (condomínio, IPTU)</td><td>apto e comercial 4%, casa e terreno 2% do laudo; leilão SFI × 1,5</td></tr>
        <tr><td>Leiloeiro</td><td>5% do preço, só leilão SFI</td></tr>
        <tr><td>Desocupação</td><td>3% do laudo, casa e apto</td></tr>
        <tr><td>Giro até revender</td><td>apto 10, casa 12, comercial 18, terreno 24 meses</td></tr>
        <tr><td>Carrego</td><td>1,5% do laudo ao ano × giro</td></tr>
        <tr><td>Revenda pelo laudo</td><td>apto e casa 95%, comercial 88%, terreno 85% do laudo, menos 6% de corretagem</td></tr>
      </tbody></table></div>
    <div class="card"><h3>Estimativa de mercado</h3>
      <p>Sem pesquisa de anúncios, a venda provável é o laudo × 0,90 em cidades com 100 mil habitantes ou mais, × 0,80 entre 40 e 100 mil e × 0,65 abaixo disso (terreno × 0,85 adicional). Aluguel por mês: laudo × 0,55% (cidades de 100 mil ou mais) ou × 0,42%; comercial 0,6%; terreno sem aluguel.</p>
      <p>Rendimento do aluguel = aluguel × 12 × 0,85 ÷ custo total (desconta 15% de vacância e administração). Pesquisas manuais podem ser adicionadas em <code>dados/mercado.json</code> e substituem a estimativa (${n0(m.pesquisa)} hoje).</p></div>
    <div class="card"><h3>Veredito automático</h3>
      <p>Calculado depois dos números, nunca antes:</p>
      <ul>
        <li>${verH({ cls: 'comprar', r: 'Comprar' })} nota de mercado ≥ 68 e ROI pelo mercado ≥ 15%.</li>
        <li>${verH({ cls: 'cautela', r: 'Cautela' })} nota ≥ 55 e ROI ≥ 5%, ou ROI positivo mas fraco; também leilão SFI no 1º leilão e cadastro duplicado.</li>
        <li>${verH({ cls: 'renda', r: 'Só para renda' })} revenda não compensa, mas o aluguel rende 8% ao ano ou mais.</li>
        <li>${verH({ cls: 'evitar', r: 'Evitar' })} prejuízo na revenda pelo mercado e aluguel fraco.</li>
      </ul></div>
    <div class="card"><h3>Financiamento</h3>
      <p>Linha SBPE: cota de 80% no SAC e 70% no Price; juros de 11,19% a.a. + TR (~2%); até 420 meses; parcela de até 30% da renda bruta; seguros estimados em 0,035% do saldo ao mês + R$ 25. ITBI, cartório e débitos não são financiados. Terreno e comercial têm regras próprias (a simulação é um teto otimista).</p></div>
    <div class="card"><h3>Fontes e limites</h3>
      <ul>
        <li>Lista de imóveis do portal da Caixa (lista de ${dataBR(m.dataLista)}).</li>
        <li>População exata do IBGE, Censos 2022 (tabela 4709) e 2010 (tabela 1378).</li>
        <li>Nota de polo da cidade e de bairro são julgamento e devem ser revisadas por quem conhece cada cidade.</li>
        <li>A lista não traz pendências da matrícula (ação judicial, ocupação, débitos). Sempre leia o edital e a matrícula no portal antes de dar lance.</li>
        <li>Taxas, TR e regras de cota mudam: confira no simulador da Caixa antes de decidir.</li>
      </ul></div>
  </div>`;
};
function repoGit() {
  try {
    const h = location.hostname;
    if (h.endsWith('.github.io')) return `https://github.com/${h.split('.')[0]}/${location.pathname.split('/')[1] || ''}`;
  } catch { /* sem location */ }
  return null;
}

// ---------------- gráficos SVG ----------------
const measureCtx = document.createElement('canvas').getContext('2d');
function tw(t, size = 12) { measureCtx.font = `${size}px "Public Sans", system-ui, sans-serif`; return measureCtx.measureText(t).width; }
function ticks(max, n = 5, min = 0) {
  const span = Math.max(max - min, 1e-9), raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw);
  const t = [];
  let v = Math.floor(min / step) * step;
  for (; v < max - 1e-9; v += step) t.push(+v.toFixed(10));
  t.push(+v.toFixed(10)); // repete até o último passo cobrir o máximo
  return t;
}
function forma(m, s, cx = s / 2, cy = s / 2, extra = '') {
  const r = s / 2 - 0.5, st = `style="fill:var(--m-${m})"`;
  let sh;
  if (m === 'VDO') sh = `<circle cx="${cx}" cy="${cy}" r="${r}" ${st} ${extra}/>`;
  else if (m === 'VO') sh = `<rect x="${cx - r * 0.88}" y="${cy - r * 0.88}" width="${r * 1.76}" height="${r * 1.76}" rx="1.5" ${st} ${extra}/>`;
  else if (m === 'LIC') sh = `<path d="M${cx} ${cy - r * 1.1}L${cx + r * 1.1} ${cy}L${cx} ${cy + r * 1.1}L${cx - r * 1.1} ${cy}Z" ${st} ${extra}/>`;
  else sh = `<path d="M${cx} ${cy - r * 1.1}L${cx + r * 1.05} ${cy + r * 0.85}L${cx - r * 1.05} ${cy + r * 0.85}Z" ${st} ${extra}/>`;
  return extra ? sh : `<svg width="${s}" height="${s}" aria-hidden="true">${sh}</svg>`;
}
function desenharGraficos(el, L) {
  for (const slot of $$('[data-chart]', el)) {
    const w = Math.max(280, slot.clientWidth);
    const fn = CHARTS[slot.dataset.chart];
    if (fn) slot.innerHTML = fn(w, L);
  }
}
const CHARTS = {};

CHARTS.dispersao = (W, L) => {
  const H = 320, ml = 40, mr = 12, mt = 10, mb = 38;
  // leilão SFI no 1º leilão pode pedir a dívida, bem acima do laudo: corta em −50% e fixa na borda
  const xmax = Math.max(10, ...L.map((x) => x.d)), xmin = Math.max(-50, Math.min(0, ...L.map((x) => x.d)));
  const xt = ticks(xmax, 6, xmin), X0 = xt[0], X1 = xt.at(-1);
  const yt = [0, 20, 40, 60, 80, 100];
  const sx = (v) => ml + (v - X0) / (X1 - X0) * (W - ml - mr), sy = (v) => mt + (1 - v / 100) * (H - mt - mb);
  let g = '';
  for (const t of yt) g += `<line class="grid-l" x1="${ml}" x2="${W - mr}" y1="${sy(t)}" y2="${sy(t)}"/><text x="${ml - 8}" y="${sy(t) + 4}" text-anchor="end">${t}</text>`;
  for (const t of xt) g += `<text x="${sx(t)}" y="${H - mb + 18}" text-anchor="middle">${t}%</text>`;
  g += `<line class="base-l" x1="${ml}" x2="${W - mr}" y1="${sy(0)}" y2="${sy(0)}"/>`;
  g += `<text x="${(ml + W - mr) / 2}" y="${H - 4}" text-anchor="middle" class="lbl">Desconto sobre o laudo</text>`;
  g += `<text transform="translate(11 ${(mt + H - mb) / 2}) rotate(-90)" text-anchor="middle" class="lbl">Nota de mercado</text>`;
  const pts = [...L].sort((a, b) => a.scm - b.scm).map((x) => forma(x.m, 9, sx(Math.max(X0, x.d)), sy(x.scm), `class="pt" data-id="${x.id}" data-tip="${tipImovel(x)}"`)).join('');
  return `<svg class="chart" width="${W}" height="${H}" role="img" aria-label="Dispersão de desconto contra nota de mercado">${g}${pts}</svg>`;
};

CHARTS.hist = (W, L) => {
  const H = 300, ml = 40, mr = 8, mt = 18, mb = 36;
  const bins = Array.from({ length: 20 }, (_, i) => ({ a: i * 5, n: 0 }));
  for (const x of L) bins[Math.min(19, Math.max(0, Math.floor(x.scm / 5)))].n++;
  const first = bins.findIndex((b) => b.n), last = 19 - [...bins].reverse().findIndex((b) => b.n);
  const B = bins.slice(Math.max(0, first - 1), Math.min(20, last + 2));
  const yt = ticks(Math.max(...B.map((b) => b.n)), 5), Y1 = yt.at(-1);
  const bw = (W - ml - mr) / B.length;
  const sy = (v) => mt + (1 - v / Y1) * (H - mt - mb);
  let g = '';
  for (const t of yt) g += `<line class="grid-l" x1="${ml}" x2="${W - mr}" y1="${sy(t)}" y2="${sy(t)}"/><text x="${ml - 8}" y="${sy(t) + 4}" text-anchor="end">${n0(t)}</text>`;
  B.forEach((b, i) => {
    const x = ml + i * bw + 1, h = sy(0) - sy(b.n), wd = Math.max(1, bw - 2);
    const col = b.a >= 70 ? 'var(--laranja)' : 'var(--caixa)';
    if (b.n) g += `<path d="M${x} ${sy(0)}V${sy(b.n) + Math.min(4, h)}Q${x} ${sy(b.n)} ${x + Math.min(4, wd / 2)} ${sy(b.n)}H${x + wd - Math.min(4, wd / 2)}Q${x + wd} ${sy(b.n)} ${x + wd} ${sy(b.n) + Math.min(4, h)}V${sy(0)}Z" style="fill:${col}"/>`;
    g += `<rect class="hit" x="${x - 1}" y="${mt}" width="${bw}" height="${H - mt - mb}" data-tip="${esc(`<b>Nota ${b.a} a ${b.a + 5}</b><br>${n0(b.n)} imóveis`)}"/>`;
    if (i % (bw < 26 ? 2 : 1) === 0) g += `<text x="${x + wd / 2}" y="${H - mb + 16}" text-anchor="middle">${b.a}</text>`;
  });
  g += `<line class="base-l" x1="${ml}" x2="${W - mr}" y1="${sy(0)}" y2="${sy(0)}"/>`;
  g += `<text x="${(ml + W - mr) / 2}" y="${H - 4}" text-anchor="middle" class="lbl">Nota de mercado (início da faixa)</text>`;
  return `<svg class="chart" width="${W}" height="${H}" role="img" aria-label="Histograma da nota de mercado">${g}</svg>`;
};

CHARTS.cidades = (W, L) => {
  const C = agrupaCidades(L).sort((a, b) => b.n - a.n).slice(0, 12);
  if (!C.length) return '';
  const rh = 26, mt = 4, H = C.length * rh + mt + 22;
  const ml = Math.min(W * 0.42, Math.max(...C.map((c) => tw(c.c, 12))) + 14), mr = 74;
  const sx = (v) => ml + v / 100 * (W - ml - mr);
  let g = '';
  for (const t of [0, 25, 50, 75, 100]) g += `<line class="grid-l" x1="${sx(t)}" x2="${sx(t)}" y1="${mt}" y2="${H - 20}"/><text x="${sx(t)}" y="${H - 4}" text-anchor="middle">${t}</text>`;
  C.forEach((c, i) => {
    const y = mt + i * rh, bh = 14, yb = y + (rh - bh) / 2, x1 = sx(c.avg);
    g += `<text class="lbl" x="${ml - 10}" y="${y + rh / 2 + 4}" text-anchor="end">${esc(c.c)}</text>`;
    g += `<path d="M${ml} ${yb}H${x1 - 4}Q${x1} ${yb} ${x1} ${yb + 4}V${yb + bh - 4}Q${x1} ${yb + bh} ${x1 - 4} ${yb + bh}H${ml}Z" style="fill:var(--caixa)"/>`;
    g += `<text class="val" x="${x1 + 6}" y="${y + rh / 2 + 4}">${n1(c.avg)} <tspan style="fill:var(--muted);font-weight:400">· ${c.n}</tspan></text>`;
    g += `<rect class="hit" x="0" y="${y}" width="${W}" height="${rh}" data-cidade="${c.ck}" data-tip="${esc(`<b>${esc(c.c)}</b><br>${c.n} imóveis · nota média ${n1(c.avg)}<br>Melhor nota ${n1(c.best)}<br><i>Clique para filtrar</i>`)}"/>`;
  });
  return `<svg class="chart" width="${W}" height="${H}" role="img" aria-label="Nota média por cidade">${g}</svg>`;
};

CHARTS.mod = (W, L) => {
  const R = MODS.map((m) => { const a = L.filter((x) => x.m === m); return { m, n: a.length, d: media(a.map((x) => x.d)) }; });
  const rh = 46, H = R.length * rh + 10, ml = Math.max(...R.map((r) => tw(MODN[r.m], 12))) + 14, mr = 150;
  const max = Math.max(1, ...R.map((r) => r.n));
  const sx = (v) => ml + v / max * (W - ml - mr);
  let g = '';
  R.forEach((r, i) => {
    const y = 4 + i * rh, bh = 20, yb = y + (rh - bh) / 2, x1 = Math.max(ml + 2, sx(r.n));
    g += `<text class="lbl" x="${ml - 10}" y="${y + rh / 2 + 4}" text-anchor="end">${MODN[r.m]}</text>`;
    if (r.n) g += `<path d="M${ml} ${yb}H${x1 - 4}Q${x1} ${yb} ${x1} ${yb + 4}V${yb + bh - 4}Q${x1} ${yb + bh} ${x1 - 4} ${yb + bh}H${ml}Z" style="fill:var(--m-${r.m})"/>`;
    g += `<text class="val" x="${x1 + 8}" y="${y + rh / 2 + 4}">${n0(r.n)} <tspan style="fill:var(--muted);font-weight:400">· desconto médio ${r.n ? n1(r.d) + '%' : '—'}</tspan></text>`;
    g += `<rect class="hit" x="0" y="${y}" width="${W}" height="${rh}" data-tip="${esc(`<b>${MODN[r.m]}</b><br>${n0(r.n)} imóveis${r.n ? `<br>Desconto médio ${n1(r.d)}%` : ''}`)}"/>`;
  });
  return `<svg class="chart" width="${W}" height="${H}" role="img" aria-label="Imóveis por modalidade">${g}</svg>`;
};

CHARTS.bolhas = (W, L) => {
  const C = agrupaCidades(L);
  if (!C.length) return '<div class="vazio">Nenhuma cidade no filtro.</div>';
  const H = Math.min(520, Math.max(360, W * 0.5)), ml = 44, mr = 16, mt = 16, mb = 40;
  const xmin = Math.max(0, Math.floor(Math.min(...C.map((c) => c.liq)) / 10) * 10 - 5), xmax = Math.min(100, Math.ceil(Math.max(...C.map((c) => c.liq)) / 10) * 10 + 5);
  const ymin = Math.max(0, Math.floor(Math.min(...C.map((c) => c.val)) / 10) * 10 - 5), ymax = Math.min(100, Math.ceil(Math.max(...C.map((c) => c.val)) / 10) * 10 + 5);
  const sx = (v) => ml + (v - xmin) / (xmax - xmin) * (W - ml - mr), sy = (v) => mt + (1 - (v - ymin) / (ymax - ymin)) * (H - mt - mb);
  const nmax = Math.max(...C.map((c) => c.n)), rr = (n) => 5 + Math.sqrt(n / nmax) * Math.min(34, W / 22);
  const cor = (b) => b >= 74 ? 5 : b >= 68 ? 4 : b >= 62 ? 3 : b >= 55 ? 2 : 1;
  let g = '';
  for (const t of ticks(ymax, 5, ymin).filter((t) => t >= ymin && t <= ymax)) g += `<line class="grid-l" x1="${ml}" x2="${W - mr}" y1="${sy(t)}" y2="${sy(t)}"/><text x="${ml - 8}" y="${sy(t) + 4}" text-anchor="end">${t}</text>`;
  for (const t of ticks(xmax, 6, xmin).filter((t) => t >= xmin && t <= xmax)) g += `<text x="${sx(t)}" y="${H - mb + 18}" text-anchor="middle">${t}</text>`;
  g += `<line class="base-l" x1="${ml}" x2="${W - mr}" y1="${H - mb}" y2="${H - mb}"/>`;
  g += `<text x="${(ml + W - mr) / 2}" y="${H - 4}" text-anchor="middle" class="lbl">Liquidez da cidade (0–100)</text>`;
  g += `<text transform="translate(11 ${(mt + H - mb) / 2}) rotate(-90)" text-anchor="middle" class="lbl">Valorização (0–100)</text>`;
  const ord = [...C].sort((a, b) => b.n - a.n);
  const rot = new Set(ord.slice(0, Math.max(4, Math.round(W / 110))).map((c) => c.ck));
  for (const c of ord) {
    g += `<circle class="pt" cx="${sx(c.liq)}" cy="${sy(c.val)}" r="${rr(c.n)}" style="fill:var(--seq-${cor(c.best)});fill-opacity:.88" data-cidade="${c.ck}" data-tip="${esc(`<b>${esc(c.c)}</b><br>${c.n} imóveis · ${n0(c.pop * 1000)} hab.<br>Liquidez ${n0(c.liq)} · valorização ${n0(c.val)}<br>Melhor nota ${n1(c.best)} · média ${n1(c.avg)}<br><i>Clique para ver os imóveis</i>`)}"/>`;
  }
  for (const c of ord) if (rot.has(c.ck)) {
    const x = sx(c.liq), y = sy(c.val) - rr(c.n) - 5, t = c.c, w = tw(t, 12);
    const xa = Math.min(Math.max(x, ml + w / 2), W - mr - w / 2);
    g += `<text class="val" x="${xa}" y="${Math.max(12, y)}" text-anchor="middle" style="paint-order:stroke;stroke:var(--card);stroke-width:3px">${esc(t)}</text>`;
  }
  return `<svg class="chart" width="${W}" height="${H}" role="img" aria-label="Bolhas de liquidez contra valorização por cidade">${g}</svg>`;
};

function regua(x, W) {
  const vals = [x.p, x.a, x.mk.vp, x.mk.vmin, x.mk.vmax].filter(ok);
  const lo = Math.min(...vals) * 0.92, hi = Math.max(...vals) * 1.05;
  const H = 86, ml = 14, mr = 14, y = 44;
  const sx = (v) => ml + (v - lo) / (hi - lo) * (W - ml - mr);
  const marks = [['Preço Caixa', x.p, 'var(--caixa)'], ['Laudo', x.a, 'var(--muted)'], ['Mercado', x.mk.vp, 'var(--laranja)']].sort((a, b) => a[1] - b[1]);
  let g = `<rect x="${sx(x.mk.vmin)}" y="${y - 7}" width="${Math.max(2, sx(x.mk.vmax) - sx(x.mk.vmin))}" height="14" rx="7" style="fill:var(--laranja-50);stroke:var(--laranja);stroke-opacity:.4"/>`;
  g += `<line class="base-l" x1="${ml}" x2="${W - mr}" y1="${y}" y2="${y}"/>`;
  let lastX = -1e9, up = true;
  for (const [n, v, c] of marks) {
    const cx = sx(v);
    g += `<circle cx="${cx}" cy="${y}" r="7" style="fill:${c};stroke:var(--card);stroke-width:2" data-tip="${esc(`<b>${n}</b><br>${brl(v)}`)}"/>`;
    up = cx - lastX < 110 ? !up : true; lastX = cx;
    const ty = up ? y - 16 : y + 26, lab = `${n} ${brlK(v)}`, w = tw(lab, 12);
    g += `<text class="val" x="${Math.min(Math.max(cx, ml + w / 2), W - mr - w / 2)}" y="${ty}" text-anchor="middle">${lab}</text>`;
  }
  return `<svg class="chart" width="${W}" height="${H}" role="img" aria-label="Régua de preço, laudo e mercado">${g}</svg>`;
}
function historico(x, W) {
  const hp = x.hp || [];
  if (hp.length < 2) return '';
  const pts = [...hp, [S.D.meta.dataLista, x.p]];
  const t0 = Date.parse(pts[0][0]), t1 = Math.max(t0 + 864e5, Date.parse(pts.at(-1)[0]));
  const vs = pts.map((p) => p[1]), lo = Math.min(...vs) * 0.95, hi = Math.max(...vs) * 1.03;
  const H = 120, ml = 66, mr = 12, mt = 12, mb = 24;
  const sx = (t) => ml + (Date.parse(t) - t0) / (t1 - t0) * (W - ml - mr), sy = (v) => mt + (1 - (v - lo) / (hi - lo)) * (H - mt - mb);
  let d = '';
  pts.forEach((p, i) => { const X = sx(p[0]), Y = sy(p[1]); d += i ? `H${X}V${Y}` : `M${X} ${Y}`; });
  let g = '';
  for (const t of [lo, (lo + hi) / 2, hi]) g += `<line class="grid-l" x1="${ml}" x2="${W - mr}" y1="${sy(t)}" y2="${sy(t)}"/><text x="${ml - 8}" y="${sy(t) + 4}" text-anchor="end">${brlK(t)}</text>`;
  g += `<path d="${d}" style="fill:none;stroke:var(--caixa);stroke-width:2"/>`;
  hp.forEach((p) => { g += `<circle cx="${sx(p[0])}" cy="${sy(p[1])}" r="5" style="fill:var(--caixa);stroke:var(--card);stroke-width:2" data-tip="${esc(`<b>${dataBR(p[0])}</b><br>${brl(p[1])}`)}"/>`; });
  g += `<text x="${ml}" y="${H - 6}">${dataBR(pts[0][0])}</text><text x="${W - mr}" y="${H - 6}" text-anchor="end">${dataBR(pts.at(-1)[0])}</text>`;
  return `<svg class="chart" width="${W}" height="${H}" role="img" aria-label="Histórico de preço">${g}</svg>`;
}

// ---------------- gaveta do imóvel ----------------
function abrir(id) {
  const x = S.by[id]; if (!x) return;
  S.aberto = id; S.gfin = { ...S.fin };
  const g = $('#gaveta');
  $('#gavetaCorpo').innerHTML = gaveta(x);
  g.classList.add('on'); g.setAttribute('aria-hidden', 'false'); $('#veu').classList.add('on');
  g.scrollTop = 0;
  desenharGaveta(x);
  $('#fecharGaveta').focus({ preventScroll: true });
}
function fecharTudo() {
  $('#gaveta').classList.remove('on'); $('#gaveta').setAttribute('aria-hidden', 'true');
  $('#filtros').classList.remove('on'); $('#veu').classList.remove('on'); tip.classList.remove('on');
  S.aberto = null;
}
function desenharGaveta(x) {
  const r = $('#gRegua'); if (r) r.innerHTML = regua(x, r.clientWidth || 600);
  const h = $('#gHist'); if (h) h.innerHTML = historico(x, h.clientWidth || 600);
  const s = $('#gSim'); if (s) s.innerHTML = simulador(x);
}
function explicacoes(x) {
  const sp = x.sp;
  const m1 = sc(x.roi, -0.15, 0.6), m2 = sc(x.raa, -0.15, 0.7);
  const l1 = sc(Math.log10(sp.pop), Math.log10(8), Math.log10(800)), l2 = sc(sp.polo, 1, 5), l3 = sc(sp.e100, 5, 40);
  const v1 = sc(sp.cre, -5, 40), v2 = sc(sp.polo, 1, 5);
  const razao = sp.pm2 && sp.rg ? 1 - sp.pm2 / sp.rg : null;
  return [
    `Custo total de ${brl(x.ct)} contra revenda líquida pelo laudo de ${brl(x.vl)} (laudo × ${n1(x.h * 100)}% × 0,94). Lucro de ${brl(x.lu)}: ROI de ${pct(x.roi, 1)} no ciclo de ${x.gi} meses, ${pct(x.raa, 1)} ao ano. Pelo mercado o ROI é ${pct(x.mk.roi, 1)} e a margem vira ${n1(x.sm)}.
     <div class="conta">0,6 × sc(${pct(x.roi, 1)}; −15%; 60%) + 0,4 × sc(${pct(x.raa, 1)}; −15%; 70%)\n= 0,6 × ${n1(m1)} + 0,4 × ${n1(m2)} = ${n1(x.s[0])}</div>`,
    `${esc(x.c)} tem ${n0(sp.pop * 1000)} habitantes (Censo 2022), nota de polo ${sp.polo} de 5 e ${x.est} imóveis da Caixa na lista (${n1(sp.e100)} por 100 mil hab.). Estoque alto do banco vira concorrência na revenda.
     <div class="conta">0,6 × sc(log₁₀ ${n1(sp.pop)} mil; log₁₀ 8; log₁₀ 800) + 0,4 × sc(polo ${sp.polo}; 1; 5) − 0,15 × sc(${n1(sp.e100)}; 5; 40)\n= 0,6 × ${n1(l1)} + 0,4 × ${n1(l2)} − 0,15 × ${n1(l3)} = ${n1(x.s[1])}</div>`,
    `A população variou ${sp.cre >= 0 ? '+' : ''}${n1(sp.cre)}% entre os Censos de 2010 e 2022; demanda futura por moradia segue o crescimento e o papel regional da cidade.
     <div class="conta">0,55 × sc(${n1(sp.cre)}%; −5%; 40%) + 0,45 × sc(polo ${sp.polo}; 1; 5)\n= 0,55 × ${n1(v1)} + 0,45 × ${n1(v2)} = ${n1(x.s[2])}</div>`,
    `${sp.qual != null ? `Classificação qualitativa do bairro ${n1(sp.qual)} (65%) combinada com` : 'Sem classificação qualitativa do bairro, vale só'} o dado objetivo: laudo de ${x.lm2 ? brl(x.lm2) + '/m²' : '—'} contra a régua de ${x.rg ? brl(x.rg) + '/m²' : '—'} (mediana do mesmo tipo ${sp.rgf === 'cidade' ? 'na cidade' : 'em cidades do mesmo porte'}), que dá ${n1(sp.obj)} de 5${x.g === 'Apto' || x.g === 'Casa' ? '' : ' (terreno e comercial ficam neutros em 3)'}.
     <div class="conta">nota do bairro = ${sp.qual != null ? `0,65 × ${n1(sp.qual)} + 0,35 × ${n1(sp.obj)}` : n1(sp.obj)} = ${n1(sp.nbai)}\nsc(${n1(sp.nbai)}; 1; 5) = ${n1(x.s[3])}</div>`,
    `Facilidade de revender ou alugar este tipo de imóvel. Ajustes aplicados:<div class="conta">${x.pp.map(([t, v]) => `${(v >= 0 && t.startsWith('Base') ? '' : v >= 0 ? '+' : '')}${n1(v)}  ${esc(t)}`).join('\n')}\n= ${n1(sp.nprod)} (limitado entre 1 e 5) → sc(${n1(sp.nprod)}; 1; 5) = ${n1(x.s[4])}</div>`,
    `${MODN[x.m]}: ${{ VDO: 'compra na hora, sem disputa (5)', VO: 'lances por alguns dias (4)', LIC: 'disputa em data marcada (3,3)', SFI: '1º leilão pelo laudo; condomínio, IPTU e 5% de leiloeiro com o comprador (2)' }[x.m]}.
     <div class="conta">sc(${n1(sp.nmod)}; 2; 5) = ${n1(x.s[5])}</div>`,
    `${razao != null ? `Preço de ${brl(sp.pm2)}/m² contra régua de ${brl(sp.rg)}/m²: ${razao >= 0 ? pct(razao) + ' abaixo' : pct(-razao) + ' acima'} da mediana local. Peso baixo porque repete o desconto.` : 'Sem área informada; fica neutro em 50.'}
     <div class="conta">${razao != null ? `sc(1 − ${brl(sp.pm2)} ÷ ${brl(sp.rg)}; −50%; 60%) = sc(${pct(razao, 1)}) = ${n1(x.s[6])}` : '50'}</div>`,
  ];
}
function gaveta(x) {
  const ex = explicacoes(x);
  const soma = CRIT.map(([, w], i) => `${String(w).replace('.', ',')} × ${n1(x.s[i])}`).join(' + ');
  const crit = CRIT.map(([n, w], i) => `<details class="crit"><summary><span>${n} <span class="peso">${pct(w, w * 1000 % 10 ? 1 : 0)}</span></span><div class="barra"><i style="width:${Math.max(2, x.s[i])}%"></i></div><b class="tab-num" style="text-align:right">${n1(x.s[i])}</b></summary><div class="txt">${ex[i]}</div></details>`).join('');
  const mk = x.mk;
  const comps = mk.comps && mk.comps.length ? `<div class="tabela-wrap" style="margin-top:12px"><table><thead><tr><th>Tipo</th><th>Descrição</th><th class="n">Área</th><th class="n">Preço</th><th>Fonte</th></tr></thead><tbody>${mk.comps.map((c) => `<tr style="${c.tipo === 'Caixa' ? 'background:var(--laranja-50)' : ''}"><td>${esc(c.tipo)}</td><td style="white-space:normal">${esc(c.desc)}</td><td class="n">${c.area ? n0(c.area) + ' m²' : '—'}</td><td class="n">${brl(c.preco)}</td><td>${c.link ? `<a href="${esc(c.link)}" target="_blank" rel="noopener">${esc(c.fonte || 'link')}</a>` : esc(c.fonte || '')}</td></tr>`).join('')}</tbody></table></div>` : '';
  const conta = [
    ['Preço', x.p], ['ITBI + cartório (4,5%)', x.ci], ['Reforma', x.cr], ['Débitos de condomínio e IPTU', x.cd], ['Comissão do leiloeiro', x.cl],
    ['Reserva para desocupação', x.cs], [`Carrego (${x.gi} meses)`, x.cc],
  ].filter(([, v]) => v > 0);
  const dm = mk.vp ? 1 - x.p / mk.vp : null;
  return `
  <div class="g-cab">
    <div class="linha1"><span class="mod ${x.m}">${MODN[x.m]}</span><span class="tag neutro" style="background:rgba(255,255,255,.14);color:#fff;border-color:rgba(255,255,255,.2)">${esc(x.st)}</span>${x.fin ? '<span class="tag comprar">Aceita financiamento</span>' : '<span class="tag neutro" style="background:rgba(255,255,255,.14);color:#fff;border-color:rgba(255,255,255,.2)">Só à vista</span>'}${x.novo ? '<span class="tag novo">Novo</span>' : ''}</div>
    <h2>${esc(x.c)} · ${esc(x.b)}</h2>
    <div class="end">${esc(x.e)} · ${linhaImovel(x)} · nº ${esc(x.id)}</div>
    <div class="g-notas">
      <div class="g-nota lar"><div class="k">Nota de mercado</div><div class="v">${n1(x.scm)}</div></div>
      <div class="g-nota"><div class="k">Nota pelo laudo</div><div class="v">${n1(x.sc)}</div></div>
      <div class="g-ver">${verH(x.ver)}<div>${esc(x.ver.mot)}</div></div>
    </div>
  </div>
  <div class="g-corpo">
    <div class="oito">
      <div class="met"><div class="k">Preço</div><div class="v">${brl(x.p)}</div></div>
      <div class="met"><div class="k">Laudo</div><div class="v">${brl(x.a)}</div></div>
      <div class="met"><div class="k">Venda provável</div><div class="v">${brl(mk.vp)}</div><div class="s">${mk.est ? 'estimativa' : 'pesquisa ' + esc(mk.conf)}</div></div>
      <div class="met"><div class="k">Aluguel</div><div class="v">${mk.ap ? brl(mk.ap) : '—'}</div><div class="s">${mk.ap ? 'por mês' : 'sem aluguel'}</div></div>
      <div class="met"><div class="k">Desconto s/ laudo</div><div class="v">${n1(x.d)}%</div></div>
      <div class="met"><div class="k">Desconto s/ mercado</div><div class="v">${dm != null ? pct(dm, 1) : '—'}</div></div>
      <div class="met"><div class="k">Área</div><div class="v">${x.ar ? n1(x.ar) + ' m²' : '—'}</div></div>
      <div class="met"><div class="k">Preço por m²</div><div class="v">${x.pm2 ? brl(x.pm2) : '—'}</div></div>
    </div>

    <div class="card"><h3>Por que essa nota</h3><p class="dsc">Os 7 critérios, cada um de 0 a 100. Clique para ver a conta.</p>${crit}
      <div class="conta">Nota pelo laudo = ${soma}${x.pen ? ` − ${x.pen}` : ''} = ${n1(x.sc)}\nNota de mercado = ${n1(x.sc)} − 0,30 × ${n1(x.s[0])} + 0,30 × ${n1(x.sm)} = ${n1(x.scm)}</div></div>

    <div class="card"><h3>Mercado</h3><p class="dsc">${mk.est ? 'Estimativa paramétrica sobre o laudo (sem pesquisa de anúncios). Pesquise imóveis parecidos na região antes de decidir.' : 'Pesquisa de anúncios parecidos na região, confiança ' + esc(mk.conf) + '.'}</p>
      <div class="faixas">
        <div class="faixa"><div class="k" style="font-size:12px;color:var(--muted);font-weight:600">VENDA PROVÁVEL</div><div class="v">${brl(mk.vp)}</div><div class="s">faixa ${brlK(mk.vmin)} a ${brlK(mk.vmax)}</div></div>
        <div class="faixa"><div class="k" style="font-size:12px;color:var(--muted);font-weight:600">ALUGUEL PROVÁVEL</div><div class="v">${mk.ap ? brl(mk.ap) : '—'}</div><div class="s">${mk.ap ? `faixa ${brl(mk.amin)} a ${brl(mk.amax)} · rende ${pct(mk.rend, 1)} a.a.` : 'tipo sem mercado de aluguel'}</div></div>
      </div>
      <div id="gRegua" style="margin-top:8px"></div>
      ${mk.lei ? `<p style="font-size:13.5px;color:var(--ink-2)">${esc(mk.lei)}</p>` : ''}
      <div class="faixas" style="margin-top:6px">
        <div class="faixa"><div class="s">Lucro revendendo pelo mercado</div><div class="v" style="color:${mk.lu >= 0 ? 'var(--ok)' : 'var(--bad)'}">${brl(mk.lu)}</div><div class="s">ROI ${pct(mk.roi, 1)} · ${pct(mk.raa, 1)} a.a.</div></div>
        <div class="faixa"><div class="s">Lucro revendendo pelo laudo</div><div class="v" style="color:${x.lu >= 0 ? 'var(--ok)' : 'var(--bad)'}">${brl(x.lu)}</div><div class="s">ROI ${pct(x.roi, 1)} · ${pct(x.raa, 1)} a.a.</div></div>
      </div>${comps}</div>

    <div class="card"><h3>Financiamento</h3><div id="gSim"></div></div>

    <div class="card"><h3>Conta da operação</h3>
      <table class="tbl-conta"><tbody>${conta.map(([k, v]) => `<tr><td>${k}</td><td>${brl(v)}</td></tr>`).join('')}
        <tr class="tot"><td>Custo total</td><td>${brl(x.ct)}</td></tr>
        <tr><td>Revenda líquida pelo laudo (${n1(x.h * 100)}% − 6% corretagem)</td><td>${brl(x.vl)}</td></tr>
        <tr><td>Revenda líquida pelo mercado (− 6% corretagem)</td><td>${brl(mk.vp * 0.94)}</td></tr>
      </tbody></table></div>

    ${x.hp && x.hp.length > 1 ? `<div class="card"><h3>Histórico de preço</h3><p class="dsc">Na lista desde ${dataBR(x.ini)}. ${x.reduz ? `Caiu ${pct(1 - x.p / x.p0, 1)} desde então.` : ''}</p><div id="gHist"></div></div>` : ''}

    <div class="card"><h3>Pontos de atenção</h3>
      ${x.ob ? `<p>${esc(x.ob)}</p>` : ''}
      <ul class="lista-al">${x.al.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
      <p style="font-size:13px;color:var(--muted);margin:12px 0">${esc(x.desc || '')}</p>
      <a class="btn lar" href="${esc(x.lk)}" target="_blank" rel="noopener">Abrir anúncio na Caixa ↗</a>
    </div>
  </div>`;
}
function simulador(x) {
  if (!x.fin) {
    return `<p class="dsc">Este imóvel não aceita financiamento (pode aceitar FGTS; confira no anúncio). Capital necessário à vista:</p>
      <div class="res6">
        <div class="met"><div class="k">Preço</div><div class="v">${brl(x.p)}</div></div>
        <div class="met"><div class="k">Custos de compra</div><div class="v">${brl(x.ci + x.cd + x.cl)}</div><div class="s">ITBI, cartório, débitos${x.cl ? ', leiloeiro' : ''}</div></div>
        <div class="met"><div class="k">Capital total</div><div class="v">${brl(x.ct)}</div><div class="s">com reforma e carrego</div></div>
      </div>`;
  }
  const P0 = S.gfin, f = fin(x, P0);
  const inp = (k, lab, at) => `<label>${lab}<input class="inp" data-gfin="${k}" value="${P0[k]}" ${at}></label>`;
  const nota = (x.g === 'Terreno' || x.g === 'Outros') ? '<div class="aviso" style="margin-top:12px"><span class="ic">!</span><div>Terreno e comercial têm cota e prazo menores (comercial fica fora do SFH e não aceita FGTS). Esta simulação é um teto otimista.</div></div>' : '';
  return `<div class="sim">
      ${inp('renda', 'Renda (R$)', 'type="number" min="0" step="100"')}
      <label>Sistema<select class="inp" data-gfin="sis"><option ${P0.sis === 'SAC' ? 'selected' : ''}>SAC</option><option ${P0.sis === 'Price' ? 'selected' : ''}>Price</option></select></label>
      ${inp('prazo', 'Prazo (meses)', 'type="number" min="60" max="420" step="12"')}
      ${inp('taxa', 'Juros % a.a.', 'type="number" step="0.01"')}
      ${inp('tr', 'TR % a.a.', 'type="number" step="0.1"')}
      ${inp('comp', 'Comprom. %', 'type="number" min="5" max="50"')}
    </div>
    <div class="res6">
      <div class="met"><div class="k">Financiado</div><div class="v">${brl(f.P)}</div><div class="s">${pct(f.P / x.p)} do preço</div></div>
      <div class="met"><div class="k">Entrada</div><div class="v">${brl(f.entrada)}</div><div class="s">${pct(f.entPct)} do preço</div></div>
      <div class="met"><div class="k">Desembolso inicial</div><div class="v">${brl(f.desemb)}</div><div class="s">entrada + custos</div></div>
      <div class="met"><div class="k">1ª parcela</div><div class="v">${brl(f.parc1)}</div><div class="s">última ${brl(f.ult)}</div></div>
      <div class="met"><div class="k">Juros totais</div><div class="v">${brlK(f.juros)}</div><div class="s">${P0.prazo} meses</div></div>
      <div class="met"><div class="k">Renda p/ cota toda</div><div class="v">${brl(f.rendaNec)}</div><div class="s">aluguel − parcela ${brl(f.sobra)}</div></div>
    </div>
    <p style="font-size:13.5px;color:var(--ink-2);margin:12px 0 0">${f.limitada
      ? `A renda de ${brl(P0.renda)} limita o crédito: a parcela máxima de ${brl(f.pmax)} financia ${brl(f.P)}, menos que a cota de ${pct(f.cotaPct)} (${brl(x.p * f.cotaPct)}). Para financiar a cota toda seria preciso renda de ${brl(f.rendaNec)}.`
      : `A renda de ${brl(P0.renda)} cobre a cota máxima de ${pct(f.cotaPct)} no ${P0.sis}; a entrada fica no mínimo de ${pct(1 - f.cotaPct)}.`} ITBI, cartório e débitos (${brl(f.custos)}) não são financiados.</p>${nota}`;
}
document.addEventListener('input', (e) => {
  const k = e.target.dataset?.gfin; if (!k || !S.aberto) return;
  S.gfin[k] = k === 'sis' ? e.target.value : (Number(e.target.value) || FIN0[k]);
  clearTimeout(e.target._t);
  e.target._t = setTimeout(() => {
    const foco = document.activeElement?.dataset?.gfin, pos = document.activeElement?.selectionStart;
    $('#gSim').innerHTML = simulador(S.by[S.aberto]);
    if (foco) { const el = $(`[data-gfin="${foco}"]`); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch { /* select/number */ } } }
  }, 300);
});
document.addEventListener('change', (e) => { if (e.target.dataset?.gfin === 'sis') { S.gfin.sis = e.target.value; $('#gSim').innerHTML = simulador(S.by[S.aberto]); } });

// ---------------- tema ----------------
(function tema() {
  const t = lsGet('lcmg-tema');
  if (t) document.documentElement.setAttribute('data-theme', t);
  $('#btnTema').addEventListener('click', () => {
    const atual = document.documentElement.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const novo = atual === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', novo); lsSet('lcmg-tema', novo);
  });
})();

carregar();
