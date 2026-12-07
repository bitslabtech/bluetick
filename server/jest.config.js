/**
 * Jest configuration for the server test suite (#54).
 *
 * - roots: only ./tests, so stray *.test.js under plugins/, uploads/ or public/ are never run.
 * - testEnvironment node: these are backend/unit tests, no DOM.
 * - clearMocks: reset mock state between tests so suites can't leak into each other.
 * - The suite is designed to run without a live DB or network (see tests/outboundGateway.test.js);
 *   `npm test` runs it with --runInBand so order-sensitive/stateful suites stay deterministic in CI.
 */
module.exports = {
    testEnvironment: 'node',
    roots: ['<rootDir>/tests'],
    testMatch: ['**/*.test.js'],
    clearMocks: true,
};
