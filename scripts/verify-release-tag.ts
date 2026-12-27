import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const PUBLISH_ORDER: readonly (readonly [packageName: string, packageDir: string])[] =
  Object.freeze([
    ['@judexlabs/quire', 'packages/quire'],
    ['@judexlabs/quire-preset-judex', 'packages/preset-judex'],
  ]);

const PACKAGE_DIRS: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(PUBLISH_ORDER),
);

const SEMVER_RE =
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

const SINGLE_TAG_RE = /^(@judexlabs\/[a-z0-9-]+)@(.+)$/;

export interface ReleaseTagInfo {
  readonly mode: 'unified' | 'single';
  readonly packages: readonly string[];
  readonly version: string;
  readonly isPrerelease: boolean;
  readonly distTag: 'latest' | 'next';
  readonly isLatestRelease: boolean;
}

export interface VerifiedReleaseTag extends ReleaseTagInfo {
  readonly releaseNotes: string;
}

interface CliOptions {
  readonly tag: string;
  readonly rootDir: string;
  readonly githubOutput: string;
  readonly notesOut: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function readJsonRecord(rootDir: string, relativePath: string): Record<string, unknown> {
  const fullPath = path.resolve(rootDir, relativePath);
  const raw = readFileSync(fullPath, 'utf8');
  const parsed: unknown = JSON.parse(raw);
  if (!isRecord(parsed)) {
    throw new Error(`Expected JSON object in ${relativePath}`);
  }
  return parsed;
}

/**
 * Parses a unified (`v<semver>`) or single-package (`@judexlabs/<pkg>@<semver>`)
 * release tag into ordered package publish metadata.
 */
export function parseReleaseTag(tag: string): ReleaseTagInfo {
  if (tag.length === 0 || tag.trim() !== tag) {
    throw new Error(`Invalid release tag: ${tag}`);
  }

  if (tag.startsWith('v')) {
    const version = tag.slice(1);
    const semverMatch = SEMVER_RE.exec(version);
    if (!semverMatch) {
      throw new Error(`Invalid SemVer version in unified release tag "${tag}": ${version}`);
    }
    const isPrerelease = Boolean(semverMatch[1]);
    return {
      mode: 'unified',
      packages: PUBLISH_ORDER.map(([name]) => name),
      version,
      isPrerelease,
      distTag: isPrerelease ? 'next' : 'latest',
      isLatestRelease: !isPrerelease,
    };
  }

  const tagMatch = SINGLE_TAG_RE.exec(tag);
  if (!tagMatch?.[1] || !tagMatch[2]) {
    throw new Error(
      `Invalid release tag format (expected v<semver> or @judexlabs/<pkg>@<semver>): ${tag}`,
    );
  }

  const packageName = tagMatch[1];
  const version = tagMatch[2];
  if (!Object.hasOwn(PACKAGE_DIRS, packageName)) {
    throw new Error(`Unknown package in release tag: ${packageName}`);
  }

  const semverMatch = SEMVER_RE.exec(version);
  if (!semverMatch) {
    throw new Error(`Invalid SemVer version in release tag "${tag}": ${version}`);
  }

  const isPrerelease = Boolean(semverMatch[1]);
  return {
    mode: 'single',
    packages: [packageName],
    version,
    isPrerelease,
    distTag: isPrerelease ? 'next' : 'latest',
    isLatestRelease: !isPrerelease && packageName === '@judexlabs/quire',
  };
}

function verifyPackageJson(
  rootDir: string,
  packageDir: string,
  packageName: string,
  version: string,
): void {
  const relativePath = `${packageDir}/package.json`;
  const pkg = readJsonRecord(rootDir, relativePath);

  if (pkg['name'] !== packageName) {
    throw new Error(
      `Package name mismatch in ${relativePath}: expected "${packageName}", found "${String(pkg['name'])}"`,
    );
  }
  if (pkg['private'] === true) {
    throw new Error(
      `Package in ${relativePath} is marked "private": true and cannot be published.`,
    );
  }
  if (pkg['version'] !== version) {
    throw new Error(
      `Version mismatch in ${relativePath}: expected "${version}", found "${String(pkg['version'])}"`,
    );
  }
}

function extractChangelogSection(rootDir: string, version: string, packageDir?: string): string {
  const pkgChangelog = packageDir !== undefined ? `${packageDir}/CHANGELOG.md` : undefined;
  const relativePath =
    pkgChangelog !== undefined && existsSync(path.resolve(rootDir, pkgChangelog))
      ? pkgChangelog
      : 'CHANGELOG.md';
  const raw = readFileSync(path.resolve(rootDir, relativePath), 'utf8');

  const lines = raw.split(/\r?\n/);
  const headingRe = new RegExp(`^##\\s+\\[${escapeRegExp(version)}\\](?:\\s+-\\s+.*|\\s*)$`);
  const nextSectionRe = /^##\s+\[/;
  const linkRefRe = /^\s*\[[^\]]+\]:\s+\S+/;

