// Cifra site/data/imoveis.json com a senha do painel (variável de ambiente SENHA_PAINEL)
// e grava site/data/imoveis.enc. O site publicado só tem o arquivo cifrado: sem a senha,
// os dados não podem ser lidos. AES-256-GCM com chave derivada por PBKDF2-SHA256.
// A senha nunca fica no código: no GitHub ela é o segredo SENHA_PAINEL do repositório.
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { webcrypto as crypto } from 'node:crypto';

const senha = process.env.SENHA_PAINEL;
if (!senha) {
  console.error('SENHA_PAINEL não definida. Cadastre o segredo no GitHub: gh secret set SENHA_PAINEL');
  process.exit(1);
}
const ITER = 250000;
// sal fixo (público, só evita tabelas pré-calculadas) para o "Lembrar neste dispositivo"
// continuar valendo entre publicações; o IV é novo a cada publicação.
const salt = new TextEncoder().encode('leiloes-caixa-mg/painel/v1');
const iv = crypto.getRandomValues(new Uint8Array(12));
const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey']);
const chave = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
const dados = gzipSync(readFileSync('site/data/imoveis.json'), { level: 9 });
const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, dados));
const b64 = (u) => Buffer.from(u).toString('base64');
writeFileSync('site/data/imoveis.enc', JSON.stringify({ v: 1, kdf: 'PBKDF2-SHA256', iter: ITER, salt: b64(salt), iv: b64(iv), ct: b64(ct) }));
if (process.argv.includes('--remover-original')) unlinkSync('site/data/imoveis.json');
console.log(`imoveis.enc gerado (${Math.round(ct.length / 1024)} KB cifrados)`);
