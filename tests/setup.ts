// Bun loads .env into tests too; a deployment's settings must not change what they check.
for (const name of ["PUBLIC_HOST", "ALLOWED_EMAILS", "SESSION_IDLE_HOURS", "SESSION_MAX_DAYS", "LOGIN_LIMIT", "SESSION_DIR", "STATE_DIRECTORY"]) delete process.env[name];
