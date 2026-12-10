/**
 * Makes a user a catalog admin, or takes it away:
 *   yarn admin:grant someone@example.com
 *   yarn admin:grant someone@example.com --revoke
 * Reads DATABASE_URL from .env. There is deliberately no API for this.
 */
import pg from 'pg';

const args = process.argv.slice(2);
const revoke = args.includes('--revoke');
const email = args.find((a) => !a.startsWith('--'))?.trim().toLowerCase();
if (!email) {
  console.error('Usage: yarn admin:grant <email> [--revoke]');
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set (expected in .env)');
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const { rows } = await client.query<{ email: string; is_admin: boolean }>(
    'update users set is_admin = $2, updated_at = now() where lower(email) = $1 returning email, is_admin',
    [email, !revoke],
  );
  if (!rows.length) {
    console.error(`No user with email ${email}. Sign up first.`);
    process.exitCode = 1;
  } else {
    console.log(
      `${rows[0].email} is ${rows[0].is_admin ? 'now a catalog admin' : 'no longer a catalog admin'}.`,
    );
  }
} finally {
  await client.end();
}
