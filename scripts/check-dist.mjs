// Checks what would be published: relative links that resolve, no outside
// addresses, and nothing that looks like a local path or a personal address.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '../dist'));
const ALLOWED_TYPES = new Set(['.html', '.js', '.css', '.svg']);
// Identifiers inside React and SVG. The page never requests them.
const ALLOWED_URLS = [/^https?:\/\/www\.w3\.org\//, /^https:\/\/react\.dev\/errors\//];
const PRIVATE = [
  [/\/(?:Users|home)\/[\w.-]+/g, 'local path'],
  [/[A-Za-z]:\\Users\\/g, 'local path'],
  [/[\w.+-]+@[\w-]+\.[a-z]{2,}/gi, 'email address'],
  [/\b(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))(?:\.\d{1,3}){2,3}\b/g, 'private network address'],
];

const problems = [];
const files = existsSync(dist)
  ? readdirSync(dist, { recursive: true })
      .map((name) => join(dist, name))
      .filter((path) => statSync(path).isFile())
  : [];
if (!files.length) problems.push(`nothing to check in ${dist}`);

for (const file of files) {
  const name = relative(dist, file);
  if (!ALLOWED_TYPES.has(extname(file))) {
    problems.push(`${name}: unexpected file type`);
    continue;
  }
  const text = readFileSync(file, 'utf8');
  for (const [url] of text.matchAll(/\b(?:https?|wss?):\/\/[^\s"'`<>)\\]+/g)) {
    if (!ALLOWED_URLS.some((allowed) => allowed.test(url))) problems.push(`${name}: outside address ${url}`);
  }
  for (const [pattern, label] of PRIVATE) {
    for (const [match] of text.matchAll(pattern)) problems.push(`${name}: ${label} ${match}`);
  }
}

const index = join(dist, 'index.html');
if (files.includes(index)) {
  const html = readFileSync(index, 'utf8');
  const policy = /http-equiv="Content-Security-Policy" content="default-src (?:'|&#39;)none/;
  if (!policy.test(html)) problems.push('index.html: missing content security policy');
  const links = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
  if (!links.length) problems.push('index.html: loads nothing');
  for (const link of links) {
    if (!link.startsWith('./')) problems.push(`index.html: ${link} is not relative`);
    else if (!existsSync(join(dist, link))) problems.push(`index.html: ${link} does not exist`);
  }
  const worker = files.map((f) => relative(dist, f)).find((f) => /worker.*\.js$/.test(f));
  if (!worker) problems.push('the compression worker was not built');
} else if (files.length) problems.push('index.html is missing');

if (problems.length) {
  console.error(`dist check failed:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`dist check passed: ${files.length} files, relative links, no outside or private addresses`);
