// Accepts HL7 messages from laboratory analysers over MLLP (TCP) and passes them to VITALS.
// Set MLLP_API_KEY (an interface key with "Send laboratory results"). Optional: MLLP_PORT, MLLP_HOST.
import net from 'node:net';

const { MLLP_API_KEY: key, MLLP_PORT = '2575', MLLP_HOST = '127.0.0.1', APP_BASE_URL = 'http://localhost:3000' } = process.env;
if (!key) { console.error('Set MLLP_API_KEY in .env. Create the key under Interfaces.'); process.exit(1); }
const START = 0x0b, END = 0x1c, CR = 0x0d, MAX = 1_000_000;

net.createServer(socket => {
  let buffer = Buffer.alloc(0), queue = Promise.resolve();
  socket.setTimeout(10 * 60_000, () => socket.destroy());
  socket.on('error', () => socket.destroy());
  socket.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    if (buffer.length > MAX) { console.error('Message too large, connection closed.'); socket.destroy(); return; }
    for (;;) {
      const s = buffer.indexOf(START), e = buffer.indexOf(Buffer.from([END, CR]), s + 1);
      if (s < 0 || e < 0) break;
      const message = buffer.subarray(s + 1, e).toString('utf8');
      buffer = buffer.subarray(e + 2);
      queue = queue.then(async () => {
        try {
          const res = await fetch(`${APP_BASE_URL}/api/interfaces/hl7`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'text/plain; charset=utf-8' }, body: message, signal: AbortSignal.timeout(30_000) });
          if (!res.ok) throw new Error(`VITALS answered ${res.status}`);
          socket.write(Buffer.concat([Buffer.from([START]), Buffer.from(await res.text()), Buffer.from([END, CR])]));
        } catch (err) { console.error(err.message); socket.destroy(); } // No reply: the analyser keeps the message and tries again.
      });
    }
  });
}).listen(Number(MLLP_PORT), MLLP_HOST, () => console.log(`Listening for HL7 on ${MLLP_HOST}:${MLLP_PORT}`));
