// Gera dados/cidades_mg.json com a população exata do IBGE (Censo 2022 e 2010)
// para os 853 municípios de MG, o crescimento 2010-2022 e a nota de polo (1 a 5).
// Rodar só quando quiser atualizar a tabela: node scripts/cidades.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { norm } from './util.mjs';

const U2022 = 'https://apisidra.ibge.gov.br/values/t/4709/n6/in%20n3%2031/v/93/p/2022';
const U2010 = 'https://apisidra.ibge.gov.br/values/t/1378/n6/in%20n3%2031/v/93/p/2010/c2/0/c287/0/c455/0';

// Nota de polo: julgamento do papel econômico da cidade (opinião, revisar).
// 5 = capital/metrópole; 4 = polo regional forte; 3 = cidade média com comércio e
// serviços regionais; 2 = cidade pequena com alguma atividade; 1 = sem papel regional.
const POLO5 = ['Belo Horizonte'];
const POLO4 = ['Uberlândia', 'Juiz de Fora', 'Contagem', 'Betim', 'Montes Claros', 'Uberaba',
  'Divinópolis', 'Governador Valadares', 'Ipatinga', 'Sete Lagoas', 'Poços de Caldas',
  'Pouso Alegre', 'Varginha', 'Nova Lima', 'Patos de Minas', 'Teófilo Otoni'];
const POLO3 = ['Barbacena', 'Conselheiro Lafaiete', 'Itajubá', 'Lavras', 'Passos', 'Araxá',
  'Muriaé', 'Ubá', 'Paracatu', 'Unaí', 'Patrocínio', 'Ituiutaba', 'Araguari', 'Itabira',
  'Caratinga', 'Manhuaçu', 'Curvelo', 'Formiga', 'Alfenas', 'São João del Rei', 'Ponte Nova',
  'Viçosa', 'Santa Luzia', 'Ribeirão das Neves', 'Ibirité', 'Vespasiano', 'Coronel Fabriciano',
  'Timóteo', 'João Monlevade', 'Pará de Minas', 'Itaúna', 'Lagoa Santa', 'Diamantina',
  'Januária', 'Janaúba', 'Três Corações', 'São Sebastião do Paraíso', 'Ouro Preto', 'Frutal',
  'Pirapora', 'Guaxupé', 'Extrema', 'Cataguases', 'Leopoldina', 'Bom Despacho', 'Oliveira',
  'Três Pontas', 'Campo Belo', 'Arcos', 'Sabará', 'Itabirito', 'Esmeraldas', 'Brumadinho',
  'Mariana', 'Santa Rita do Sapucaí', 'Cambuí', 'Lagoa da Prata', 'João Pinheiro',
  'Almenara', 'Salinas', 'Capelinha', 'Itaobim', 'Araçuaí', 'Bocaiúva', 'Nanuque',
  'São Lourenço', 'Caxambu', 'Machado', 'Boa Esperança', 'Monte Carmelo', 'Iturama',
  'Sacramento', 'Piumhi', 'Santos Dumont', 'Visconde do Rio Branco', 'Além Paraíba',
  'Mantena', 'Guanhães', 'Nova Serrana', 'Matozinhos', 'Pedro Leopoldo', 'Igarapé',
  'São Joaquim de Bicas', 'Mateus Leme', 'Juatuba', 'Sarzedo', 'Itaguara', 'Ouro Branco',
  'Congonhas'];

async function sidra(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'leiloes-caixa-mg (painel de dados publicos)' } });
  if (!r.ok) throw new Error(`IBGE ${r.status} em ${url}`);
  const rows = (await r.json()).slice(1);
  return new Map(rows.map(x => [x.D1C, { nome: x.D1N.replace(/ - MG$/, ''), v: Number(x.V) }]));
}

const p22 = await sidra(U2022);
const p10 = await sidra(U2010);
const set = (l) => new Set(l.map(norm));
const s5 = set(POLO5), s4 = set(POLO4), s3 = set(POLO3);
const out = {};
for (const [cod, { nome, v }] of p22) {
  const k = norm(nome);
  const v10 = p10.get(cod)?.v;
  let polo = v >= 15000 ? 2 : 1;
  if (v >= 60000) polo = 3;
  if (s3.has(k)) polo = Math.max(polo, 3);
  if (s4.has(k)) polo = 4;
  if (s5.has(k)) polo = 5;
  out[k] = {
    nome, ibge: cod,
    pop: Math.round(v / 100) / 10,               // mil habitantes
    cre: v10 ? Math.round((v / v10 - 1) * 1000) / 10 : 0, // % 2010-2022
    polo,
  };
}
mkdirSync('dados', { recursive: true });
writeFileSync('dados/cidades_mg.json', JSON.stringify({
  fonte: 'IBGE/SIDRA tabelas 4709 (Censo 2022) e 1378 (Censo 2010); polo por julgamento',
  gerado: new Date().toISOString().slice(0, 10), cidades: out,
}, null, 0));
console.log(`cidades_mg.json: ${Object.keys(out).length} municípios`);
