import https from 'node:https';
import http from 'node:http';
import dns from 'node:dns/promises';
import { Buffer } from 'node:buffer';
import { makeTLSClient, setCryptoImplementation } from 'npm:@reclaimprotocol/tls@0.2.0';
import { webcryptoCrypto } from 'npm:@reclaimprotocol/tls@0.2.0/webcrypto';

setCryptoImplementation(webcryptoCrypto);

const enc = new TextEncoder();
const dec = new TextDecoder();

export interface PortalConfig {
  id?: string;
  name?: string;
  slug?: string;
  url: string;
  username?: string;
  allow_self_signed?: boolean;
  kind?: string;
}

export interface PortalHttpResult {
  ok: boolean;
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
  bodyBytes: number;
  finalUrl: string;
  truncated: boolean;
  error?: string;
  tls_error?: boolean;
}

// ---------------------------------------------------------------------------
// Base64 / criptografia AES-GCM (Web Crypto, compativel com Deno e Node 18+)
// ---------------------------------------------------------------------------
function b64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function unb64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveKey(secret: string): Promise<CryptoKey> {
  const raw = String(secret || '').trim();
  if (!raw) throw new Error('PORTAL_CREDENTIALS_KEY nao configurado no servidor');
  let keyBytes: Uint8Array | null = null;
  try {
    const maybe = unb64(raw);
    if (maybe.length === 32) keyBytes = maybe;
  } catch (_) {
    /* passphrase: deriva com SHA-256 */
  }
  if (!keyBytes) {
    keyBytes = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(raw)));
  }
  return crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptPortalPassword(secret: string, plain: string) {
  const key = await deriveKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plain)));
  return { ciphertext: b64(ct), iv: b64(iv) };
}

export async function decryptPortalPassword(secret: string, ciphertext: string, iv: string) {
  const key = await deriveKey(secret);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(ciphertext));
  return dec.decode(pt);
}

// ---------------------------------------------------------------------------
// Validacao de URL / protecao contra SSRF
// ---------------------------------------------------------------------------
function isPrivateIpv4(ip: string): boolean {
  const p = ip.split('.').map((x) => parseInt(x, 10));
  if (p.length !== 4 || p.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) return false;
  const [a, b] = p;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

export function isPrivateIp(ip: string): boolean {
  let s = String(ip || '').trim().toLowerCase();
  if (!s) return true;
  if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1);
  if (s.startsWith('::ffff:')) {
    const v4 = s.slice(7);
    if (/^\d+\.\d+\.\d+\.\d+$/.test(v4)) return isPrivateIpv4(v4);
  }
  if (s === '::1' || s === '::' || s === '0:0:0:0:0:0:0:1') return true;
  if (s.startsWith('fe80:') || s.startsWith('fc') || s.startsWith('fd') || s.startsWith('ff')) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(s)) return isPrivateIpv4(s);
  return false;
}

export function isPrivateHost(host: string): boolean {
  let h = String(host || '').trim().toLowerCase();
  if (!h) return true;
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1);
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h === 'metadata.google.internal' || h === 'host.docker.internal') return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) return isPrivateIpv4(h);
  if (h.includes(':')) return isPrivateIp(h);
  return false;
}

export async function validatePortalUrl(
  raw: string,
  opts: { resolveDns?: boolean } = {},
): Promise<{ ok: boolean; url?: string; error?: string }> {
  let s = String(raw || '').trim();
  if (!s) return { ok: false, error: 'URL obrigatoria' };
  if (s.length > 2048) return { ok: false, error: 'URL muito longa' };
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s;
  let u: URL;
  try {
    u = new URL(s);
  } catch (_) {
    return { ok: false, error: 'URL invalida' };
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    return { ok: false, error: 'Use http:// ou https://' };
  }
  if (!u.hostname) return { ok: false, error: 'Host obrigatorio' };
  if (u.username || u.password) {
    return { ok: false, error: 'Nao coloque usuario/senha na URL; use os campos login e senha' };
  }
  if (isPrivateHost(u.hostname)) {
    return { ok: false, error: 'Host privado/local bloqueado por seguranca' };
  }
  if (opts.resolveDns !== false) {
    try {
      const host = u.hostname.replace(/^\[|\]$/g, '');
      const addrs = await dns.lookup(host, { all: true });
      for (const a of addrs) {
        if (isPrivateIp(String(a.address || ''))) {
          return { ok: false, error: 'O host resolve para um IP privado/local (bloqueado por seguranca)' };
        }
      }
    } catch (_) {
      /* DNS pode falhar temporariamente; o request reporta o erro depois */
    }
  }
  return { ok: true, url: u.toString() };
}

// ---------------------------------------------------------------------------
// HTTP(S) com suporte opcional a certificado autoassinado (node:https)
// ---------------------------------------------------------------------------
export function basicAuthHeader(username: string, password: string): string {
  if (!username && !password) return '';
  return 'Basic ' + b64(enc.encode(`${username || ''}:${password || ''}`));
}

function effectivePort(u: URL): string {
  return u.port || (u.protocol === 'https:' ? '443' : '80');
}

function decodeChunked(buf: Buffer): Buffer {
  const out: Buffer[] = [];
  let pos = 0;
  while (pos < buf.length) {
    const lineEnd = buf.indexOf('\r\n', pos);
    if (lineEnd < 0) break;
    const sizeLine = buf.subarray(pos, lineEnd).toString('ascii').split(';')[0].trim();
    const size = parseInt(sizeLine, 16);
    if (!Number.isFinite(size) || size <= 0) break;
    const start = lineEnd + 2;
    const end = Math.min(start + size, buf.length);
    out.push(buf.subarray(start, end));
    pos = end + 2;
    if (end >= buf.length) break;
  }
  return Buffer.concat(out);
}

// Em Supabase Edge Runtime (Deno/rustls), https.request, fetch e Deno.connectTls
// rejeitam certificados autoassinados com CA:TRUE (CaUsedAsEndEntity) mesmo com
// rejectUnauthorized:false. Para portais com allow_self_signed usamos
// @reclaimprotocol/tls (TLS 1.2/1.3 em JS/WebCrypto) sobre TCP Deno.connect,
// com HTTP/1.1 manual e verifyServerCertificate:false.
const quietTlsLogger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
  trace: () => {},
};

async function writeAllTcp(conn: any, data: Uint8Array): Promise<void> {
  let off = 0;
  while (off < data.length) {
    const n = await conn.write(data.subarray(off));
    if (!n || n <= 0) throw new Error('Falha ao escrever no socket TCP');
    off += n;
  }
}

async function rawHttpsRequest(
  u: URL,
  opts: {
    method: string;
    headers: Record<string, string>;
    body: string;
    maxBytes: number;
    timeoutMs: number;
    rejectUnauthorized: boolean;
  },
): Promise<{
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
  bodyBytes: number;
  truncated: boolean;
  error?: string;
  tls_error?: boolean;
}> {
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const port = u.port ? Number(u.port) : 443;
  const reqHeaders: Record<string, string> = { ...opts.headers };
  if (!reqHeaders['Host'] && !reqHeaders['host']) reqHeaders['Host'] = u.host;
  if (!reqHeaders['Connection'] && !reqHeaders['connection']) reqHeaders['Connection'] = 'close';
  const reqBody = opts.body || '';
  if (
    reqBody &&
    opts.method !== 'GET' &&
    opts.method !== 'HEAD' &&
    !reqHeaders['Content-Length'] &&
    !reqHeaders['content-length']
  ) {
    reqHeaders['Content-Length'] = String(Buffer.byteLength(reqBody, 'utf8'));
  }
  let head = `${opts.method} ${u.pathname || '/'}${u.search || ''} HTTP/1.1\r\n`;
  for (const [k, v] of Object.entries(reqHeaders)) {
    if (v === undefined || v === null) continue;
    head += `${k}: ${String(v).replace(/[\r\n]+/g, ' ')}\r\n`;
  }
  head += '\r\n';
  const reqBuf = Buffer.concat([Buffer.from(head, 'utf8'), Buffer.from(reqBody, 'utf8')]);

  return await new Promise((resolve) => {
    let settled = false;
    let conn: any = null;
    let tlsClient: any = null;
    let timer: any = null;
    const chunks: Buffer[] = [];
    let total = 0;
    let truncated = false;
    const limit = opts.maxBytes + 65536;

    const cleanup = () => {
      if (timer) {
        try {
          clearTimeout(timer);
        } catch (_) {
          /* ignora */
        }
        timer = null;
      }
      try {
        conn?.close();
      } catch (_) {
        /* ignora */
      }
    };
    const done = (r: any) => {
      if (!settled) {
        settled = true;
        cleanup();
        resolve(r);
      }
    };
    const fail = (err: any) => {
      const c = classifyNetError(err);
      done({ status: 0, headers: {}, body: '', bodyBytes: 0, truncated: false, error: c.error, tls_error: c.tls_error });
    };

    const finish = (err?: any) => {
      if (settled) return;
      const raw = Buffer.concat(chunks);
      if (raw.length === 0) {
        if (err) {
          fail(err);
          return;
        }
        done({ status: 0, headers: {}, body: '', bodyBytes: 0, truncated: false, error: 'Resposta HTTP invalida do portal' });
        return;
      }
      const headerEnd = raw.indexOf('\r\n\r\n');
      if (headerEnd < 0) {
        done({ status: 0, headers: {}, body: '', bodyBytes: 0, truncated: false, error: 'Resposta HTTP invalida do portal' });
        return;
      }
      const headText = raw.subarray(0, headerEnd).toString('latin1');
      const lines = headText.split('\r\n');
      const m = lines[0].match(/^HTTP\/\d(?:\.\d)?\s+(\d{3})/i);
      const status = m ? Number(m[1]) : 0;
      const headers: Record<string, string | string[] | undefined> = {};
      for (let i = 1; i < lines.length; i++) {
        const idx = lines[i].indexOf(':');
        if (idx <= 0) continue;
        const k = lines[i].slice(0, idx).trim().toLowerCase();
        const v = lines[i].slice(idx + 1).trim();
        if (headers[k] === undefined) headers[k] = v;
        else if (Array.isArray(headers[k])) (headers[k] as string[]).push(v);
        else headers[k] = [String(headers[k]), v];
      }
      let bodyBuf = raw.subarray(headerEnd + 4);
      const te = String(headers['transfer-encoding'] || '').toLowerCase();
      if (te.includes('chunked')) {
        bodyBuf = decodeChunked(bodyBuf);
      } else if (headers['content-length'] !== undefined) {
        const cl = parseInt(String(headers['content-length']), 10);
        if (Number.isFinite(cl) && cl >= 0 && bodyBuf.length > cl) bodyBuf = bodyBuf.subarray(0, cl);
      }
      if (bodyBuf.length > opts.maxBytes) {
        bodyBuf = bodyBuf.subarray(0, opts.maxBytes);
        truncated = true;
      }
      done({
        status,
        headers,
        body: bodyBuf.toString('utf8'),
        bodyBytes: bodyBuf.length,
        truncated,
      });
    };

    (async () => {
      try {
        conn = await (Deno as any).connect({ hostname: host, port });
      } catch (err: any) {
        fail(err);
        return;
      }
      if (settled) return;

      tlsClient = makeTLSClient({
        host,
        verifyServerCertificate: opts.rejectUnauthorized === false ? false : true,
        logger: quietTlsLogger,
        write: async ({ header, content }: any) => {
          try {
            if (header && header.length) await writeAllTcp(conn, header);
            if (content && content.length) await writeAllTcp(conn, content);
          } catch (err: any) {
            finish(err);
          }
        },
        onHandshake: () => {
          tlsClient
            .write(reqBuf)
            .catch((err: any) => finish(err));
        },
        onApplicationData: (data: Uint8Array) => {
          if (settled || truncated) return;
          const remain = limit - total;
          if (data.length > remain) {
            if (remain > 0) {
              chunks.push(Buffer.from(data.slice(0, remain)));
              total += remain;
            }
            truncated = true;
            finish();
            return;
          }
          chunks.push(Buffer.from(data.slice()));
          total += data.length;
        },
        onTlsEnd: (err?: Error) => {
          finish(err);
        },
      });

      timer = setTimeout(() => {
        if (settled) return;
        if (total > 0) finish();
        else done({ status: 0, headers: {}, body: '', bodyBytes: 0, truncated: false, error: 'Tempo esgotado ao conectar no portal.' });
      }, opts.timeoutMs);

      const readLoop = async () => {
        const buf = new Uint8Array(16384);
        while (!settled) {
          let n: number | null;
          try {
            n = await conn.read(buf);
          } catch (err: any) {
            if (!settled) finish(err);
            break;
          }
          if (n === null) {
            if (!settled) finish();
            break;
          }
          if (n > 0) {
            try {
              await tlsClient.handleReceivedBytes(buf.slice(0, n));
            } catch (err: any) {
              if (!settled) finish(err);
              break;
            }
          }
        }
      };

      readLoop();
      try {
        await tlsClient.startHandshake();
      } catch (err: any) {
        finish(err);
      }
    })();
  });
}

