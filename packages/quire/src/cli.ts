#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { runQuireBuild } from './runner/build.ts';
import { runQuireCheckCommand } from './runner/check.ts';
import { runQuireDev } from './runner/dev.ts';
import { runQuireInit } from './runner/init.ts';
import { runQuirePreview } from './runner/preview.ts';

const HELP_TEXT = [
  'Usage: quire <command> [options]',
  '',
  'Commands:',
  '  dev [--port <n>] [--host <h>] [--base <path>]     Start local development server with HMR',
  '  build [--base <path>]                             Build static or server output into dist/',
  '  preview [--port <n>] [--host <h>]                 Preview built output locally',
  '  check [--source-only | --built] [--json]          Run deterministic source and build checks',
  '  init                                              Scaffold a minimal L0 docs site',
  '',
].join('\n');

function parsePort(raw: string | undefined): number | undefined {
  if (raw === undefined) {
    return undefined;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65_535) {
    throw new Error(`Invalid port value: "${raw}". Expected an integer between 0 and 65535.`);
  }
  return parsed;
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    strict: true,
    options: {
      port: { type: 'string' },
      host: { type: 'string' },
      base: { type: 'string' },
      'source-only': { type: 'boolean' },
      built: { type: 'boolean' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });

  const command = positionals[0];
  if (values.help || command === undefined) {
    console.log(HELP_TEXT);
    return command === undefined && !values.help ? 1 : 0;
  }

  switch (command) {
    case 'dev': {
      await runQuireDev({
        ...(values.port !== undefined ? { port: parsePort(values.port) } : {}),
        ...(values.host !== undefined ? { host: values.host } : {}),
        ...(values.base !== undefined ? { base: values.base } : {}),
      });
      return 0;
    }
    case 'build': {
      await runQuireBuild(values.base !== undefined ? { base: values.base } : undefined);
      return 0;
    }
    case 'preview': {
      await runQuirePreview({
        ...(values.port !== undefined ? { port: parsePort(values.port) } : {}),
        ...(values.host !== undefined ? { host: values.host } : {}),
      });
      return 0;
    }
    case 'check': {
      if (values['source-only'] && values.built) {
        throw new Error('Cannot combine --source-only and --built.');
      }
      const mode = values['source-only'] ? 'source' : values.built ? 'built' : 'all';
      return await runQuireCheckCommand({
        mode,
        ...(values.json ? { json: true } : {}),
        ...(values.base !== undefined ? { base: values.base } : {}),
      });
    }
    case 'init': {
      await runQuireInit();
      return 0;
    }
    default: {
      console.error(`Unknown command: "${command}".\n\n${HELP_TEXT}`);
      return 1;
    }
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
