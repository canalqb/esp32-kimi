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

export function extractHtmlSnippet(html: string, max = 1200): string {
  const text = String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return decodeHtmlEntities(text).slice(0, max);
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
// Acoes de alto nivel
// ---------------------------------------------------------------------------
export async function portalTest(portal: PortalConfig, password: string) {
  const started = Date.now();
  const page = await portalRequest(portal, password, { method: 'GET', url: portal.url, maxBytes: 256 * 1024 });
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
  const authenticated = kind === 'nextcloud' ? !!ocs?.ok : (!loginPage && page.status < 400);
  return {
    ok: true,
    status: page.status,
    final_url: page.finalUrl,
    title,
    login_page: loginPage,
    authenticated,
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
  const page = await portalRequest(portal, password, { method: 'GET', url: target, maxBytes: 256 * 1024 });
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