function classifyNetError(err: any): { error: string; tls_error?: boolean } {
  const code = String(err?.code || '');
  const msg = String(err?.message || err || '');
  const all = `${code} ${msg}`;
  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ALTNAME|DEPTH_ZERO|ERR_TLS|self[- ]signed|unable to verify|UnknownIssuer|invalid peer/i.test(all)) {
    return {
      error: 'Certificado TLS invalido ou autoassinado. Ative "Permitir certificado TLS autoassinado" no cadastro do portal se for confiavel.',
      tls_error: true,
    };
  }
  if (/timeout|ETIMEDOUT|ESOCKETTIMEDOUT/i.test(all)) return { error: 'Tempo esgotado ao conectar no portal.' };
  if (/ENOTFOUND|EAI_AGAIN/i.test(all)) return { error: 'Host do portal nao encontrado (DNS).' };
  if (/ECONNREFUSED/i.test(all)) return { error: 'Conexao recusada pelo portal.' };
  if (/ECONNRESET/i.test(all)) return { error: 'Conexao encerrada pelo portal.' };
  return { error: 'Falha ao acessar o portal: ' + msg.slice(0, 180) };
}

export async function portalRequest(
  portal: PortalConfig,
  password: string,
  opts: {
    url?: string;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    maxBytes?: number;
    timeoutMs?: number;
    followRedirects?: boolean;
    auth?: boolean;
  } = {},
): Promise<PortalHttpResult> {
  const maxBytes = Math.max(1024, Math.min(opts.maxBytes || 262144, 1024 * 1024));
  const timeoutMs = Math.max(3000, Math.min(opts.timeoutMs || 15000, 30000));
  const maxRedirects = opts.followRedirects === false ? 0 : 3;
  let currentUrl = opts.url || portal.url;
  let method = String(opts.method || 'GET').toUpperCase();
  let body = opts.body || '';
  let sendAuth = opts.auth !== false;
  const baseHeaders: Record<string, string> = {
    'User-Agent': 'CanalQb-Portal-Agent/1.0',
    'Accept': '*/*',
    'Accept-Encoding': 'identity',
    'Connection': 'close',
    ...(opts.headers || {}),
  };

  for (let hop = 0; hop <= maxRedirects; hop++) {
    let u: URL;
    try {
      u = new URL(currentUrl);
    } catch (_) {
      return { ok: false, status: 0, headers: {}, body: '', bodyBytes: 0, finalUrl: currentUrl, truncated: false, error: 'URL invalida' };
    }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') {
      return { ok: false, status: 0, headers: {}, body: '', bodyBytes: 0, finalUrl: currentUrl, truncated: false, error: 'Protocolo nao suportado' };
    }
    if (isPrivateHost(u.hostname)) {
      return { ok: false, status: 0, headers: {}, body: '', bodyBytes: 0, finalUrl: currentUrl, truncated: false, error: 'Host privado/local bloqueado por seguranca' };
    }
    const hostForReq = u.hostname.replace(/^\[|\]$/g, '');
    try {
      const addrs = await dns.lookup(hostForReq, { all: true });
      if (addrs.some((a) => isPrivateIp(String(a.address || '')))) {
        return { ok: false, status: 0, headers: {}, body: '', bodyBytes: 0, finalUrl: currentUrl, truncated: false, error: 'Host resolve para IP privado/local (bloqueado por seguranca)' };
      }
    } catch (_) {
      /* deixa o request reportar erro de DNS */
    }

    const headers: Record<string, string> = { ...baseHeaders };
    if (sendAuth) {
      const ah = basicAuthHeader(portal.username || '', password || '');
      if (ah) headers['Authorization'] = ah;
    }
    if (body) headers['Content-Length'] = String(Buffer.byteLength(body, 'utf8'));

    const isHttps = u.protocol === 'https:';
    const reqOpts: any = {
      protocol: u.protocol,
      hostname: hostForReq,
      port: u.port ? Number(u.port) : (isHttps ? 443 : 80),
      path: u.pathname + u.search,
      method,
      headers,
      timeout: timeoutMs,
    };

    const res = isHttps && portal.allow_self_signed
      ? await rawHttpsRequest(u, {
          method,
          headers,
          body,
          maxBytes,
          timeoutMs,
          rejectUnauthorized: false,
        })
      : await new Promise<{
      status: number;
      headers: Record<string, string | string[] | undefined>;
      body: string;
      bodyBytes: number;
      truncated: boolean;
      error?: string;
      tls_error?: boolean;
    }>((resolve) => {
      let settled = false;
      const done = (r: any) => {
        if (!settled) {
          settled = true;
          resolve(r);
        }
      };
      let req: any;
      try {
        req = (isHttps ? https : http).request(reqOpts, (response: any) => {
          const chunks: Buffer[] = [];
          let total = 0;
          let truncated = false;
          const finish = () => {
            const buf = Buffer.concat(chunks);
            done({
              status: Number(response.statusCode || 0),
              headers: response.headers || {},
              body: buf.toString('utf8'),
              bodyBytes: buf.length,
              truncated,
            });
          };
          response.on('data', (chunk: Buffer) => {
            if (truncated) return;
            const remain = maxBytes - total;
            if (chunk.length > remain) {
              if (remain > 0) chunks.push(chunk.subarray(0, remain));
              total += Math.max(0, remain);
              truncated = true;
              try {
                response.destroy();
              } catch (_) {
                /* ignora */
              }
              finish();
            } else {
              chunks.push(chunk);
              total += chunk.length;
            }
          });
          response.on('end', finish);
          response.on('error', (err: any) => {
            const c = classifyNetError(err);
            done({ status: 0, headers: {}, body: '', bodyBytes: 0, truncated: false, error: c.error, tls_error: c.tls_error });
          });
          response.on('close', () => {
            if (truncated) finish();
          });
        });
      } catch (err: any) {
        const c = classifyNetError(err);
        done({ status: 0, headers: {}, body: '', bodyBytes: 0, truncated: false, error: c.error, tls_error: c.tls_error });
        return;
      }
      req.on('timeout', () => {
        try {
          req.destroy(new Error('timeout'));
        } catch (_) {
          /* ignora */
        }
      });
      req.on('error', (err: any) => {
        const c = classifyNetError(err);
        done({ status: 0, headers: {}, body: '', bodyBytes: 0, truncated: false, error: c.error, tls_error: c.tls_error });
      });
      if (body && method !== 'GET' && method !== 'HEAD') req.write(body);
      req.end();
    });

    if (res.error) {
      return { ok: false, status: 0, headers: {}, body: '', bodyBytes: 0, finalUrl: currentUrl, truncated: false, error: res.error, tls_error: res.tls_error };
    }

    const status = res.status;
    const loc = res.headers['location'];
    const locStr = Array.isArray(loc) ? loc[0] : loc;
    if (locStr && [301, 302, 303, 307, 308].includes(status) && hop < maxRedirects) {
      let nextUrl: URL | null = null;
      try {
        nextUrl = new URL(locStr, currentUrl);
      } catch (_) {
        nextUrl = null;
      }
      if (nextUrl) {
        if (nextUrl.protocol !== 'https:' && nextUrl.protocol !== 'http:') {
          return { ok: false, status, headers: res.headers, body: '', bodyBytes: 0, finalUrl: currentUrl, truncated: false, error: 'Redirecionamento para protocolo nao suportado' };
        }
        const sameHost = nextUrl.hostname.toLowerCase() === u.hostname.toLowerCase() && effectivePort(nextUrl) === effectivePort(u);
        if (!sameHost) sendAuth = false;
        if (status === 303 || ((status === 301 || status === 302) && method !== 'GET' && method !== 'HEAD')) {
          method = 'GET';
          body = '';
        }
        currentUrl = nextUrl.toString();
        continue;
      }
    }

    return {
      ok: status > 0 && status < 400,
      status,
      headers: res.headers,
      body: res.body,
      bodyBytes: res.bodyBytes,
      finalUrl: currentUrl,
      truncated: res.truncated,
    };
  }

  return { ok: false, status: 0, headers: {}, body: '', bodyBytes: 0, finalUrl: currentUrl, truncated: false, error: 'Muitos redirecionamentos' };
}

// ---------------------------------------------------------------------------
// HTML / XML helpers
// ---------------------------------------------------------------------------
const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  aacute: '\u00e1',
  agrave: '\u00e0',
  acirc: '\u00e2',
  atilde: '\u00e3',
  auml: '\u00e4',
  eacute: '\u00e9',
  egrave: '\u00e8',
  ecirc: '\u00ea',
  euml: '\u00eb',
  iacute: '\u00ed',
  igrave: '\u00ec',
  icirc: '\u00ee',
  iuml: '\u00ef',
  oacute: '\u00f3',
  ograve: '\u00f2',
  ocirc: '\u00f4',
  otilde: '\u00f5',
  ouml: '\u00f6',
  uacute: '\u00fa',
  ugrave: '\u00f9',
  ucirc: '\u00fb',
  uuml: '\u00fc',
  ccedil: '\u00e7',
  Aacute: '\u00c1',
  Agrave: '\u00c0',
  Acirc: '\u00c2',
  Atilde: '\u00c3',
  Eacute: '\u00c9',
  Ecirc: '\u00ca',
  Iacute: '\u00cd',
  Oacute: '\u00d3',
  Ocirc: '\u00d4',
  Otilde: '\u00d5',
  Uacute: '\u00da',
  Ccedil: '\u00c7',
  ordf: '\u00aa',
  ordm: '\u00ba',
  deg: '\u00b0',
  hellip: '\u2026',
  mdash: '\u2014',
  ndash: '\u2013',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201c',
  rdquo: '\u201d',
};

function decodeHtmlEntities(s: string): string {
  return String(s || '')
    .replace(/&([a-zA-Z]+);/g, (m, name) => (Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, name) ? NAMED_ENTITIES[name] : m))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => {
      try {
        return String.fromCodePoint(parseInt(n, 16));
      } catch (_) {
        return '';
      }
    })
    .replace(/&#(\d+);/g, (_, n) => {
      try {
        return String.fromCodePoint(parseInt(n, 10));
      } catch (_) {
        return '';
      }
    });
}

export function extractHtmlTitle(html: string): string {
  const m = String(html || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!m) return '';
  return decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 200);
}

function extractHtmlBody(html: string): string {
  const raw = String(html || '');
  const bodyM = raw.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i);
  return bodyM ? bodyM[1] : raw;
}

