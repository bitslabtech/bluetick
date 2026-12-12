// The app keeps three separate ioredis clients (rate limiter, OTP store, login lockout). Each one
// registers itself here so the health monitor can check them without importing those modules.
const clients = new Map();

function registerRedis(name, client) {
    if (client) clients.set(name, client);
}

const getRedisClients = () => [...clients.entries()].map(([name, client]) => ({ name, client }));

module.exports = { registerRedis, getRedisClients };
