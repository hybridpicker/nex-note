// The address the packaged app serves itself at. Browser storage (library, settings) belongs to one
// origin, port included, so the port has to be the same on every start: a random one gives an empty
// library each time. Both ports lie below the ranges macOS and Linux hand out to other programs.

const net = require('node:net');
const { RELEASE_CHANNEL } = require('./channel.cjs');

const RELEASE_PORT = 27417;
const DEVELOPER_PORT = 27418;

function appPort(channel, env = process.env) {
  // For tests that run beside an installed app.
  const override = Number(env.NEX_NOTE_APP_PORT);
  if (Number.isInteger(override) && override > 1023 && override < 65536) return override;
  return channel === RELEASE_CHANNEL ? RELEASE_PORT : DEVELOPER_PORT;
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}

/** The previous run may still be closing its server: wait for the port before giving up. */
async function waitForFreePort(port, { timeoutMs = 6000, intervalMs = 200 } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await isPortFree(port)) return true;
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => { setTimeout(resolve, intervalMs); });
  }
}

module.exports = { DEVELOPER_PORT, RELEASE_PORT, appPort, isPortFree, waitForFreePort };
