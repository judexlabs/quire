import { stripMarkdownCode } from './mcp-index.ts';
import type { CheckDiagnostic } from './types.ts';

const PASCAL_JSX_TAG_PATTERN =
  /(?:^|[\s(>*:[,";])(<\/?[A-Z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)*(?=[\s/>]))/;
const ESM_IMPORT_PATTERN =
  /^[ \t]{0,3}import\s+(?:type\s+)?(?:[\w*{}\s,]+\s+from\s+)?['"][^'"]+['"]\s*;?\s*$/;
const ESM_MULTILINE_IMPORT_PATTERN =
  /^[ \t]{0,3}import\s+(?:type\s+)?(?:[\w*{}\s,]+\s+from\s+)?['"][^'"]+['"]/gm;
const ESM_EXPORT_PATTERN =
  /^[ \t]{0,3}export\s+(?:default\b|const\b|let\b|var\b|function\b|class\b|abstract\s+class\b|declare\b|type\b|interface\b|enum\b|async\s+function\b|\{|\*)/;
const MACHINE_PATH_PATTERN =
  /(?:\/Users\/[^/\s"'<>]+\/|\/home\/[^/\s"'<>]+\/|[A-Za-z]:\\Users\\[^\\\s"'<>]+\\)/g;
const LOCALHOST_URL_PATTERN = /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?/gi;

/**
 * Removes HTML comments, `<script>`, `<style>`, and optionally `<pre>`/`<code>` blocks.
 */
export function stripNonContentHtml(html: string, includeCodeBlocks: boolean): string {
  let cleaned = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
  if (!includeCodeBlocks) {
    cleaned = cleaned
      .replace(/<pre\b[^>]*>[\s\S]*?<\/pre>/gi, '')
      .replace(/<code\b[^>]*>[\s\S]*?<\/code>/gi, '');
  }
  return cleaned;
}

/**
 * Scans lowered Markdown or `llms*.txt` output for leaked PascalCase JSX or ESM statements.
 */
export function checkAiTextFile(
  relFile: string,
  content: string,
  diagnostics: CheckDiagnostic[],
): void {
  const masked = stripMarkdownCode(content);
  const maskedLines = masked.split('\n');
  let foundImportLine = false;

  for (let i = 0; i < maskedLines.length; i += 1) {
    const line = maskedLines[i] ?? '';
    const lineNumber = i + 1;

    const jsxMatch = PASCAL_JSX_TAG_PATTERN.exec(line);
    if (jsxMatch !== null) {
      diagnostics.push({
        code: 'QUIRE-AI-001',
        severity: 'error',
        file: relFile,
        line: lineNumber,
        message: `Raw PascalCase JSX tag "${jsxMatch[1]}" leaked into AI artifact "${relFile}".`,
      });
    }

    if (ESM_IMPORT_PATTERN.test(line)) {
      foundImportLine = true;
      diagnostics.push({
        code: 'QUIRE-AI-001',
        severity: 'error',
        file: relFile,
        line: lineNumber,
        message: `ESM import statement leaked into AI artifact "${relFile}".`,
      });
    } else if (ESM_EXPORT_PATTERN.test(line)) {
      diagnostics.push({
        code: 'QUIRE-AI-001',
        severity: 'error',
        file: relFile,
        line: lineNumber,
        message: `ESM export statement leaked into AI artifact "${relFile}".`,
      });
    }
  }

  if (!foundImportLine) {
    ESM_MULTILINE_IMPORT_PATTERN.lastIndex = 0;
    const multiMatch = ESM_MULTILINE_IMPORT_PATTERN.exec(masked);
    if (multiMatch !== null) {
      const lineNumber = masked.slice(0, multiMatch.index).split('\n').length;
      diagnostics.push({
        code: 'QUIRE-AI-001',
        severity: 'error',
        file: relFile,
        line: lineNumber,
        message: `ESM import statement leaked into AI artifact "${relFile}".`,
      });
    }
  }
}

function checkLocalhostMatch(
  relFile: string,
  target: string,
  diagnostics: CheckDiagnostic[],
): void {
  LOCALHOST_URL_PATTERN.lastIndex = 0;
  const localhostMatch = LOCALHOST_URL_PATTERN.exec(target);
  if (localhostMatch !== null) {
    diagnostics.push({
      code: 'QUIRE-HYGIENE-001',
      severity: 'error',
      file: relFile,
      message: `Localhost URL "${localhostMatch[0]}" leaked into built artifact "${relFile}".`,
    });
  }
}

function checkMachinePathMatch(
  relFile: string,
  content: string,
  diagnostics: CheckDiagnostic[],
): void {
  MACHINE_PATH_PATTERN.lastIndex = 0;
  const machineMatch = MACHINE_PATH_PATTERN.exec(content);
  if (machineMatch !== null) {
    diagnostics.push({
      code: 'QUIRE-HYGIENE-001',
      severity: 'error',
      file: relFile,
      message: `Machine filesystem path "${machineMatch[0]}" leaked into built artifact "${relFile}".`,
    });
  }
}

/**
 * Checks built HTML, Markdown, XML, or plain-text output for machine paths and localhost URLs.
 */
export function checkHygiene(
  relFile: string,
  content: string,
  isHtml: boolean,
  diagnostics: CheckDiagnostic[],
): void {
  checkMachinePathMatch(relFile, content, diagnostics);
  const localhostTarget = isHtml ? stripNonContentHtml(content, false) : stripMarkdownCode(content);
  checkLocalhostMatch(relFile, localhostTarget, diagnostics);
}

/**
 * Checks `mcp-index.json` for leaked machine paths and localhost URLs in metadata and doc bodies.
 */
export function checkMcpIndexHygiene(
  relFile: string,
  content: string,
  diagnostics: CheckDiagnostic[],
): void {
  checkMachinePathMatch(relFile, content, diagnostics);
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return;
  }
  const record = parsed as Record<string, unknown>;
  if (typeof record['siteUrl'] === 'string') {
    checkLocalhostMatch(relFile, record['siteUrl'], diagnostics);
  }
  const docs = record['docs'];
  if (!Array.isArray(docs)) {
    return;
  }
  for (const item of docs) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      continue;
    }
    const doc = item as Record<string, unknown>;
    if (typeof doc['url'] === 'string') {
      checkLocalhostMatch(relFile, doc['url'], diagnostics);
    }
    if (typeof doc['markdown'] === 'string') {
      checkLocalhostMatch(relFile, stripMarkdownCode(doc['markdown']), diagnostics);
    }
  }
}
