export default {
    testEnvironment: "node",
    transform: {},
    testTimeout: 15000,
    // Sets NODE_ENV=test in every Jest worker process
    setupFiles: ["./tests/jest.env.js"],
    // globalSetup: runs once before all suites; does schema reset + live SELECT current_database() guard
    globalSetup: "./tests/jest.setup.js",
    // globalTeardown: closes shared pool once after all suites
    globalTeardown: "./tests/jest.teardown.js"
};
