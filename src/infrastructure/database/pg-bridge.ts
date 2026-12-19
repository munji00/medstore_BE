import dns from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';
import { logger } from '../../observability/logger.js';

export interface ResolvedDatabaseConnection {
  url: string;
  target: string;
  close: () => Promise<void>;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0']);

export function formatDatabaseUrl(rawUrl: string): string {
  if (!rawUrl) return rawUrl;
  const parts = rawUrl.split('@');
  if (parts.length > 2) {
    const hostPart = parts.pop();
    const credPart = parts.join('%40');
    return `${credPart}@${hostPart}`;
  }
  return rawUrl;
}

export function formatDbTarget(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    return `${url.hostname}:${url.port || '5432'}${url.pathname}`;
  } catch {
    return 'unknown-db-target';
  }
}

function canConnectTcp(host: string, port: number, family: 4 | 6, timeoutMs = 800): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port, family, timeout: timeoutMs });
    const done = (ok: boolean) => {
      socket.destroy();
      resolve(ok);
    };
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

function isSslRequestPacket(chunk: Buffer): boolean {
  return chunk.length === 8 && chunk.readInt32BE(0) === 8 && chunk.readInt32BE(4) === 80877103;
}

function openRemotePgStream(
  ipv4: string,
  port: number,
  servername: string,
  sslMode: string
): Promise<net.Socket | tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: ipv4, port, family: 4, timeout: 10000 });

    const fail = (err: Error) => {
      socket.destroy();
      reject(err);
    };

    socket.once('timeout', () => fail(new Error(`PostgreSQL IPv4 connection timed out (${ipv4}:${port})`)));
    socket.once('error', fail);

    socket.once('connect', () => {
      socket.setTimeout(0);
      if (sslMode === 'disable') {
        socket.removeListener('error', fail);
        return resolve(socket);
      }

      const sslReq = Buffer.alloc(8);
      sslReq.writeInt32BE(8, 0);
      sslReq.writeInt32BE(80877103, 4);
      socket.write(sslReq);

      socket.once('data', (resp) => {
        const flag = resp.toString('utf8', 0, 1);
        if (flag === 'S') {
          const strictVerify = sslMode === 'verify-ca' || sslMode === 'verify-full';
          const tlsSocket = tls.connect(
            { socket, servername, rejectUnauthorized: strictVerify },
            () => {
              socket.removeListener('error', fail);
              resolve(tlsSocket);
            }
          );
          tlsSocket.once('error', fail);
        } else if (flag === 'N') {
          if (sslMode === 'require' || sslMode === 'verify-ca' || sslMode === 'verify-full') {
            return fail(new Error(`Server does not support SSL required by sslmode=${sslMode}`));
          }
          socket.removeListener('error', fail);
          resolve(socket);
        } else {
          fail(new Error(`Unexpected PostgreSQL SSL negotiation byte: ${flag}`));
        }
      });
    });
  });
}

