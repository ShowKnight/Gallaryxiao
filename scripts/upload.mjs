#!/usr/bin/env node
/**
 * Upload display photos to Cloudflare R2 (bucket: gallaryxiao-photos).
 *
 * Usage:
 *   npm run prep -- ~/Desktop/raw/*.jpg --out /tmp/prepped
 *   npm run upload -- /tmp/prepped/*.jpg
 *
 * Reads .env.local (gitignored) for an R2 S3 API token
 * (Cloudflare dashboard → R2 → Manage R2 API Tokens → Create,
 *  Object Read & Write, scoped to gallaryxiao-photos):
 *   R2_ACCOUNT_ID          (ceb16e802071578b8890f770bde1838c)
 *   R2_ACCESS_KEY_ID
 *   R2_SECRET_ACCESS_KEY
 *   R2_BUCKET              (default: gallaryxiao-photos)
 *   R2_PUBLIC_BASE         (default: https://pub-a6de795a4ab3442a9b5dcf6b86d3a523.r2.dev)
 *
 * Prints, for each uploaded file, the public URL to paste into the
 * photo markdown `image:` field (plus width/height to copy over).
 * Never upload camera originals — always `npm run prep` first.
 */

import { readFile } from 'node:fs/promises';
import { basename, extname, dirname, resolve } from 'node:path';
import { createHash, createHmac } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dirname, '..', '.env.local');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!process.env[m[1]]) process.env[m[1]] = v;
  }
}

function required(name) {
  const v = process.env[name];
  if (!v) {
    console.error(`Missing ${name} in .env.local (see header of scripts/upload.mjs)`);
    process.exit(1);
  }
  return v;
}

const ACCOUNT_ID = required('R2_ACCOUNT_ID');
const ACCESS_KEY = required('R2_ACCESS_KEY_ID');
const SECRET_KEY = required('R2_SECRET_ACCESS_KEY');
const BUCKET = process.env.R2_BUCKET || 'gallaryxiao-photos';
const PUBLIC_BASE = (
  process.env.R2_PUBLIC_BASE ||
  'https://pub-a6de795a4ab3442a9b5dcf6b86d3a523.r2.dev'
).replace(/\/$/, '');
const HOST = `${ACCOUNT_ID}.r2.cloudflarestorage.com`;
const REGION = 'auto';
const SERVICE = 's3';

const MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
};

const sha256hex = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

async function putObject(key, body, contentType) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256hex(body);
  const canonicalUri = `/${BUCKET}/${key.split('/').map(encodeURIComponent).join('/')}`;
  const headers = {
    'content-type': contentType,
    host: HOST,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  const signedHeaders = Object.keys(headers).sort().join(';');
  const canonicalHeaders =
    Object.keys(headers).sort().map((k) => `${k}:${headers[k]}\n`).join('');
  const canonicalRequest = [
    'PUT', canonicalUri, '', canonicalHeaders, signedHeaders, payloadHash,
  ].join('\n');
  const scope = `${dateStamp}/${REGION}/${SERVICE}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256', amzDate, scope, sha256hex(canonicalRequest),
  ].join('\n');
  let k = hmac(`AWS4${SECRET_KEY}`, dateStamp);
  k = hmac(k, REGION);
  k = hmac(k, SERVICE);
  k = hmac(k, 'aws4_request');
  const signature = createHmac('sha256', k).update(stringToSign).digest('hex');
  const authorization =
    `AWS4-HMAC-SHA256 Credential=${ACCESS_KEY}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(`https://${HOST}${canonicalUri}`, {
    method: 'PUT',
    headers: { ...headers, authorization },
    body,
  });
  if (!res.ok) {
    throw new Error(`PUT ${key} failed: ${res.status} ${await res.text()}`);
  }
}

const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (files.length === 0) {
  console.error('No input files. Usage: npm run upload -- <file> [<file> ...]');
  process.exit(1);
}

for (const file of files) {
  const body = await readFile(file);
  const key = basename(file);
  const contentType = MIME[extname(file).toLowerCase()] || 'application/octet-stream';
  await putObject(key, body, contentType);
  console.log(`${file} -> ${PUBLIC_BASE}/${key} (${Math.round(body.length / 1024)} KB)`);
}
