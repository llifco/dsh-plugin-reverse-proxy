/**
 * node:http ↔ WHATWG fetch bridge for the /api transport (host side of the
 * web carrier; the fetch-shaped handler itself is transport-agnostic).
 *
 * 移植自官方 packages/client/connection/src/http-bridge.ts（rc.1），语义照抄。
 */
import { Readable } from 'node:stream';
/** Default carrier cap for all HTTP RPC bodies: sized for the default
 * aggregate image limit (200 MiB) after base64 expansion plus envelope
 * headroom (~267.7 MiB required), rounded up for slack. The bridge buffers
 * each body in memory, so this cap is also the per-request resident bound. */
export const DEFAULT_MAX_REQUEST_BODY_BYTES = 300 * 1024 * 1024;
/**
 * Bridge one node:http request to the fetch-shaped handler (client close
 * aborts; response bodies stream out chunk by chunk).
 * @param req - incoming node:http request (fully read before dispatch).
 * @param res - node:http response the bridge writes and owns to completion.
 * @param apiHandler - fetch-shaped API carrier the request is dispatched to.
 * @param maxRequestBodyBytes - maximum body bytes buffered before dispatch.
 */
export async function bridge(req, res, apiHandler, maxRequestBodyBytes = DEFAULT_MAX_REQUEST_BODY_BYTES) {
    return bridgeRequest(req, res, apiHandler, undefined, maxRequestBodyBytes);
}
/**
 * 0.3.0 (carrier-neutral-030) bridge: identical to {@link bridge} except the
 * admission Peer is threaded into the handler call, replicating the official
 * `bridge(req, res, fetchHandler, peer, maxRequestBodyBytes)` wiring (the peer
 * lands in RPC handler slot 4 and gates exact Fetch routes to owner-principal
 * peers).
 */
export async function bridgeWithPeer(req, res, apiHandler, peer, maxRequestBodyBytes = DEFAULT_MAX_REQUEST_BODY_BYTES) {
    return bridgeRequest(req, res, apiHandler, peer, maxRequestBodyBytes);
}
async function bridgeRequest(req, res, apiHandler, peer, maxRequestBodyBytes) {
    const abort = new AbortController();
    // Client-disconnect detection MUST hang off the response, not the request:
    // since Node 16, IncomingMessage 'close' fires as soon as the request body is
    // fully consumed (immediately for a bodyless GET), which would abort a
    // streaming response right after open. ServerResponse 'close' fires on connection teardown;
    // writableEnded distinguishes a normal end() from the client going away.
    res.on('close', () => {
        if (!res.writableEnded)
            abort.abort();
    });
    /* v8 ignore next 3 -- `??` arms: node:http always sets url/method on server
    requests; the fields are only optional on the client-side IncomingMessage type */
    const url = new URL(req.url ?? '/', 'http://dsh.internal');
    const method = req.method ?? 'GET';
    const headers = Object.fromEntries(Object.entries(req.headers).filter(([, value]) => typeof value === 'string'));
    const bodyMode = apiHandler.requestBodyMode?.({ method, url }) ?? 'buffered';
    // 对齐官方 0.3.0 bridge：GET/HEAD 即便路由声明 streaming 也按空 body 发。
    const upperMethod = method.toUpperCase();
    const streamingBody = bodyMode === 'streaming' && upperMethod !== 'GET' && upperMethod !== 'HEAD';
    let request;
    if (bodyMode === 'buffered') {
        const declaredLength = req.headers['content-length'];
        if (declaredLength !== undefined && Number(declaredLength) > maxRequestBodyBytes) {
            res.writeHead(413, { connection: 'close' });
            res.end();
            req.destroy();
            return;
        }
        const chunks = [];
        let received = 0;
        for await (const chunk of req) {
            const buffer = chunk;
            received += buffer.byteLength;
            if (received > maxRequestBodyBytes) {
                res.writeHead(413, { connection: 'close' });
                res.end();
                req.destroy();
                return;
            }
            chunks.push(buffer);
        }
        request = new Request(url, {
            method,
            headers,
            ...chunks.length > 0 ? { body: Buffer.concat(chunks) } : {},
            signal: abort.signal,
        });
    }
    else if (streamingBody) {
        request = new Request(url, {
            method,
            headers,
            body: Readable.toWeb(req),
            signal: abort.signal,
            duplex: 'half',
        });
    }
    else {
        request = new Request(url, {
            method,
            headers,
            signal: abort.signal,
        });
    }
    const response = await apiHandler.fetch(request, peer);
    const requestUnread = streamingBody && !req.readableEnded;
    const responseHeaders = Object.fromEntries(response.headers.entries());
    res.writeHead(response.status, requestUnread
        ? { ...responseHeaders, connection: 'close' }
        : responseHeaders);
    if (response.body === null) {
        res.end();
        if (requestUnread)
            req.destroy();
        return;
    }
    for await (const chunk of response.body) {
        // Backpressure: a false return means the socket buffer is full — wait for drain
        // instead of buffering unboundedly (slow or suspended consumers). 'close' also
        // resolves so a mid-wait disconnect can't park this loop forever; the close
        // handler above aborts the handler stream, which then ends the iteration.
        if (abort.signal.aborted)
            continue;
        if (!res.write(chunk) && !res.destroyed) {
            await new Promise((resolve) => {
                const done = () => {
                    res.off('drain', done);
                    res.off('close', done);
                    resolve();
                };
                res.once('drain', done);
                res.once('close', done);
            });
        }
    }
    res.end();
    if (requestUnread)
        req.destroy();
}
