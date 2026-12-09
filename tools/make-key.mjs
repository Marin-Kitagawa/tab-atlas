// Generates a stable MV3 public key so the extension keeps one ID across reloads.
import { generateKeyPairSync, createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'der' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const id = [...createHash('sha256').update(publicKey).digest('hex').slice(0, 32)]
  .map((c) => String.fromCharCode(97 + parseInt(c, 16)))
  .join('');

writeFileSync(new URL('./public-key.txt', import.meta.url), publicKey.toString('base64'));
writeFileSync(new URL('./private-key.pem', import.meta.url), privateKey);
console.log(JSON.stringify({ id, key: publicKey.toString('base64') }));
