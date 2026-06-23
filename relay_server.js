/**
 * SecureChat Relay Server
 * ========================
 * Free pe deploy karo — Railway / Render / Glitch pe.
 * Yeh server sirf ciphertext route karta hai — message nahi padh sakta.
 *
 * Deploy kaise karo (Railway — free):
 *   1. railway.app pe account banao
 *   2. "New Project" → "Deploy from GitHub"
 *   3. Is relay/ folder ko GitHub pe push karo
 *   4. Environment variable: PORT automatically milta hai
 *   5. Deploy → URL milega (wss://your-app.up.railway.app/ws)
 *   6. Woh URL RelayClient.kt mein RELAY_URL pe daal do
 *
 * Local test ke liye:
 *   npm install ws
 *   node relay_server.js
 */

const WebSocket = require('ws');
const http      = require('http');

const PORT   = process.env.PORT || 8080;
const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('SecureChat Relay Server 🔐\n');
});

const wss = new WebSocket.Server({ server, path: '/ws' });

// userId → WebSocket map
const clients = new Map();

// Cleanup old connections every 60s
setInterval(() => {
    for (const [uid, ws] of clients.entries()) {
        if (ws.readyState !== WebSocket.OPEN) {
            clients.delete(uid);
            console.log(`Cleaned up disconnected: ${uid}`);
        }
    }
}, 60_000);

wss.on('connection', (ws, req) => {
    const senderIp = req.headers['x-forwarded-for']?.split(',')[0]?.trim()
                  || req.socket.remoteAddress
                  || '';
    let registeredId = null;

    ws.on('message', (raw) => {
        let env;
        try { env = JSON.parse(raw); }
        catch { return; }

        switch (env.type) {

            case 'register':
                // Client apna userId register karta hai
                registeredId = env.from;
                clients.set(registeredId, ws);
                console.log(`Registered: ${registeredId} from ${senderIp}`);
                ws.send(JSON.stringify({ type: 'registered', to: registeredId }));
                break;

            case 'message':
            case 'handshake': {
                // Route to recipient
                const target = clients.get(env.to);
                if (target && target.readyState === WebSocket.OPEN) {
                    // Inject sender IP for handshake (helps with local fallback)
                    const fwd = { ...env, fromIp: senderIp };
                    target.send(JSON.stringify(fwd));
                    console.log(`Routed ${env.type}: ${env.from} → ${env.to}`);
                } else {
                    // Recipient offline
                    ws.send(JSON.stringify({
                        type: 'error',
                        reason: 'recipient_offline',
                        to: env.to
                    }));
                }
                break;
            }

            case 'pong':
                // keep-alive pong, ignore
                break;

            default:
                console.warn(`Unknown type: ${env.type}`);
        }
    });

    ws.on('close', () => {
        if (registeredId) {
            clients.delete(registeredId);
            console.log(`Disconnected: ${registeredId}`);
        }
    });

    ws.on('error', (err) => {
        console.error(`WS error [${registeredId}]:`, err.message);
    });

    // Send ping every 30s
    const pingInterval = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
        } else {
            clearInterval(pingInterval);
        }
    }, 30_000);
});

server.listen(PORT, () => {
    console.log(`SecureChat Relay running on port ${PORT}`);
    console.log(`WebSocket endpoint: ws://localhost:${PORT}/ws`);
});