  const startIdx = lines.findIndex((line) => headingRe.test(line.trimEnd()));
  if (startIdx === -1) {
    throw new Error(`Missing "## [${version}]" section in ${relativePath}`);
  }

  const headingLine = (lines[startIdx] ?? '').trimEnd();
  const sectionLines: string[] = [];

  for (let i = startIdx + 1; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (nextSectionRe.test(line)) {
      break;
    }
    sectionLines.push(line);
  }

  while (sectionLines.length > 0) {
    const tail = (sectionLines[sectionLines.length - 1] ?? '').trim();
    if (tail.length === 0 || linkRefRe.test(tail)) {
      sectionLines.pop();
    } else {
      break;
    }
  }

  while (sectionLines.length > 0 && (sectionLines[0] ?? '').trim().length === 0) {
    sectionLines.shift();
  }

  const body = sectionLines.join('\n').trim();
  if (body.length === 0) {
    throw new Error(`Release notes section "## [${version}]" in ${relativePath} is empty.`);
  }

  return `${headingLine}\n\n${body}`;
}

/**
 * Verifies release tag syntax, package manifest version alignment, and
 * non-empty Keep-a-Changelog release notes.
 */
export function verifyReleaseTag(options: {
  readonly tag: string;
  readonly rootDir?: string;
}): VerifiedReleaseTag {
  const parsed = parseReleaseTag(options.tag);
  const resolvedRoot = path.resolve(options.rootDir ?? process.cwd());

  if (parsed.mode === 'unified') {
    const rootPkg = readJsonRecord(resolvedRoot, 'package.json');
    if (rootPkg['version'] !== parsed.version) {
      throw new Error(
        `Version mismatch in package.json: expected "${parsed.version}", found "${String(rootPkg['version'])}"`,
      );
    }
    for (const [pkgName, pkgDir] of PUBLISH_ORDER) {
      verifyPackageJson(resolvedRoot, pkgDir, pkgName, parsed.version);
    }
    const releaseNotes = extractChangelogSection(resolvedRoot, parsed.version);
    return { ...parsed, releaseNotes };
  }

  const pkgName = parsed.packages[0] ?? '';
  const pkgDir = PACKAGE_DIRS[pkgName] ?? '';
  verifyPackageJson(resolvedRoot, pkgDir, pkgName, parsed.version);
  const releaseNotes = extractChangelogSection(resolvedRoot, parsed.version, pkgDir);
  return { ...parsed, releaseNotes };
}

function readFlagValue(argv: readonly string[], index: number, flag: string): string {
  const value = argv[index + 1];
  if (!value) {
    throw new Error(`Missing value for ${flag}`);
  }
  return value;
}

function parseCliArgs(argv: readonly string[]): CliOptions {
  let tag = process.env['GITHUB_REF_NAME'] ?? '';
  let rootDir = process.cwd();
  let githubOutput = '';
  let notesOut = '';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--tag') {
      tag = readFlagValue(argv, i, '--tag');
      i += 1;
    } else if (arg?.startsWith('--tag=')) {
      tag = arg.slice('--tag='.length);
    } else if (arg === '--root' || arg === '--root-dir') {
      rootDir = readFlagValue(argv, i, arg);
      i += 1;
    } else if (arg?.startsWith('--root=')) {
      rootDir = arg.slice('--root='.length);
    } else if (arg?.startsWith('--root-dir=')) {
      rootDir = arg.slice('--root-dir='.length);
    } else if (arg === '--github-output') {
      githubOutput = readFlagValue(argv, i, '--github-output');
      i += 1;
    } else if (arg?.startsWith('--github-output=')) {
      githubOutput = arg.slice('--github-output='.length);
    } else if (arg === '--notes-out') {
      notesOut = readFlagValue(argv, i, '--notes-out');
      i += 1;
    } else if (arg?.startsWith('--notes-out=')) {
      notesOut = arg.slice('--notes-out='.length);
    } else {
      throw new Error(`Unknown argument: ${String(arg)}`);
    }
  }

  return { tag, rootDir, githubOutput, notesOut };
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  try {
    const cliOptions = parseCliArgs(process.argv.slice(2));
    const result = verifyReleaseTag({
      tag: cliOptions.tag,
      rootDir: cliOptions.rootDir,
    });

    if (cliOptions.githubOutput) {
      const outputLines = [
        `mode=${result.mode}`,
        `packages=${result.packages.join(' ')}`,
        `version=${result.version}`,
        `is_prerelease=${String(result.isPrerelease)}`,
        `dist_tag=${result.distTag}`,
        `is_latest_release=${String(result.isLatestRelease)}`,
        '',
      ].join('\n');
      appendFileSync(cliOptions.githubOutput, outputLines, 'utf8');
    }

    if (cliOptions.notesOut) {
      mkdirSync(path.dirname(cliOptions.notesOut), { recursive: true });
      writeFileSync(cliOptions.notesOut, `${result.releaseNotes}\n`, 'utf8');
    }

    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`verify-release-tag error: ${message}\n`);
    process.exitCode = 1;
  }
}