function extractMetaContent(html: string, key: string): string {
  const esc = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<meta\\b[^>]*(?:property|name|itemprop)=["']${esc}["'][^>]*content=["']([^"']*)["']`, 'i');
  const m = String(html || '').match(re);
  if (m) return decodeHtmlEntities(m[1]).trim();
  const re2 = new RegExp(`<meta\\b[^>]*content=["']([^"']*)["'][^>]*(?:property|name|itemprop)=["']${esc}["']`, 'i');
  const m2 = String(html || '').match(re2);
  return m2 ? decodeHtmlEntities(m2[1]).trim() : '';
}

const DRM_HOSTS = [
  'netflix.com',
  'disneyplus.com',
  'primevideo.com',
  'hbomax.com',
  'max.com',
  'spotify.com',
  'globoplay.globo.com',
  'crunchyroll.com',
  'paramountplus.com',
  'peacocktv.com',
];

export function isDrmHost(url: string): boolean {
  try {
    const h = new URL(url).hostname.toLowerCase();
    return DRM_HOSTS.some((d) => h === d || h.endsWith('.' + d));
  } catch (_) {
    return false;
  }
}

export function extractHtmlSnippet(html: string, max = 1200): string {
  let text = extractHtmlBody(html)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript\s*>/gi, ' ')
    .replace(/<template\b[^>]*>[\s\S]*?<\/template\s*>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg\s*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  text = decodeHtmlEntities(text);
  text = text.replace(/Polyfill service[\s\S]*$/i, ' ').trim();
  if (/function\s*\(|var\s+_DOMTokenList|=>\s*\{|document\.createElement\s*\(/i.test(text)) {
    text = text
      .replace(/\b(?:var|let|const|function)\s+[A-Za-z_$][\w$]*\s*=?[\s\S]{0,400}/g, ' ')
      .replace(/[{}();=<>]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  if (text.length < 30) {
    const desc =
      extractMetaContent(html, 'description') ||
      extractMetaContent(html, 'og:description') ||
      extractMetaContent(html, 'og:title');
    if (desc) text = desc;
  }
  if (!text && /<script\b/i.test(String(html || ''))) {
    text = '[Pagina SPA] Conteudo renderizado via JavaScript; use o Portal Engine/Player para inspecionar.';
  }
  return text.slice(0, max);
}

export function detectSpaShell(html: string) {
  const raw = String(html || '');
  const body = extractHtmlBody(raw);
  const snippet = extractHtmlSnippet(raw, 4000);
  const scripts = (raw.match(/<script\b/gi) || []).length;
  const hasRoot =
    /<div[^>]+id=["'](?:root|__next|app|main)["'][^>]*>/i.test(body) ||
    /data-reactroot|ng-version|__NEXT_DATA__|__NUXT__|window\.__INITIAL_STATE__/i.test(raw);
  const hasPassword = /<input\b[^>]*type=["']password["']/i.test(raw);
  const jsMarkers = /react|vue|angular|next\.js|nuxt|__NEXT_DATA__|webpack|hydrate|bundle/i.test(raw);
  const spa = (snippet.length < 120 && scripts >= 2) || (hasRoot && snippet.length < 300) || (scripts >= 3 && snippet.length < 80);
  return { spa, has_password: hasPassword, has_root: hasRoot, scripts, body_text_len: snippet.length, js_markers: jsMarkers };
}

function parseHtmlAttrs(attrs: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(String(attrs || '')))) {
    const k = m[1].toLowerCase();
    const v = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : '';
    out[k] = decodeHtmlEntities(v);
  }
  return out;
}

export function extractHtmlElements(html: string, baseUrl: string, max = 160) {
  const raw = extractHtmlBody(html);
  const out: any[] = [];
  const seen = new Set<string>();
  const push = (el: any) => {
    if (!el || !el.name || out.length >= max) return;
    const key = `${el.kind}|${el.name}|${el.href || ''}|${el.name_attr || ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(el);
  };
  let m: RegExpExecArray | null;
  const hre = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  while ((m = hre.exec(raw)) && out.length < max) {
    const name = stripHtmlTags(m[2]).slice(0, 140);
    if (name) push({ kind: 'heading', tag: 'h' + m[1], name, selector: { css: `h${m[1]}` } });
  }
  for (const l of extractHtmlLinks(raw, baseUrl, 60)) {
    push({
      kind: 'link', tag: 'a', name: l.text, href: l.href,
      selector: { css: `a[href="${String(l.href).replace(/"/g, '\\"')}"]` },
    });
  }
  const bre = /<button\b([^>]*)>([\s\S]*?)<\/button>/gi;
  while ((m = bre.exec(raw)) && out.length < max) {
    const a = parseHtmlAttrs(m[1]);
    const name = (stripHtmlTags(m[2]) || a['aria-label'] || a.title || '').slice(0, 120);
    if (name) {
      push({
        kind: 'button', tag: 'button', name, id: a.id || '', type: a.type || '',
        selector: a.id ? { css: `#${a.id}` } : { text: name },
      });
    }
  }
  const ire = /<(input|select|textarea)\b([^>]*)>/gi;
  while ((m = ire.exec(raw)) && out.length < max) {
    const tag = m[1].toLowerCase();
    const a = parseHtmlAttrs(m[2]);
    const type = (a.type || (tag === 'input' ? 'text' : tag)).toLowerCase();
    if (type === 'hidden') continue;
    const name = (a.placeholder || a['aria-label'] || a.name || a.id || a.title || type).slice(0, 120);
    push({
      kind: 'input', tag, name, type,
      name_attr: a.name || '', id: a.id || '', placeholder: a.placeholder || '',
      selector: a.id ? { css: `#${a.id}` } : (a.name ? { css: `${tag}[name="${a.name}"]` } : { css: tag }),
    });
  }
  for (const f of extractHtmlForms(raw, baseUrl)) {
    push({
      kind: 'form', tag: 'form', name: `Form ${f.method} ${f.action}`.slice(0, 140),
      action: f.action, method: f.method, fields: f.inputs.map((i: any) => i.name || i.type),
      selector: { css: 'form' },
    });
  }
  return out;
}

export function extractHtmlMedia(html: string, baseUrl: string) {
  const raw = String(html || '');
  const candidates: any[] = [];
  const seen = new Set<string>();
  let baseHost = '';
  try {
    baseHost = new URL(baseUrl).hostname.toLowerCase();
  } catch (_) {
    baseHost = '';
  }
  const abs = (u: string) => {
    try {
      return new URL(decodeHtmlEntities(u || '').trim(), baseUrl).toString();
    } catch (_) {
      return '';
    }
  };
  const add = (url: string, source: string, extra: any = {}) => {
    const u = abs(url);
    if (!u || !/^https?:\/\//i.test(u) || seen.has(u)) return;
    seen.add(u);
    let kind = extra.kind || 'url';
    let mode = extra.mode || 'native';
    const low = u.toLowerCase();
    if (/\.m3u8(?:[?#]|$)/.test(low)) { kind = 'hls'; mode = 'hls'; }
    else if (/\.mpd(?:[?#]|$)/.test(low)) { kind = 'dash'; mode = 'dash'; }
    else if (/\.(?:mp4|webm|mov|m4v|mkv|ogv|ts)(?:[?#]|$)/.test(low)) { kind = 'native'; mode = 'native'; }
    else if (/\.(?:mp3|m4a|wav|ogg|flac|aac)(?:[?#]|$)/.test(low)) { kind = 'audio'; mode = 'native'; }
    let host = '';
    try { host = new URL(u).hostname.toLowerCase(); } catch (_) { host = ''; }
    const drm = DRM_HOSTS.some((d) => host === d || host.endsWith('.' + d));
    if (drm) { kind = 'drm'; mode = 'portal_browser'; }
    else if (extra.mode) mode = extra.mode;
    candidates.push({ url: u, source, kind, mode, drm, same_host: host === baseHost, ...extra });
  };
  let m: RegExpExecArray | null;
  const vre = /<(video|audio)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  while ((m = vre.exec(raw))) {
    const tag = m[1].toLowerCase();
    const a = parseHtmlAttrs(m[2]);
    if (a.src) add(a.src, tag, { tag, poster: abs(a.poster || ''), title: a.title || '' });
    const sre = /<source\b([^>]*)>/gi;
    let sm: RegExpExecArray | null;
    while ((sm = sre.exec(m[3] || ''))) {
      const sa = parseHtmlAttrs(sm[1]);
      if (sa.src) add(sa.src, tag + ':source', { tag, type: sa.type || '', poster: abs(a.poster || ''), title: a.title || '' });
    }
  }
  const vself = /<(video|audio)\b([^>]*)\/>/gi;
  while ((m = vself.exec(raw))) {
    const a = parseHtmlAttrs(m[2]);
    if (a.src) add(a.src, m[1].toLowerCase(), { tag: m[1].toLowerCase(), poster: abs(a.poster || ''), title: a.title || '' });
  }
  const ifre = /<iframe\b([^>]*)>/gi;
  while ((m = ifre.exec(raw))) {
    const a = parseHtmlAttrs(m[1]);
    const src = a.src || a['data-src'] || '';
    if (!src) continue;
    const low = src.toLowerCase();
    let kind = 'iframe';
    let mode = 'embed';
    if (/youtube\.com|youtu\.be|youtube-nocookie\.com/.test(low)) kind = 'youtube';
    else if (/vimeo\.com/.test(low)) kind = 'vimeo';
    else if (/twitch\.tv/.test(low)) kind = 'twitch';
    else if (/dailymotion\.com|dai\.ly/.test(low)) kind = 'dailymotion';
    else if (/drive\.google\.com/.test(low)) kind = 'drive';
    else if (/\.m3u8/.test(low)) { kind = 'hls'; mode = 'hls'; }
    else if (/\.mpd/.test(low)) { kind = 'dash'; mode = 'dash'; }
    else if (/\.(?:mp4|webm|mov|m4v)(?:[?#]|$)/.test(low)) { kind = 'native'; mode = 'native'; }
    add(src, 'iframe', { kind, mode, title: a.title || '', allowfullscreen: 'allowfullscreen' in a });
  }
  const mre = /<meta\b([^>]*)>/gi;
  while ((m = mre.exec(raw))) {
    const a = parseHtmlAttrs(m[1]);
    const prop = (a.property || a.name || a.itemprop || '').toLowerCase();
    if (!a.content) continue;
    if (/og:video|og:audio|twitter:player:stream|contenturl|video:url|video:secure_url/.test(prop)) {
      add(a.content, 'meta:' + prop, { prop });
    }
  }
  const jre = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi;
  while ((m = jre.exec(raw))) {
    try {
      const data = JSON.parse(m[1]);
      const walk = (o: any) => {
        if (!o || typeof o !== 'object') return;
        if (Array.isArray(o)) { o.forEach(walk); return; }
        if (o.contentUrl) add(String(o.contentUrl), 'jsonld', { title: o.name || '' });
        if (o.embedUrl) add(String(o.embedUrl), 'jsonld', { title: o.name || '', mode: 'embed' });
        Object.values(o).forEach(walk);
      };
      walk(data);
    } catch (_) {
      /* JSON-LD invalido */
    }
  }
  const ure = /https?:\/\/[^\s"'<>\\]+?\.(?:m3u8|mpd|mp4|webm|mov|m4v|mkv|ts|mp3|m4a)(?:\?[^\s"'<>\\]*)?/gi;
  while ((m = ure.exec(raw)) && candidates.length < 60) {
    add(m[0], 'inline');
  }
  const are = /<a\b([^>]*)>/gi;
  while ((m = are.exec(raw))) {
    const a = parseHtmlAttrs(m[1]);
    if (a.href && /\.(?:m3u8|mpd|mp4|webm|mov|m4v|mkv|ts|mp3|m4a)(?:[?#]|$)/i.test(a.href)) {
      add(a.href, 'link', { title: a.title || '' });
    }
  }
  const hls_url = candidates.find((c) => c.mode === 'hls')?.url || '';
  const dash_url = candidates.find((c) => c.mode === 'dash')?.url || '';
  const direct_url =
    candidates.find((c) => c.mode === 'native' && (c.kind === 'native' || c.kind === 'audio'))?.url || '';
  const embed_url =
    candidates.find((c) => c.mode === 'embed' || ['youtube', 'vimeo', 'twitch', 'dailymotion', 'drive'].includes(c.kind))?.url || '';
  const drm = candidates.some((c) => c.drm) || isDrmHost(baseUrl);
  return { candidates: candidates.slice(0, 80), hls_url, dash_url, direct_url, embed_url, drm };
}

function pickXml(block: string, tag: string): string {
  const re = new RegExp(`<(?:[a-zA-Z0-9]+:)?${tag}\\b[^>]*>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9]+:)?${tag}>`, 'i');
  const m = block.match(re);
  return m ? m[1] : '';
}

function normalizePath(p: string): string {
  let s = String(p || '').trim();
  if (!s.startsWith('/')) s = '/' + s;
  s = s.replace(/\/+/g, '/');
  if (s.length > 1 && s.endsWith('/')) s = s.slice(0, -1);
  return s;
}

export function parseDavXml(xml: string, basePath = '', maxEntries = 50) {
  const blocks = String(xml || '').match(/<(?:[a-zA-Z0-9]+:)?response\b[\s\S]*?<\/(?:[a-zA-Z0-9]+:)?response>/gi) || [];
  let baseNorm = normalizePath(basePath || '');
  try {
    baseNorm = normalizePath(decodeURIComponent(basePath || ''));
  } catch (_) {
    /* mantem basePath original */
  }
  const entries: any[] = [];
  for (const block of blocks) {
    const hrefRaw = pickXml(block, 'href');
    const hrefDecoded = decodeHtmlEntities(hrefRaw);
    const isDir = /<(?:[a-zA-Z0-9]+:)?collection\b/i.test(block);
    let hrefPath = hrefDecoded;
    try {
      hrefPath = decodeURIComponent(hrefDecoded);
    } catch (_) {
      /* mantem href original */
    }
    if (isDir && normalizePath(hrefPath) === baseNorm) continue;
    let name = decodeHtmlEntities(pickXml(block, 'displayname')).trim();
    if (!name) {
      const parts = hrefPath.split('/').filter(Boolean);
      name = parts.length ? parts[parts.length - 1] : '';
    }
    if (!name) continue;
    const sizeNum = Number(decodeHtmlEntities(pickXml(block, 'getcontentlength')).trim() || '0');
    const modified = decodeHtmlEntities(pickXml(block, 'getlastmodified')).trim();
    const contentType = decodeHtmlEntities(pickXml(block, 'getcontenttype')).trim();
    entries.push({
      name,
      href: hrefDecoded,
      is_dir: isDir,
      size: Number.isFinite(sizeNum) ? sizeNum : 0,
      modified,
      content_type: contentType,
    });
  }
  entries.sort((a, b) => {
    if (a.is_dir !== b.is_dir) return a.is_dir ? -1 : 1;
    return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
  });
  const total = entries.length;
  const limited = entries.slice(0, Math.max(1, Math.min(maxEntries, 200)));
  return { entries: limited, total, truncated: total > limited.length };
}

// ---------------------------------------------------------------------------
// Nextcloud / WebDAV helpers
// ---------------------------------------------------------------------------
export function nextcloudBase(portal: PortalConfig): string {
  const u = new URL(portal.url);
  let p = u.pathname || '/';
  const cut = p.search(/\/(?:index\.php|remote\.php|ocs)(?:\/|$)/i);
  if (cut && cut.index !== undefined) p = p.slice(0, cut.index);
  p = p.replace(/\/+$/, '');
  return u.origin + p;
}

export async function nextcloudOcsUser(portal: PortalConfig, password: string) {
  const base = nextcloudBase(portal);
  const url = `${base}/ocs/v2.php/cloud/user?format=json`;
  const r = await portalRequest(portal, password, {
    url,
    method: 'GET',
    headers: { 'OCS-APIRequest': 'true', 'Accept': 'application/json' },
    maxBytes: 128 * 1024,
  });
  if (!r.status) return { ok: false, status: 0, error: r.error || 'sem resposta', tls_error: r.tls_error };
  if (r.status === 401 || r.status === 403) {
    return { ok: false, status: r.status, error: `Credenciais invalidas (HTTP ${r.status})`, auth_error: true };
  }
  if (r.status < 200 || r.status >= 300) {
    return { ok: false, status: r.status, error: `OCS indisponivel (HTTP ${r.status})` };
  }
  try {
    const j = JSON.parse(r.body);
    const data = j?.ocs?.data;
    if (!data) return { ok: false, status: r.status, error: 'Resposta OCS invalida' };
    return {
      ok: true,
      status: r.status,
      user: {
        id: String(data.id || portal.username || ''),
        displayname: String(data.displayname || data['display-name'] || data.id || ''),
        email: String(data.email || ''),
        quota: data.quota || null,
      },
    };
  } catch (_) {
    return { ok: false, status: r.status, error: 'Resposta OCS nao e JSON valido' };
  }
}

export async function nextcloudDavList(portal: PortalConfig, password: string, path = '', usernameOverride = '') {
  const username = String(usernameOverride || portal.username || '').trim();
  if (!username) return { ok: false, status: 0, error: 'Usuario do portal nao informado para acessar o WebDAV' };
  const base = nextcloudBase(portal);
  const rawPath = String(path || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const segs = rawPath ? rawPath.split('/') : [];
  if (segs.some((s) => s === '..' || s === '.')) return { ok: false, status: 0, error: 'Caminho invalido' };
  const encodedPath = segs.map((s) => encodeURIComponent(s)).join('/');
  const davRoot = `${base}/remote.php/dav/files/${encodeURIComponent(username)}/`;
  const davUrl = rawPath ? `${davRoot}${encodedPath}/` : davRoot;
  const propBody = '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:displayname/><d:getcontentlength/><d:getlastmodified/><d:resourcetype/><d:getcontenttype/></d:prop></d:propfind>';
  const r = await portalRequest(portal, password, {
    url: davUrl,
    method: 'PROPFIND',
    headers: { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' },
    body: propBody,
    maxBytes: 512 * 1024,
  });
  if (!r.status) return { ok: false, status: 0, error: r.error || 'sem resposta', tls_error: r.tls_error };
  if (r.status === 401 || r.status === 403) {
    return { ok: false, status: r.status, error: `Credenciais invalidas (HTTP ${r.status})`, auth_error: true };
  }
  if (r.status === 404) return { ok: false, status: r.status, error: 'Pasta nao encontrada no WebDAV (HTTP 404)' };
  if (r.status === 405) return { ok: false, status: r.status, error: 'WebDAV nao habilitado neste portal (HTTP 405)' };
  if (r.status !== 207) return { ok: false, status: r.status, error: `WebDAV respondeu HTTP ${r.status}` };
  const basePath = new URL(davUrl).pathname;
  const parsed = parseDavXml(r.body, basePath, 50);
  return { ok: true, status: r.status, path: rawPath, entries: parsed.entries, total: parsed.total, truncated: parsed.truncated };
}

// ---------------------------------------------------------------------------
// Sessao generica (cookies + formulario de login) e navegacao HTML
// ---------------------------------------------------------------------------
function headerValues(headers: Record<string, any>, name: string): string[] {
  const want = name.toLowerCase();
  const out: string[] = [];
  for (const [k, v] of Object.entries(headers || {})) {
    if (k.toLowerCase() !== want) continue;
    if (Array.isArray(v)) v.forEach((x) => out.push(String(x)));
    else if (v !== undefined && v !== null) out.push(String(v));
  }
  return out;
}

function updateCookieJar(jar: Record<string, string>, setCookies: string[]) {
  for (const raw of setCookies) {
    const first = String(raw || '').split(';')[0];
    const eq = first.indexOf('=');
    if (eq <= 0) continue;
    const k = first.slice(0, eq).trim();
    const v = first.slice(eq + 1).trim();
    if (k) jar[k] = v;
  }
}

function cookieHeaderFromJar(jar: Record<string, string>): string {
  return Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
}

async function portalSessionRequest(
  portal: PortalConfig,
  password: string,
  opts: {
    url: string;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    jar: Record<string, string>;
    maxBytes?: number;
    timeoutMs?: number;
    basicAuth?: boolean;
  },
) {
  let currentUrl = opts.url;
  let method = String(opts.method || 'GET').toUpperCase();
  let body = opts.body || '';
  for (let hop = 0; hop < 6; hop++) {
    const headers: Record<string, string> = { ...(opts.headers || {}) };
    const cookie = cookieHeaderFromJar(opts.jar);
    if (cookie) headers['Cookie'] = cookie;
    const r = await portalRequest(portal, password, {
      url: currentUrl,
      method,
      headers,
      body,
      maxBytes: opts.maxBytes || 512 * 1024,
      timeoutMs: opts.timeoutMs || 20000,
      followRedirects: false,
      auth: opts.basicAuth === true,
    });
    if (!r.status) return r;
    updateCookieJar(opts.jar, headerValues(r.headers, 'set-cookie'));
    const loc = headerValues(r.headers, 'location')[0] || '';
    if (loc && [301, 302, 303, 307, 308].includes(r.status)) {
      try {
        const next = new URL(loc, currentUrl);
        const base = new URL(portal.url);
        if (next.hostname.toLowerCase() !== base.hostname.toLowerCase() || effectivePort(next) !== effectivePort(base)) {
          return { ...r, ok: false, status: r.status, error: 'Redirecionamento para outro host bloqueado' };
        }
        currentUrl = next.toString();
        if (r.status === 303 || ((r.status === 301 || r.status === 302) && method !== 'GET' && method !== 'HEAD')) {
          method = 'GET';
          body = '';
        }
        continue;
      } catch (_) {
        return r;
      }
    }
    return r;
  }
  return { ok: false, status: 0, headers: {}, body: '', bodyBytes: 0, finalUrl: currentUrl, truncated: false, error: 'Muitos redirecionamentos' };
}

function stripHtmlTags(html: string): string {
  return decodeHtmlEntities(String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

export function extractHtmlLinks(html: string, baseUrl: string, max = 80) {
  const out: { text: string; href: string }[] = [];
  const seen = new Set<string>();
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch (_) {
    return out;
  }
  const re = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(String(html || ''))) && out.length < max) {
    const hrefRaw = decodeHtmlEntities(m[1]).trim();
    if (!hrefRaw || /^(?:javascript:|mailto:|tel:|#)/i.test(hrefRaw)) continue;
    let abs = '';
    try {
      abs = new URL(hrefRaw, base).toString();
    } catch (_) {
      continue;
    }
    try {
      const u = new URL(abs);
      if (u.hostname.toLowerCase() !== base.hostname.toLowerCase() || effectivePort(u) !== effectivePort(base)) continue;
    } catch (_) {
      continue;
    }
    const text = stripHtmlTags(m[2]).slice(0, 120) || hrefRaw;
    const key = abs + '|' + text;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ text, href: abs });
  }
  return out;
}

export function extractHtmlForms(html: string, baseUrl: string) {
  const forms: any[] = [];
  const re = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(String(html || '')))) {
    const attrs = m[1] || '';
    const inner = m[2] || '';
    const actionM = attrs.match(/\baction=["']([^"']*)["']/i);
    const methodM = attrs.match(/\bmethod=["']([^"']*)["']/i);
    let action = (actionM ? actionM[1] : '').trim();
    try {
      action = new URL(action || baseUrl, baseUrl).toString();
    } catch (_) {
      action = baseUrl;
    }
    const inputs: any[] = [];
    const ire = /<(input|button|select|textarea)\b([^>]*)>/gi;
    let im: RegExpExecArray | null;
    while ((im = ire.exec(inner))) {
      const tag = im[1].toLowerCase();
      const a = im[2] || '';
      const nameM = a.match(/\bname=["']([^"']+)["']/i);
      const typeM = a.match(/\btype=["']([^"']+)["']/i);
      const valueM = a.match(/\bvalue=["']([^"']*)["']/i);
      const name = nameM ? decodeHtmlEntities(nameM[1]) : '';
      const type = typeM ? typeM[1].toLowerCase() : (tag === 'button' ? 'submit' : 'text');
      if (name || type === 'password') inputs.push({ tag, name, type, value: valueM ? decodeHtmlEntities(valueM[1]) : '' });
    }
    forms.push({ action, method: (methodM ? methodM[1] : 'get').toUpperCase(), inputs });
  }
  return forms;
}

function resolvePortalTarget(portal: PortalConfig, path = ''): { ok: boolean; url?: string; error?: string } {
  const raw = String(path || '').trim();
  if (!raw) return { ok: true, url: portal.url };
  try {
    const u = /^https?:\/\//i.test(raw) ? new URL(raw) : new URL(raw, portal.url);
    const base = new URL(portal.url);
    if (u.hostname.toLowerCase() !== base.hostname.toLowerCase() || effectivePort(u) !== effectivePort(base)) {
      return { ok: false, error: 'So e permitido navegar no mesmo host do portal' };
    }
    return { ok: true, url: u.toString() };
  } catch (_) {
    return { ok: false, error: 'Caminho/URL invalido' };
  }
}

export async function genericPortalLogin(portal: PortalConfig, password: string) {
  const started = Date.now();
  const jar: Record<string, string> = {};
  let first = await portalSessionRequest(portal, password, {
    url: portal.url,
    method: 'GET',
    jar,
    basicAuth: false,
  });
  if (first.status === 401 || first.status === 403) {
    const retry = await portalSessionRequest(portal, password, {
      url: portal.url,
      method: 'GET',
      jar,
      basicAuth: true,
    });
    if (retry.status) first = retry;
  }
  if (!first.status) {
    return { ok: false, status: 0, error: first.error || 'Sem resposta do portal', tls_error: first.tls_error, elapsed_ms: Date.now() - started };
  }
  if (first.status === 401 || first.status === 403) {
    return { ok: false, status: first.status, error: `Credenciais invalidas (HTTP ${first.status})`, elapsed_ms: Date.now() - started };
  }
  const pageHtml = first.body || '';
  const finalUrl = first.finalUrl || portal.url;
  const loginPage =
    /\/login(?:$|[?#/])/i.test(finalUrl) ||
    (/type=["']password["']/i.test(pageHtml) && /login|entrar|acessar/i.test(pageHtml));
  if (!loginPage) {
    const spaInfo = detectSpaShell(pageHtml);
    const drm = isDrmHost(finalUrl) || isDrmHost(portal.url);
    const isSpa = drm || spaInfo.spa;
    const links = extractHtmlLinks(pageHtml, finalUrl);
    const elements = extractHtmlElements(pageHtml, finalUrl);
    if (isSpa) {
      const openUrl = finalUrl;
      return {
        ok: true,
        status: first.status,
        authenticated: false,
        spa: true,
        drm,
        mode: 'portal_browser',
        final_url: openUrl,
        open_url: openUrl,
        title: extractHtmlTitle(pageHtml) || portal.name || '',
        snippet: extractHtmlSnippet(pageHtml, 1200),
        links,
        elements,
        functions: [
          { name: 'Abrir no Player/Portal na borda', action: 'portal_browser', url: openUrl },
          { name: 'Extrair video/stream', action: 'stream', path: '' },
        ],
        note: drm
          ? 'Site usa DRM/JS e bloqueia iframe; use o Player/Portal na borda (sem bypass).'
          : 'Pagina SPA; use o Portal Engine/Player para interagir.',
        jar,
        elapsed_ms: Date.now() - started,
      };
    }
    return {
      ok: true,
      status: first.status,
      authenticated: true,
      spa: false,
      drm: false,
      mode: 'native',
      final_url: finalUrl,
      open_url: finalUrl,
      title: extractHtmlTitle(pageHtml),
      snippet: extractHtmlSnippet(pageHtml, 1200),
      links,
      elements,
      jar,
      elapsed_ms: Date.now() - started,
    };
  }
  const forms = extractHtmlForms(pageHtml, first.finalUrl);
  const form = forms.find((f) => f.inputs.some((i: any) => i.type === 'password')) || forms[0];
  if (!form) {
    return { ok: false, status: first.status, error: 'Tela de login detectada, mas nenhum formulario de login foi encontrado', elapsed_ms: Date.now() - started };
  }
  const passInput = form.inputs.find((i: any) => i.type === 'password');
  const userInput =
    form.inputs.find((i: any) => i.type !== 'password' && i.type !== 'hidden' && i.type !== 'submit' && /user|email|login|usuario|cpf|conta/i.test(i.name || '')) ||
    form.inputs.find((i: any) => i.type === 'email' || i.type === 'text');
  const params = new URLSearchParams();
  for (const inp of form.inputs) {
    if (!inp.name) continue;
    if (inp.type === 'hidden') params.append(inp.name, inp.value || '');
    else if (inp.type === 'submit' || inp.type === 'button') continue;
  }
  if (userInput && userInput.name) params.set(userInput.name, portal.username || '');
  if (passInput && passInput.name) params.set(passInput.name, password || '');
  const method = form.method === 'GET' ? 'GET' : 'POST';
  let url = form.action || first.finalUrl;
  let body = '';
  if (method === 'GET') {
    const u = new URL(url);
    params.forEach((v, k) => u.searchParams.set(k, v));
    url = u.toString();
  } else {
    body = params.toString();
  }
  const post = await portalSessionRequest(portal, password, {
    url,
    method,
    body,
    jar,
    basicAuth: false,
    headers: method === 'POST'
      ? { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'text/html,application/xhtml+xml' }
      : { 'Accept': 'text/html,application/xhtml+xml' },
  });
  if (!post.status) {
    return { ok: false, status: 0, error: post.error || 'Falha ao enviar login', elapsed_ms: Date.now() - started };
  }
  const after = await portalSessionRequest(portal, password, { url: portal.url, method: 'GET', jar, basicAuth: false });
  const afterHtml = after.body || '';
  const stillLogin =
    /\/login(?:$|[?#/])/i.test(after.finalUrl || '') ||
    (/type=["']password["']/i.test(afterHtml) && /login|entrar|acessar/i.test(afterHtml));
  if (stillLogin || post.status >= 400) {
    return { ok: false, status: post.status || 0, error: 'Login nao confirmado (o portal voltou para a tela de login)', elapsed_ms: Date.now() - started };
  }
  const afterFinal = after.finalUrl || portal.url;
  const spaInfo = detectSpaShell(afterHtml);
  const drm = isDrmHost(afterFinal) || isDrmHost(portal.url);
  const isSpa = drm || spaInfo.spa;
  return {
    ok: true,
    status: after.status || post.status,
    authenticated: true,
    spa: isSpa,
    drm,
    mode: isSpa ? 'portal_browser' : 'native',
    final_url: afterFinal,
    open_url: afterFinal,
    title: extractHtmlTitle(afterHtml),
    snippet: extractHtmlSnippet(afterHtml, 1500),
    links: extractHtmlLinks(afterHtml, afterFinal),
    elements: extractHtmlElements(afterHtml, afterFinal),
    jar,
    elapsed_ms: Date.now() - started,
  };
}

export async function genericPortalBrowse(portal: PortalConfig, password: string, path = '') {
  const started = Date.now();
  const login = await genericPortalLogin(portal, password);
  if (!login.ok) return login;
  const targetInfo = resolvePortalTarget(portal, path);
  if (!targetInfo.ok || !targetInfo.url) {
    return { ok: false, status: 0, error: targetInfo.error || 'Caminho/URL invalido', elapsed_ms: Date.now() - started };
  }
  const target = targetInfo.url;
  const r = await portalSessionRequest(portal, password, { url: target, method: 'GET', jar: login.jar || {}, basicAuth: false });
  if (!r.status) return { ok: false, status: 0, error: r.error || 'Sem resposta do portal', tls_error: r.tls_error, elapsed_ms: Date.now() - started };
  if (r.status >= 400) return { ok: false, status: r.status, error: `Portal respondeu HTTP ${r.status}`, elapsed_ms: Date.now() - started };
  const html = r.body || '';
  const finalUrl = r.finalUrl || target;
  const spaInfo = detectSpaShell(html);
  const drm = isDrmHost(finalUrl) || isDrmHost(portal.url);
  const isSpa = drm || spaInfo.spa;
  const links = extractHtmlLinks(html, finalUrl);
  const elements = extractHtmlElements(html, finalUrl);
  const forms = extractHtmlForms(html, finalUrl).map((f) => ({
    action: f.action,
    method: f.method,
    fields: f.inputs.filter((i: any) => i.name).map((i: any) => i.name),
  }));
  const media = extractHtmlMedia(html, finalUrl);
  const functions: any[] = links.slice(0, 40).map((l) => ({
    name: l.text,
    path: l.href,
    description: 'Link encontrado na pagina autenticada',
  }));
  if (isSpa) {
    functions.unshift(
      { name: 'Abrir no Player/Portal na borda', action: 'portal_browser', url: finalUrl },
      { name: 'Extrair video/stream', action: 'stream', path: '' },
    );
  }
  return {
    ok: true,
    kind: 'generic',
    authenticated: isSpa ? false : true,
    session_authenticated: !!login.authenticated,
    spa: isSpa,
    drm,
    mode: isSpa ? 'portal_browser' : 'native',
    status: r.status,
    final_url: finalUrl,
    open_url: finalUrl,
    title: extractHtmlTitle(html),
    snippet: extractHtmlSnippet(html, 2000),
    links,
    forms,
    elements,
    media,
    functions,
    note: drm
      ? 'Site usa DRM/JS e bloqueia iframe; use o Player/Portal na borda (sem bypass).'
      : isSpa
        ? 'Pagina SPA; use o Portal Engine/Player para interagir.'
        : '',
    elapsed_ms: Date.now() - started,
  };
}

export async function portalStream(portal: PortalConfig, password: string, path = '', _groupCompanyId?: number | string) {
  const started = Date.now();
  const DRM_CODECS = ['h264', 'vp9', 'av1', 'hevc', 'hdr', 'aac', 'eac3', 'xhe-aac'];
  const DRM_CODEC_NOTE = 'Negociacao automatica de codecs no player oficial (H.264/VP9/AV1/HEVC + AAC/E-AC-3/xHE-AAC).';
  if (isSupportRestPortal(portal)) {
    return {
      ok: true,
      kind: 'support_portal',
      mode: 'portal_browser',
      drm: false,
      open_url: portal.url,
      final_url: portal.url,
      title: portal.name || 'Portal de Chamados',
      direct_url: '',
      hls_url: '',
      dash_url: '',
      embed_url: '',
      candidates: [],
      elements: [],
      note: 'Portal de chamados usa login/API; abra no Player/Portal na borda ou informe uma URL direta de video.',
      elapsed_ms: Date.now() - started,
    };
  }
  const ocs = await nextcloudOcsUser(portal, password);
  if (ocs.ok) {
    const username = ocs.user?.id || portal.username || '';
    const dav = await nextcloudDavList(portal, password, path, username);
    const entries = dav.ok ? dav.entries : [];
    const media = entries.filter(
      (e: any) =>
        !e.is_dir &&
        (/\.(?:mp4|webm|mkv|mov|m4v|mp3|m4a|wav|ogg|flac|m3u8|mpd)$/i.test(e.name || '') ||
          /^(?:video|audio)\//i.test(e.content_type || '')),
    );
    const cleanPath = String(path || '').replace(/^\/+|\/+$/g, '');
    return {
      ok: true,
      kind: 'nextcloud',
      mode: 'portal_browser',
      drm: false,
      open_url: portal.url,
      final_url: portal.url,
      title: 'Nextcloud - ' + (ocs.user?.displayname || username),
      direct_url: '',
      hls_url: '',
      dash_url: '',
      embed_url: '',
      candidates: media.map((e: any) => ({
        name: e.name,
        path: (cleanPath ? cleanPath + '/' : '') + e.name,
        size: e.size,
        content_type: e.content_type,
        kind: /\.m3u8$/i.test(e.name) ? 'hls' : /\.mpd$/i.test(e.name) ? 'dash' : 'file',
      })),
      files_count: media.length,
      dav_ok: !!dav.ok,
      elements: [],
      note: 'Arquivos de midia do Nextcloud; use o Portal Engine/Player para abrir com a sessao autenticada.',
      elapsed_ms: Date.now() - started,
    };
  }
  if (ocs.auth_error) {
    return { ok: false, status: ocs.status, error: ocs.error, elapsed_ms: Date.now() - started };
  }
  const targetInfo = resolvePortalTarget(portal, path);
  if (!targetInfo.ok || !targetInfo.url) {
    return { ok: false, status: 0, error: targetInfo.error || 'Caminho/URL invalido', elapsed_ms: Date.now() - started };
  }
  const target = targetInfo.url;
  if (isDrmHost(target) || isDrmHost(portal.url)) {
    const g = await genericPortalBrowse(portal, password, path);
    return {
      ok: true,
      kind: 'generic',
      mode: 'portal_browser',
      drm: true,
      open_url: g.final_url || target,
      final_url: g.final_url || target,
      title: g.title || portal.name || '',
      direct_url: '',
      hls_url: '',
      dash_url: '',
      embed_url: '',
      candidates: [],
      elements: (g.elements || []).slice(0, 60),
      snippet: g.snippet || '',
      note: 'Servico usa DRM e bloqueia iframe; abra no player oficial na borda (sem bypass).',
      codecs: DRM_CODECS,
      codec_hints: DRM_CODECS,
      video_codec: '',
      audio_codec: '',
      codec_note: DRM_CODEC_NOTE,
      elapsed_ms: Date.now() - started,
    };
  }
  const login = await genericPortalLogin(portal, password);
  if (!login.ok) return login;
  const r = await portalSessionRequest(portal, password, { url: target, method: 'GET', jar: login.jar || {}, basicAuth: false });
  if (!r.status) {
    return { ok: false, status: 0, error: r.error || 'Sem resposta do portal', tls_error: r.tls_error, elapsed_ms: Date.now() - started };
  }
  if (r.status >= 400) {
    return { ok: false, status: r.status, error: `Portal respondeu HTTP ${r.status}`, elapsed_ms: Date.now() - started };
  }
  const html = r.body || '';
  const finalUrl = r.finalUrl || target;
  const media = extractHtmlMedia(html, finalUrl);
  const spaInfo = detectSpaShell(html);
  const elements = extractHtmlElements(html, finalUrl);
  const mode = media.drm
    ? 'portal_browser'
    : media.hls_url
      ? 'hls'
      : media.dash_url
        ? 'dash'
        : media.direct_url
          ? 'native'
          : media.embed_url
            ? 'embed'
            : 'portal_browser';
  return {
    ok: true,
    kind: 'generic',
    mode,
    drm: !!media.drm,
    status: r.status,
    final_url: finalUrl,
    open_url: finalUrl,
    title: extractHtmlTitle(html),
    direct_url: media.direct_url,
    hls_url: media.hls_url,
    dash_url: media.dash_url,
    embed_url: media.embed_url,
    candidates: media.candidates,
    elements: elements.slice(0, 80),
    snippet: extractHtmlSnippet(html, 1500),
    authenticated: !spaInfo.spa,
    spa: spaInfo.spa,
    note:
      mode === 'portal_browser' && !media.drm
        ? 'Nenhum video direto encontrado no HTML; use o Portal Engine/Player para capturar o stream no navegador.'
        : '',
    codecs: media.drm ? DRM_CODECS : [],
    codec_hints: media.drm ? DRM_CODECS : [],
    video_codec: '',
    audio_codec: '',
    codec_note: media.drm ? DRM_CODEC_NOTE : '',
    elapsed_ms: Date.now() - started,
  };
}

// ---------------------------------------------------------------------------
// Portal de Chamados (API REST SPA) - login e navegacao autenticada via URL
// privada cadastrada pelo usuario no banco/Google Drive (sem URLs fixas).
// ---------------------------------------------------------------------------
const SUPPORT_PORTAL_BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function resolveSupportRestApi(portal: PortalConfig): { origin: string; apiOrigin: string; apiV1: string; host: string; apiHost: string } | null {
  try {
    const u = new URL(portal.url);
    const host = u.hostname.toLowerCase();
    if (!host) return null;
    const apiHost = host.startsWith('api.') ? host : `api.${host}`;
    const apiOrigin = `${u.protocol}//${apiHost}`;
    return { origin: u.origin, apiOrigin, apiV1: `${apiOrigin}/api/v1`, host, apiHost };
  } catch (_) {
    return null;
  }
}

export function isSupportRestPortal(portal: PortalConfig): boolean {
  const k = String((portal as any)?.kind || '').trim().toLowerCase();
  if (k === 'support_portal' || k === 'tickets') return true;
  const rawUrl = String(portal?.url || '');
  return /#\/(?:user\/login|app\/requests)/i.test(rawUrl);
}

function supportPortalHeaders(origin: string, token?: string): Record<string, string> {
  const h: Record<string, string> = {
    'User-Agent': SUPPORT_PORTAL_BROWSER_UA,
    'Accept': 'application/json, text/plain, */*',
    'Origin': origin,
    'Referer': `${origin}/`,
  };
  if (token) h['Authorization'] = 'Bearer ' + token;
  return h;
}

export async function supportPortalApi(
  portal: PortalConfig,
  token: string,
  method: string,
  path: string,
  body?: any,
  opts: { maxBytes?: number; timeoutMs?: number } = {},
) {
  const ep = resolveSupportRestApi(portal);
  if (!ep) return { ok: false, status: 0, error: 'URL do portal invalida' };
  const p = String(path || '').trim();
  const url = /^https?:\/\//i.test(p)
    ? p
    : (p.startsWith('/api/') ? ep.apiOrigin + p : ep.apiV1 + (p.startsWith('/') ? p : '/' + p));
  try {
    const u = new URL(url);
    const h = u.hostname.toLowerCase();
    if (!(h === ep.apiHost || h === ep.host)) {
      return { ok: false, status: 0, error: 'Host nao permitido para este portal' };
    }
  } catch (_) {
    return { ok: false, status: 0, error: 'URL invalida' };
  }
  const headers = supportPortalHeaders(ep.origin, token);
  if (body !== undefined && body !== null) headers['Content-Type'] = 'application/json';
  const r = await portalRequest(portal, '', {
    url,
    method,
    headers,
    body: body !== undefined && body !== null ? (typeof body === 'string' ? body : JSON.stringify(body)) : '',
    auth: false,
    maxBytes: opts.maxBytes || 512 * 1024,
    timeoutMs: opts.timeoutMs || 20000,
  });
  if (!r.status) return { ok: false, status: 0, error: r.error || 'Sem resposta da API do portal', tls_error: r.tls_error };
  let data: any = null;
  try {
    data = r.body ? JSON.parse(r.body) : null;
  } catch (_) {
    data = null;
  }
  if (r.status < 200 || r.status >= 300) {
    const msg =
      (data && (data.message || (Array.isArray(data.errors) ? data.errors.join('; ') : ''))) ||
      (r.status === 401
        ? 'Credenciais invalidas (HTTP 401)'
        : r.status === 403
          ? 'Acesso negado no portal (HTTP 403)'
          : `API do portal respondeu HTTP ${r.status}`);
    return { ok: false, status: r.status, error: msg, data, auth_error: r.status === 401 || r.status === 403 };
  }
  return { ok: true, status: r.status, data, raw: r.body, headers: r.headers };
}

function supportPortalClaims(user: any): Record<string, string> {
  const out: Record<string, string> = {};
  const claims = Array.isArray(user?.claims) ? user.claims : [];
  for (const c of claims) {
    if (!c || !c.type) continue;
    out[String(c.type)] = c.value === undefined || c.value === null ? '' : String(c.value);
  }
  return out;
}

function supportPortalClaim(user: any, type: string): string {
  const claims = Array.isArray(user?.claims) ? user.claims : [];
  const c = claims.find((x: any) => String(x?.type || '').toLowerCase() === type.toLowerCase());
  return c && c.value !== undefined && c.value !== null ? String(c.value) : '';
}

export function supportPortalArray(data: any): any[] {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.items)) return data.items;
  if (data && Array.isArray(data.data)) return data.data;
  if (data && Array.isArray(data.result)) return data.result;
  if (data && typeof data === 'object') return [data];
  return [];
}

export async function supportPortalLogin(portal: PortalConfig, password: string, groupCompanyId?: number | string) {
  const started = Date.now();
  const email = String(portal.username || '').trim();
  if (!email || !password) {
    return { ok: false, status: 0, error: 'Informe login e senha do portal de chamados', elapsed_ms: Date.now() - started };
  }
  const r = await supportPortalApi(portal, '', 'POST', '/auth/login', { email, senha: password, rememberMe: true });
  if (!r.ok) {
    return { ok: false, status: r.status || 0, error: r.error || 'Falha no login do portal', tls_error: r.tls_error, elapsed_ms: Date.now() - started };
  }
  const d = r.data || {};
  let token = String(d.access_token || d.accessToken || d.token || '');
  if (!token) {
    return { ok: false, status: r.status, error: 'Login do portal nao retornou token de acesso', elapsed_ms: Date.now() - started };
  }
  let user = d.user || {};
  let claims = supportPortalClaims(user);
  const rawGroupId = supportPortalClaim(user, 'GroupCompanyId');
  const groupIdNum = rawGroupId && /^\d+$/.test(rawGroupId) ? Number(rawGroupId) : null;
  let multiple = supportPortalClaim(user, 'MultipleGroupCompany') === '1';
  let fullAccess = supportPortalClaim(user, 'FullAccess') === '1';

  let groupCompanies: any[] = [];
  const gc = await supportPortalApi(portal, token, 'GET', '/group-company/my');
  if (gc.ok) groupCompanies = supportPortalArray(gc.data);

  const requested = groupCompanyId !== undefined && groupCompanyId !== null && String(groupCompanyId).trim() !== ''
    ? Number(groupCompanyId)
    : null;
  let selectedId = requested && Number.isFinite(requested) ? requested : groupIdNum;
  if (groupCompanies.length) {
    const ids = groupCompanies.map((g: any) => Number(g.id));
    if (!selectedId || !ids.includes(selectedId)) selectedId = Number(groupCompanies[0].id);
  }
  let groupSwitchError = '';
  if (selectedId && String(selectedId) !== String(groupIdNum || '')) {
    const sw = await supportPortalApi(portal, token, 'POST', '/auth/group-company', { changeToGroupCompanyId: selectedId });
    if (sw.ok && sw.data) {
      const sd = sw.data || {};
      const nextToken = String(sd.access_token || sd.accessToken || sd.token || '');
      if (nextToken) token = nextToken;
      if (sd.user) user = sd.user;
      claims = supportPortalClaims(user);
      multiple = supportPortalClaim(user, 'MultipleGroupCompany') === '1';
      fullAccess = supportPortalClaim(user, 'FullAccess') === '1';
    } else {
      groupSwitchError = sw.error || 'Falha ao selecionar a empresa do grupo';
    }
  }
  let projects: any[] = [];
  if (selectedId) {
    const pr = await supportPortalApi(portal, token, 'GET', `/project/${selectedId}`);
    if (pr.ok) projects = supportPortalArray(pr.data);
  }
  let roles: any[] = [];
  if (selectedId) {
    const ro = await supportPortalApi(portal, token, 'GET', `/admin/role/myAllowed?groupCompanyId=${selectedId}`);
    if (ro.ok) roles = supportPortalArray(ro.data);
  }
  return {
    ok: true,
    status: r.status,
    token,
    expires_in: d.expires_in || null,
    user,
    claims,
    group_company_id: selectedId,
    group_switch_error: groupSwitchError,
    has_multiple_group_companies: multiple,
    full_access: fullAccess,
    group_companies: groupCompanies,
    projects,
    roles,
    elapsed_ms: Date.now() - started,
  };
}

function sanitizeSupportPortalUser(user: any) {
  if (!user) return null;
  return {
    id: user.id ?? user.userId ?? null,
    userId: user.userId ?? user.id ?? null,
    name: user.name || user.userName || '',
    lastName: user.lastName || '',
    email: user.email || '',
    roleId: user.roleId ?? null,
  };
}

function sanitizeSupportPortalGroupCompany(g: any) {
  if (!g) return null;
  return {
    id: g.id ?? null,
    fantasyName: g.fantasyName || g.name || g.companyName || '',
    companyName: g.companyName || g.fantasyName || g.name || '',
    cnpj: g.cnpj || '',
  };
}

function sanitizeSupportPortalProject(p: any) {
  if (!p) return null;
  return {
    id: p.id ?? null,
    description: p.description || p.name || p.projectName || '',
    urlStatusReport: p.urlStatusReport || '',
  };
}

function sanitizeSupportPortalClient(c: any) {
  if (!c) return null;
  return {
    id: c.id ?? null,
    name: c.fantasyName || c.name || c.clientName || c.companyName || '',
    cnpj: c.cnpj || '',
  };
}

function supportPortalPolicies(login: any): string[] {
  const out = new Set<string>();
  const skip = new Set([
    'sub', 'email', 'jti', 'iat', 'exp', 'nbf', 'aud', 'iss',
    'Email_User', 'Name_User', 'userId', 'GroupCompanyId', 'MultipleGroupCompany',
    'FullAccess', 'ProjectWithFullAccessIds',
  ]);
  const add = (x: any) => {
    if (typeof x === 'string' && x.trim()) out.add(x.trim());
  };
  const addClaim = (c: any) => {
    if (!c) return;
    if (typeof c === 'string') {
      add(c);
      return;
    }
    const name = c.type || c.name;
    if (name && !skip.has(String(name))) add(String(name));
  };
  const roles = Array.isArray(login?.roles) ? login.roles : [];
  for (const r of roles) {
    if (!r) continue;
    if (typeof r === 'string') {
      add(r);
      continue;
    }
    addClaim(r);
    if (Array.isArray(r.claims)) r.claims.forEach(addClaim);
    if (Array.isArray(r.permissions)) r.permissions.forEach((p: any) => add(typeof p === 'string' ? p : p?.name || p?.type));
    if (Array.isArray(r.policies)) r.policies.forEach((p: any) => add(typeof p === 'string' ? p : p?.name || p?.type));
  }
  const claims = Array.isArray(login?.user?.claims) ? login.user.claims : [];
  claims.forEach(addClaim);
  return Array.from(out);
}

const SUPPORT_PORTAL_MENU = [
  { name: 'Dashboard', path: '/app/dashboard', policy: 'ViewBillingDashboard', description: 'Painel inicial do portal' },
  { name: 'Contrato', path: '/app/contract', policy: 'ViewContractDetail', description: 'Contratos do projeto' },
  { name: 'Faturamento', path: '/app/billings', policy: 'ViewBillings', description: 'Faturas e faturamento' },
  { name: 'Validacao de faturamento', path: '/app/billings/list', policy: 'ViewBillingValidations', description: 'Validacoes de faturamento' },
  { name: 'Solicitacoes', path: '/app/sac', policy: 'CreateRequestSac', description: 'Solicitacoes SAC' },
  { name: 'Chamados - Acompanhar', path: '/app/requests/follow', policy: 'FollowRequest', description: 'Acompanhar chamados' },
  { name: 'Chamados - Solicitar', path: '/app/requests', policy: 'CreateRequests', description: 'Abrir chamado' },
  { name: 'Suprimentos - Acompanhar', path: '/app/supplies', policy: 'ViewSupplies', description: 'Acompanhar suprimentos' },
  { name: 'Suprimentos - Solicitar', path: '/app/supplies/request', policy: 'ViewSupplies', description: 'Solicitar suprimentos' },
  { name: 'Despesas', path: '/app/expenses', policy: 'GenerateExpenseReport', description: 'Despesas' },
  { name: 'Equipamentos', path: '/app/printingEquipment', policy: 'ViewEquipments', description: 'Equipamentos de impressao' },
  { name: 'Equipamentos - Solicitar', path: '/app/printingEquipment/request', policy: 'ViewEquipments', description: 'Solicitar equipamento' },
  { name: 'Usuarios', path: '/app/users', policy: 'ViewUsers', description: 'Usuarios do portal' },
  { name: 'Gestao', path: '/app/management', policy: 'ViewUserRoles', description: 'Perfis e permissoes' },
];

const SUPPORT_PORTAL_API_ENDPOINTS = [
  { method: 'GET', path: '/group-company/my', description: 'Empresas do grupo do usuario' },
  { method: 'GET', path: '/project/{groupCompanyId}', description: 'Projetos da empresa (v1)' },
  { method: 'GET', path: '/api/v2/project/{groupCompanyId}', description: 'Todos os projetos da empresa (v2)' },
  { method: 'GET', path: '/admin/role/myAllowed?groupCompanyId={groupCompanyId}', description: 'Perfis e permissoes' },
  { method: 'GET', path: '/client?groupCompanyId={groupCompanyId}', description: 'Clientes da empresa' },
  { method: 'GET', path: '/client/byProject?groupCompanyId={groupCompanyId}&projectId={projectId}', description: 'Clientes do projeto' },
  { method: 'GET', path: '/api/v2/client?company={groupCompanyId}&project={projectId}', description: 'Clientes do projeto (v2)' },
  { method: 'GET', path: '/contract/list/{groupCompanyId}/{projectId}', description: 'Contratos do projeto' },
  { method: 'GET', path: '/contract/list/billing/{groupCompanyId}/{projectId}', description: 'Contratos para faturamento' },
  { method: 'GET', path: '/ticket/my/queue/{groupCompanyId}/{projectId}', description: 'Chamados da fila do usuario' },
  { method: 'GET', path: '/ticket/my/queue/ByCreateDate/{groupCompanyId}/{projectId}/{from}/{to}', description: 'Chamados por data (YYYY-MM-DD)' },
  { method: 'GET', path: '/ticket/message/{ticketId}', description: 'Mensagens do chamado' },
  { method: 'GET', path: '/api/v2/ticketpart/byTicket/{ticketId}', description: 'Pecas do chamado' },
  { method: 'GET', path: '/api/v2/fileattachmentticket/ticket/{ticketId}', description: 'Anexos do chamado' },
  { method: 'GET', path: '/api/v2/ticket/technical/types', description: 'Tipos de chamado tecnico' },
  { method: 'GET', path: '/api/v2/ticket/technical/hardware/issues/{id}', description: 'Problemas de hardware' },
  { method: 'GET', path: '/api/v2/ticket/technical/software/issues/{id}', description: 'Problemas de software' },
  { method: 'GET', path: '/api/v2/ticket/technical/assetmanagement/issues', description: 'Problemas de gestao de ativos' },
  { method: 'GET', path: '/api/v2/ticket/services/available/{groupCompanyId}/{projectId}', description: 'Servicos disponiveis' },
  { method: 'GET', path: '/ticket/slas', description: 'SLAs' },
  { method: 'GET', path: '/supply?projectId={projectId}', description: 'Suprimentos/modelos por projeto' },
  { method: 'GET', path: '/supplyshiped/{groupCompanyId}/{projectId}/{from}/{to}', description: 'Suprimentos enviados por data' },
  { method: 'GET', path: '/api/v2/ticketsupplynew/ByCreateDate/{groupCompanyId}/{projectId}/{from}/{to}', description: 'Solicitacoes de suprimentos' },
  { method: 'GET', path: '/api/v2/ticketsupplydevolution/ByCreateDate/{groupCompanyId}/{projectId}/{from}/{to}', description: 'Devolucoes de suprimentos' },
  { method: 'GET', path: '/api/v2/ticketnewhardware/ByCreateDate/{groupCompanyId}/{projectId}/{from}/{to}', description: 'Solicitacoes de equipamentos' },
  { method: 'GET', path: '/api/v2/ModelOfContractToNewHardware/{groupCompanyId}/{projectId}', description: 'Modelos de equipamentos do contrato' },
  { method: 'GET', path: '/api/v2/product/{groupCompanyId}', description: 'Produtos' },
  { method: 'GET', path: '/api/v2/expenses/bycreatedate/{from}/{to}/{status}', description: 'Despesas por data' },
  { method: 'GET', path: '/billet/{billingId}', description: 'Boleto da fatura' },
  { method: 'GET', path: '/request-billing/supplies-shipment?projectId={projectId}', description: 'Suprimentos para faturamento' },
];

const SUPPORT_PORTAL_ALLOW = [
  /^\/group-company\/my$/,
  /^\/project\/\d+$/,
  /^\/admin\/role\/myAllowed(\?.*)?$/,
  /^\/client(\?.*)?$/,
  /^\/client\/byProject(\?.*)?$/,
  /^\/contract\/list(?:\/billing)?\/\d+\/\d+$/,
  /^\/contract\/\d+\/\d+\/\d+$/,
  /^\/ticket\/my\/queue\/\d+\/\d+$/,
  /^\/ticket\/my\/queue\/ByCreateDate\/\d+\/\d+\/\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}$/,
  /^\/ticket\/message\/\d+$/,
  /^\/ticketpart\/byTicket\/\d+$/,
  /^\/fileattachmentticket\/ticket\/\d+$/,
  /^\/ticket\/technical\/(?:types|hardware\/issues\/\d+|software\/issues\/\d+|assetmanagement\/issues)$/,
  /^\/ticket\/slas$/,
  /^\/ticket\/services\/available\/\d+\/\d+$/,
  /^\/supply(\?.*)?$/,
  /^\/supplyshiped\/\d+\/\d+\/\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}$/,
  /^\/product\/\d+$/,
  /^\/billet\/\d+$/,
  /^\/ticketsupplynew\/ByCreateDate\/\d+\/\d+\/\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}$/,
  /^\/ticketsupplydevolution\/ByCreateDate\/\d+\/\d+\/\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}$/,
  /^\/ticketnewhardware\/ByCreateDate\/\d+\/\d+\/\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}$/,
  /^\/ModelOfContractToNewHardware\/\d+\/\d+$/,
  /^\/expenses\/bycreatedate\/\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}\/\d+$/,
  /^\/request-billing\/supplies-shipment(\?.*)?$/,
  /^\/billing\/(?:summary|validation|detailed|ClientBusinessUnit|BillingByCostPageTotal|additional\/services|additional\/discount|others|dollars|approval-cycles)\/[\d/\-?=&a-zA-Z]*$/,
];

function supportPortalPathAllowed(method: string, relPath: string): boolean {
  if (method !== 'GET') return false;
  return SUPPORT_PORTAL_ALLOW.some((re) => re.test(relPath));
}

async function supportPortalBrowse(portal: PortalConfig, password: string, path = '', groupCompanyId?: number | string) {
  const started = Date.now();
  const login = await supportPortalLogin(portal, password, groupCompanyId);
  if (!login.ok) return login;
  const token = login.token;
  const gcId = login.group_company_id;
  let clients: any[] = [];
  if (gcId) {
    const cl = await supportPortalApi(portal, token, 'GET', `/client?groupCompanyId=${gcId}`);
    if (cl.ok) clients = supportPortalArray(cl.data);
  }
  const policies = supportPortalPolicies(login);
  const functions = SUPPORT_PORTAL_MENU
    .filter((f) => !policies.length || login.full_access || policies.includes(f.policy))
    .map((f) => ({ ...f, url: (resolveSupportRestApi(portal)?.origin || '') + '/#' + f.path }));
  const gcName = login.group_companies
    .map((g: any) => sanitizeSupportPortalGroupCompany(g))
    .find((g: any) => Number(g?.id) === Number(gcId))?.fantasyName || '';
  return {
    ok: true,
    kind: 'support_portal',
    authenticated: true,
    status: login.status,
    final_url: portal.url,
    title: 'Portal de Chamados',
    user: sanitizeSupportPortalUser(login.user),
    group_company_id: gcId,
    group_company_name: gcName,
    group_switch_error: login.group_switch_error || '',
    has_multiple_group_companies: login.has_multiple_group_companies,
    full_access: login.full_access,
    group_companies: login.group_companies.map(sanitizeSupportPortalGroupCompany).filter(Boolean),
    projects: login.projects.map(sanitizeSupportPortalProject).filter(Boolean),
    clients: clients.slice(0, 40).map(sanitizeSupportPortalClient).filter(Boolean),
    clients_total: clients.length,
    roles: login.roles.slice(0, 50),
    policies,
    functions,
    api_endpoints: SUPPORT_PORTAL_API_ENDPOINTS,
    links: functions.map((f) => ({ text: f.name, href: f.url })),
    snippet:
      'Login realizado no portal de chamados.' +
      (gcName ? ` Empresa: ${gcName}.` : '') +
      ` Projetos: ${login.projects.length}. Funcoes disponiveis: ${functions.length}.` +
      (path ? ` Caminho solicitado: ${path}.` : ''),
    elapsed_ms: Date.now() - started,
  };
}

export async function supportPortalSearchClients(
  portal: PortalConfig,
  password: string,
  query = '',
  groupCompanyId?: number | string,
) {
  const started = Date.now();
  const login = await supportPortalLogin(portal, password, groupCompanyId);
  if (!login.ok) return login;
  const gcId = login.group_company_id;
  if (!gcId) return { ok: false, status: 0, error: 'Empresa do grupo nao identificada' };
  const r = await supportPortalApi(portal, login.token, 'GET', `/client?groupCompanyId=${gcId}`);
  if (!r.ok) return { ok: false, status: r.status || 0, error: r.error, elapsed_ms: Date.now() - started };
  const all = supportPortalArray(r.data);
  const norm = (s: any) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const q = String(query || '').trim();
  const nq = norm(q);
  const qDigits = q.replace(/\D/g, '');
  const matches = all.filter((c: any) => {
    if (!nq) return true;
    const name = norm(c.fantasyName || c.name || c.clientName || c.companyName || '');
    const cnpj = String(c.cnpj || '').replace(/\D/g, '');
    if (name.includes(nq)) return true;
    if (qDigits && cnpj.includes(qDigits)) return true;
    return String(c.id ?? '') === q;
  }).slice(0, 25).map(sanitizeSupportPortalClient).filter(Boolean);
  return {
    ok: true,
    status: r.status,
    kind: 'support_portal',
    group_company_id: gcId,
    query: q,
    clients: matches,
    total: all.length,
    elapsed_ms: Date.now() - started,
  };
}

export async function supportPortalExec(
  portal: PortalConfig,
  password: string,
  opts: { method?: string; path?: string; query?: any; body?: any; groupCompanyId?: number | string } = {},
) {
  const started = Date.now();
  const login = await supportPortalLogin(portal, password, opts.groupCompanyId);
  if (!login.ok) return login;
  const method = String(opts.method || 'GET').toUpperCase();
  let path = String(opts.path || '').trim();
  if (!path) return { ok: false, status: 0, error: 'Informe o caminho/funcao do portal de chamados' };
  if (/^https?:\/\//i.test(path)) {
    try {
      const u = new URL(path);
      const epCheck = resolveSupportRestApi(portal);
      if (!epCheck || (u.hostname.toLowerCase() !== epCheck.apiHost && u.hostname.toLowerCase() !== epCheck.host)) {
        return { ok: false, status: 0, error: 'Host nao permitido para o portal de chamados' };
      }
      path = u.pathname + u.search;
    } catch (_) {
      return { ok: false, status: 0, error: 'URL invalida' };
    }
  }
  if (/^v[12]\//i.test(path)) path = '/api/' + path;
  if (!path.startsWith('/api/')) path = '/api/v1' + (path.startsWith('/') ? path : '/' + path);
  if (opts.query && typeof opts.query === 'object') {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(opts.query)) {
      if (v === undefined || v === null || v === '') continue;
      qs.set(k, String(v));
    }
    const q = qs.toString();
    if (q) path += (path.includes('?') ? '&' : '?') + q;
  }
  const rel = path.replace(/^\/api\/v[12]/, '');
  if (!supportPortalPathAllowed(method, rel)) {
    return { ok: false, status: 0, error: 'Funcao nao permitida no portal de chamados: ' + method + ' ' + rel };
  }
  const r = await supportPortalApi(portal, login.token, method, path, opts.body);
  if (!r.ok) return { ok: false, status: r.status || 0, error: r.error, data: r.data, elapsed_ms: Date.now() - started };
  let data = r.data;
  let truncated = false;
  if (Array.isArray(data) && data.length > 80) {
    data = data.slice(0, 80);
    truncated = true;
  }
  return { ok: true, status: r.status, method, path: rel, data, truncated, elapsed_ms: Date.now() - started };
}

export async function portalLogin(portal: PortalConfig, password: string, groupCompanyId?: number | string) {
  const started = Date.now();
  if (isSupportRestPortal(portal)) {
    const r = await supportPortalLogin(portal, password, groupCompanyId);
    if (!r.ok) return r;
    return {
      ok: true,
      status: r.status,
      kind: 'support_portal',
      authenticated: true,
      login_page: false,
      final_url: portal.url,
      title: 'Portal de Chamados',
      user: sanitizeSupportPortalUser(r.user),
      group_company_id: r.group_company_id,
      has_multiple_group_companies: r.has_multiple_group_companies,
      full_access: r.full_access,
      group_companies: r.group_companies.map(sanitizeSupportPortalGroupCompany).filter(Boolean),
      projects: r.projects.map(sanitizeSupportPortalProject).filter(Boolean),
      roles_count: r.roles.length,
      elapsed_ms: r.elapsed_ms || Date.now() - started,
    };
  }
  const ocs = await nextcloudOcsUser(portal, password);
  if (ocs.ok) {
    return {
      ok: true,
      status: ocs.status,
      kind: 'nextcloud',
      authenticated: true,
      login_page: false,
      final_url: portal.url,
      title: 'Nextcloud',
      user: ocs.user,
      elapsed_ms: Date.now() - started,
    };
  }
  if (ocs.auth_error) {
    return { ok: false, status: ocs.status, error: ocs.error, elapsed_ms: Date.now() - started };
  }
  const g = await genericPortalLogin(portal, password);
  if (!g.ok) return g;
  return {
    ok: true,
    status: g.status,
    kind: 'generic',
    authenticated: g.authenticated !== false,
    spa: !!g.spa,
    drm: !!g.drm,
    mode: g.mode || 'native',
    login_page: false,
    final_url: g.final_url,
    open_url: g.open_url || g.final_url,
    title: g.title,
    snippet: g.snippet,
    links: g.links,
    elements: g.elements || [],
    elapsed_ms: g.elapsed_ms || Date.now() - started,
  };
}

export async function portalBrowse(portal: PortalConfig, password: string, path = '', groupCompanyId?: number | string) {
  const started = Date.now();
  if (isSupportRestPortal(portal)) return await supportPortalBrowse(portal, password, path, groupCompanyId);
  const ocs = await nextcloudOcsUser(portal, password);
  if (ocs.ok) {
    const username = ocs.user?.id || portal.username || '';
    const dav = await nextcloudDavList(portal, password, path, username);
    const entries = dav.ok ? dav.entries : [];
    const functions = [
      { name: 'Listar arquivos/pastas', action: 'list_files', path: '<caminho>' },
      { name: 'Abrir pasta', action: 'list_files', path: '<caminho>' },
      { name: 'Consultar pagina', action: 'fetch', path: '<caminho>' },
    ];
    return {
      ok: true,
      kind: 'nextcloud',
      authenticated: true,
      status: ocs.status,
      final_url: portal.url,
      title: 'Nextcloud - ' + (ocs.user?.displayname || username),
      user: ocs.user,
      path: String(path || ''),
      entries,
      total: dav.ok ? dav.total : 0,
      dav_ok: !!dav.ok,
      dav_error: dav.ok ? '' : dav.error || '',
      functions,
      links: entries.map((e: any) => ({
        text: (e.is_dir ? '[Pasta] ' : '[Arquivo] ') + e.name,
        href: portal.url,
        path: (String(path || '').replace(/^\/+|\/+$/g, '') ? String(path).replace(/^\/+|\/+$/g, '') + '/' : '') + e.name,
        is_dir: !!e.is_dir,
      })),
      elapsed_ms: Date.now() - started,
    };
  }
  if (ocs.auth_error) {
    return { ok: false, status: ocs.status, error: ocs.error, elapsed_ms: Date.now() - started };
  }
  const g = await genericPortalBrowse(portal, password, path);
  if (!g.ok) return g;
  return { ...g, elapsed_ms: g.elapsed_ms || Date.now() - started };
}

export async function portalExec(
  portal: PortalConfig,
  password: string,
  opts: { method?: string; path?: string; query?: any; body?: any; groupCompanyId?: number | string } = {},
) {
  if (isSupportRestPortal(portal)) return await supportPortalExec(portal, password, opts);
  return await genericPortalBrowse(portal, password, String(opts.path || ''));
}

// ---------------------------------------------------------------------------
// Acoes de alto nivel
// ---------------------------------------------------------------------------
// Muitos portais (ex.: Netflix) respondem HTTP 500 quando recebem um cabecalho
// Authorization: Basic que nao esperam. Por isso tentamos primeiro sem Basic
// Auth e so repetimos com Basic Auth quando o portal devolve 401/403.
async function portalRequestOptionalBasicAuth(
  portal: PortalConfig,
  password: string,
  opts: {
    url?: string;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    maxBytes?: number;
    timeoutMs?: number;
    followRedirects?: boolean;
  } = {},
): Promise<PortalHttpResult> {
  const first = await portalRequest(portal, password, { ...opts, auth: false });
  if (first.status === 401 || first.status === 403) {
    const retry = await portalRequest(portal, password, { ...opts, auth: true });
    if (retry.status) return retry;
  }
  return first;
}

export async function portalTest(portal: PortalConfig, password: string) {
  const started = Date.now();
  if (isSupportRestPortal(portal)) {
    const r = await supportPortalLogin(portal, password);
    if (!r.ok) {
      return {
        ok: false,
        status: r.status || 0,
        error: r.error || 'Falha no login do portal de chamados',
        tls_error: r.tls_error,
        elapsed_ms: r.elapsed_ms || Date.now() - started,
      };
    }
    const policies = supportPortalPolicies(r);
    const functions = SUPPORT_PORTAL_MENU.filter((f) => !policies.length || r.full_access || policies.includes(f.policy));
    return {
      ok: true,
      status: r.status,
      final_url: portal.url,
      title: 'Portal de Chamados',
      login_page: false,
      authenticated: true,
      kind: 'support_portal',
      user: sanitizeSupportPortalUser(r.user),
      group_companies_count: r.group_companies.length,
      projects_count: r.projects.length,
      functions_count: functions.length,
      elapsed_ms: r.elapsed_ms || Date.now() - started,
    };
  }
  const page = await portalRequestOptionalBasicAuth(portal, password, { method: 'GET', url: portal.url, maxBytes: 256 * 1024 });
  if (!page.status) {
    return { ok: false, status: 0, error: page.error || 'Sem resposta do portal', tls_error: page.tls_error, elapsed_ms: Date.now() - started };
  }
  if (page.status === 401 || page.status === 403) {
    return { ok: false, status: page.status, error: `Credenciais invalidas (HTTP ${page.status})`, elapsed_ms: Date.now() - started };
  }
  if (page.status >= 400) {
    return { ok: false, status: page.status, error: `Portal respondeu HTTP ${page.status}`, elapsed_ms: Date.now() - started };
  }
  const title = extractHtmlTitle(page.body);
  const loginPage = /\/login(?:$|[?#/])/i.test(page.finalUrl) || (/type=["']password["']/i.test(page.body) && /login/i.test(page.body));
  let ocs: any = null;
  let kind = 'generic';
  if (String(portal.kind || 'auto').toLowerCase() !== 'generic') {
    ocs = await nextcloudOcsUser(portal, password);
    if (ocs.ok) kind = 'nextcloud';
    else if (ocs.auth_error) {
      return { ok: false, status: ocs.status, error: ocs.error, elapsed_ms: Date.now() - started };
    }
  }
  let dav: any = null;
  if (kind === 'nextcloud') {
    dav = await nextcloudDavList(portal, password, '', ocs?.user?.id || '');
  }
  const spaInfo = detectSpaShell(page.body);
  const drm = isDrmHost(page.finalUrl || portal.url);
  const isSpa = drm || spaInfo.spa;
  const elements = extractHtmlElements(page.body, page.finalUrl || portal.url);
  const authenticated = kind === 'nextcloud' ? !!ocs?.ok : (!loginPage && page.status < 400 && !isSpa);
  return {
    ok: true,
    status: page.status,
    final_url: page.finalUrl,
    open_url: page.finalUrl,
    title,
    login_page: loginPage,
    authenticated,
    spa: isSpa,
    drm,
    mode: isSpa ? 'portal_browser' : 'native',
    elements_count: elements.length,
    elements: elements.slice(0, 60),
    kind,
    user: ocs?.user || null,
    dav_ok: !!(dav && dav.ok),
    files_count: dav && dav.ok ? dav.total : null,
    server: String(page.headers['server'] || ''),
    content_type: String(page.headers['content-type'] || ''),
    snippet: extractHtmlSnippet(page.body, 400),
    elapsed_ms: Date.now() - started,
  };
}

export async function portalFetch(portal: PortalConfig, password: string, path = '') {
  if (isSupportRestPortal(portal)) {
    const rawPortalPath = String(path || '').trim();
    if (/^\/api\//i.test(rawPortalPath) || /^https?:\/\//i.test(rawPortalPath)) {
      const r = await supportPortalExec(portal, password, { method: 'GET', path: rawPortalPath });
      if (!r.ok) return { ok: false, status: r.status || 0, error: r.error || 'Falha na API do portal', kind: 'support_portal' };
      const text = JSON.stringify(r.data ?? null);
      return {
        ok: true,
        status: r.status,
        kind: 'support_portal',
        final_url: portal.url,
        title: 'Portal de Chamados - ' + (r.path || rawPortalPath),
        login_page: false,
        authenticated: true,
        content_type: 'application/json',
        length: text.length,
        truncated: false,
        data: r.data,
        snippet: text.slice(0, 2000),
      };
    }
    const b = await supportPortalBrowse(portal, password, rawPortalPath);
    if (!b.ok) return b;
    const text = JSON.stringify({
      user: b.user,
      group_company_id: b.group_company_id,
      group_company_name: b.group_company_name,
      projects: b.projects,
      functions: b.functions,
      policies: b.policies,
    });
    return {
      ...b,
      login_page: false,
      content_type: 'application/json',
      length: text.length,
      truncated: false,
      snippet: text.slice(0, 2000),
    };
  }
  let target = portal.url;
  const raw = String(path || '').trim();
  if (raw) {
    let u: URL;
    try {
      u = /^https?:\/\//i.test(raw) ? new URL(raw) : new URL(raw, portal.url);
    } catch (_) {
      return { ok: false, status: 0, error: 'Caminho/URL invalido' };
    }
    const base = new URL(portal.url);
    if (u.hostname.toLowerCase() !== base.hostname.toLowerCase() || effectivePort(u) !== effectivePort(base)) {
      return { ok: false, status: 0, error: 'So e permitido acessar caminhos do mesmo portal' };
    }
    target = u.toString();
  }
  const page = await portalRequestOptionalBasicAuth(portal, password, { method: 'GET', url: target, maxBytes: 256 * 1024 });
  if (!page.status) return { ok: false, status: 0, error: page.error || 'Sem resposta do portal', tls_error: page.tls_error };
  if (page.status === 401 || page.status === 403) return { ok: false, status: page.status, error: `Credenciais invalidas (HTTP ${page.status})` };
  if (page.status >= 400) return { ok: false, status: page.status, error: `Portal respondeu HTTP ${page.status}` };
  const loginPage = /\/login(?:$|[?#/])/i.test(page.finalUrl) || (/type=["']password["']/i.test(page.body) && /login/i.test(page.body));
  return {
    ok: true,
    status: page.status,
    final_url: page.finalUrl,
    title: extractHtmlTitle(page.body),
    login_page: loginPage,
    authenticated: !loginPage,
    content_type: String(page.headers['content-type'] || ''),
    length: page.bodyBytes,
    truncated: page.truncated,
    snippet: extractHtmlSnippet(page.body, 2000),
  };
}
