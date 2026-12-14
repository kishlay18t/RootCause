// A tiny module that only sets NODE_ENV=test for each worker process
// (globalSetup runs in its own context and cannot reach worker env vars)
process.env.NODE_ENV = "test";
