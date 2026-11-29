import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { loadEnv, runnerImport } from 'vite';

import type * as GramJs from '../src/lib/gramjs';

import { version } from '../package.json';

const GRAMJS_ENTRY = './src/lib/gramjs/index.ts';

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

  // GramJS imports app modules that read `import.meta.env`, so it is loaded through Vite
  const { module: { TelegramClient, extensions, sessions } } = await runnerImport<typeof GramJs>(GRAMJS_ENTRY, {
    configFile: false,
    logLevel: 'error',
  });
  extensions.Logger.setLevel('warn');

  const session = new sessions.CallbackSession(undefined, () => undefined);
  const client = new TelegramClient(session, apiId, apiHash, {
    deviceModel: `Node.js ${process.version}`,
    systemVersion: process.platform,
    appVersion: `${version} CLI`,
    useWSS: true,
  });

  await client.start({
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
    qrCode: () => Promise.resolve(),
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