async function startPgIpv4TlsBridge(
  ipv4: string,
  port: number,
  servername: string,
  sslMode: string
): Promise<{ localPort: number; close: () => Promise<void> }> {
  const activeSockets = new Set<net.Socket>();

  const server = net.createServer((localSocket) => {
    activeSockets.add(localSocket);
    localSocket.on('close', () => activeSockets.delete(localSocket));
    localSocket.on('error', () => localSocket.destroy());

    const buffered: Buffer[] = [];
    let remote: net.Socket | tls.TLSSocket | null = null;

    const onInitialData = (chunk: Buffer) => {
      if (buffered.length === 0 && isSslRequestPacket(chunk)) {
        // Loopback leg stays plaintext inside 127.0.0.1; outbound leg handles real TLS+SNI
        localSocket.write('N');
        return;
      }
      buffered.push(chunk);
      localSocket.pause();
    };

    localSocket.on('data', onInitialData);

    openRemotePgStream(ipv4, port, servername, sslMode)
      .then((stream) => {
        if (localSocket.destroyed) {
          stream.destroy();
          return;
        }
        remote = stream;
        localSocket.removeListener('data', onInitialData);
        for (const buf of buffered) {
          stream.write(buf);
        }
        buffered.length = 0;
        localSocket.pipe(stream);
        stream.pipe(localSocket);
        localSocket.resume();

        stream.on('error', () => localSocket.destroy());
        stream.on('close', () => localSocket.destroy());
        localSocket.on('close', () => stream.destroy());
      })
      .catch((err) => {
        logger.debug(`[DB] Bridge outbound error for ${servername}:${port}: ${err.message}`);
        localSocket.destroy();
      });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  // Allow CLI scripts/tests to exit naturally if not explicitly closed
  server.unref();
  const addr = server.address() as net.AddressInfo;

  return {
    localPort: addr.port,
    close: () =>
      new Promise<void>((resolve) => {
        for (const s of activeSockets) s.destroy();
        server.close(() => resolve());
      })
  };
}

/**
 * Prepares any PostgreSQL URL (local, Neon, AWS RDS, Supabase, Render, etc.) for Prisma:
 * - Preserves `@` inside passwords.
 * - Sets `pgbouncer=true` automatically on known transaction-pooler endpoints if unset.
 * - Keeps direct connections unchanged when reachable (localhost, IPv4-only, or working IPv6).
 * - If a dual-stack remote host has unreachable IPv6 (causing Prisma Rust engine P1001 timeouts)
 *   while IPv4 is reachable, starts a transparent in-process IPv4+TLS(SNI) loopback bridge.
 */
export async function resolveDatabaseConnection(
  rawUrl: string,
  options: { forMigration?: boolean } = {}
): Promise<ResolvedDatabaseConnection> {
  const formatted = formatDatabaseUrl(rawUrl);
  const noopClose = async () => {};
  const target = formatDbTarget(formatted);

  if (!formatted) {
    return { url: formatted, target, close: noopClose };
  }

  let url: URL;
  try {
    url = new URL(formatted);
  } catch {
    return { url: formatted, target, close: noopClose };
  }

  // For migrations against Neon pooled URLs, switch to Neon's direct endpoint when no DIRECT_URL is provided
  if (
    options.forMigration &&
    url.hostname.endsWith('.neon.tech') &&
    url.hostname.includes('-pooler.')
  ) {
    url.hostname = url.hostname.replace('-pooler.', '.');
    url.searchParams.delete('pgbouncer');
  } else if (!options.forMigration && url.hostname.includes('-pooler.') && !url.searchParams.has('pgbouncer')) {
    url.searchParams.set('pgbouncer', 'true');
  }

  const host = url.hostname;
  const port = Number(url.port || 5432);
  const realTarget = `${host}:${port}${url.pathname}`;

  if (LOCAL_HOSTS.has(host) || net.isIP(host) !== 0) {
    return { url: url.toString(), target: realTarget, close: noopClose };
  }

  try {
    const v6 = await dns.lookup(host, { family: 6 }).catch(() => null);
    if (!v6) {
      return { url: url.toString(), target: realTarget, close: noopClose };
    }

    const v6Ok = await canConnectTcp(v6.address, port, 6, 800);
    if (v6Ok) {
      return { url: url.toString(), target: realTarget, close: noopClose };
    }

    const v4 = await dns.lookup(host, { family: 4 }).catch(() => null);
    if (!v4) {
      return { url: url.toString(), target: realTarget, close: noopClose };
    }

    const v4Ok = await canConnectTcp(v4.address, port, 4, 2500);
    if (!v4Ok) {
      return { url: url.toString(), target: realTarget, close: noopClose };
    }

    const sslMode = (url.searchParams.get('sslmode') || 'prefer').toLowerCase();
    const bridge = await startPgIpv4TlsBridge(v4.address, port, host, sslMode);

    url.hostname = '127.0.0.1';
    url.port = String(bridge.localPort);
    url.searchParams.set('sslmode', 'disable');
    url.searchParams.delete('channel_binding');
    if (!url.searchParams.has('connect_timeout')) {
      url.searchParams.set('connect_timeout', '15');
    }

    logger.info(
      `[DB] IPv6 unreachable for ${host}:${port}; routing via local IPv4+TLS bridge -> ${v4.address}:${port}`
    );

    return { url: url.toString(), target: realTarget, close: bridge.close };
  } catch (err: any) {
    logger.debug(`[DB] Connection preflight skipped (${err?.message || 'error'}) for ${realTarget}`);
    return { url: url.toString(), target: realTarget, close: noopClose };
  }
}
