import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { loadEnv, runnerImport } from 'vite';

import type * as GramJs from '../src/lib/gramjs';
import type { SessionData } from '../src/lib/gramjs/types';

import { version } from '../package.json';

const GRAMJS_ENTRY = './src/lib/gramjs/index.ts';
const isCopy = process.argv.includes('--copy');

let isOutputMuted = false;
const output = new Writable({
  write(chunk, encoding, cb) {
    if (!isOutputMuted) process.stderr.write(chunk, encoding);
    cb();
  },
});
const rl = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
// GramJS re-prompts after any error, so Ctrl+C and Ctrl+D end the process instead of failing the prompt
rl.on('SIGINT', () => rl.close());
rl.on('close', () => process.exit(1));

// GramJS targets the API web worker and reaches the global scope through `self`
Object.assign(globalThis, { self: globalThis, addEventListener: () => undefined });

void main().then(() => process.exit(0), (err: unknown) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});

async function main() {
  const env = loadEnv('development', process.cwd(), '');
  const apiId = Number(env.TELEGRAM_API_ID);
  const apiHash = env.TELEGRAM_API_HASH;
  if (!apiId || !apiHash) {
    throw new Error('Set `TELEGRAM_API_ID` and `TELEGRAM_API_HASH` in `.env`');
  }
  if (isCopy && !env.TEST_SESSION) {
    throw new Error('Set `TEST_SESSION` to the session to copy');
  }

  // GramJS imports app modules that read `import.meta.env`, so it is loaded through Vite
  const { module: { Api, TelegramClient, extensions, sessions } } = await runnerImport<typeof GramJs>(GRAMJS_ENTRY, {
    configFile: false,
    logLevel: 'error',
  });
  extensions.Logger.setLevel('warn');

  const createClient = (sessionData?: SessionData) => {
    const session = new sessions.CallbackSession(sessionData, () => undefined);
    const client = new TelegramClient(session, apiId, apiHash, {
      deviceModel: `Node.js ${process.version}`,
      systemVersion: process.platform,
      appVersion: `${version} CLI`,
      useWSS: true,
    });
    return { session, client };
  };

  // The copied session approves the QR login of the new one, as a phone scanning the code does
  const approver = isCopy ? createClient(JSON.parse(env.TEST_SESSION) as SessionData).client : undefined;
  await approver?.connect();

  const { session, client } = createClient();
  await client.start({
    initialMethod: approver ? 'qrCode' : 'phoneNumber',
    qrCode: async ({ token }) => {
      await approver!.invoke(new Api.auth.AcceptLoginToken({ token }));
      // The login completes on `UpdateLoginToken`, while resolving would export the next token
      await new Promise(() => undefined);
    },
    phoneNumber: () => rl.question('Phone number: '),
    phoneCode: () => rl.question('Code: '),
    password: (hint) => askHidden(`Cloud password${hint ? ` (hint: ${hint})` : ''}: `),
    firstAndLastNames: () => {
      // eslint-disable-next-line no-console
      console.error('This phone number is not registered');
      process.exit(1);
    },
    onError: (err) => {
      // eslint-disable-next-line no-console
      console.error(err.message);
    },
    webAuthTokenFailed: () => undefined,
    onPasskeyOption: () => undefined,
  });

  const me = await client.getMe();

  // The format of the `TEST_SESSION` environment variable, see `importTestSession`
  // eslint-disable-next-line no-console
  console.log(JSON.stringify({ ...session.getSessionData(), userId: me!.id.toString() }));
}

async function askHidden(query: string) {
  const answerPromise = rl.question(query);
  isOutputMuted = true;
  try {
    return await answerPromise;
  } finally {
    isOutputMuted = false;
    process.stderr.write('\n');
  }
}
