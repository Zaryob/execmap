import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { Lexer } from 'marked';
import { summaries, sections, labOrder } from './catalog.mjs';
export const escapeHtml = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export function slugify(text) {
  return String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section';
}
export function parseContent(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!match) throw new Error('Missing frontmatter');
  const metadata = Object.fromEntries(match[1].split(/\r?\n/).filter(Boolean).map(line => {
    const colon = line.indexOf(':');
    if (colon < 1) throw new Error('Invalid frontmatter');
    return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()];
  }));
  if (!metadata.title) throw new Error('Missing title');
  return { ...metadata, markdown: raw.slice(match[0].length) };
}
export function plainText(markdown) {
  const collect = tokens => tokens.map(token => {
    if (token.type === 'space') return '';
    if (token.type === 'code' || token.type === 'codespan') return token.text;
    if (token.type === 'table') return [...token.header, ...token.rows.flat()].map(cell => collect(cell.tokens)).join(' ');
    if (token.items) return collect(token.items);
    if (token.tokens) return collect(token.tokens);
    return (token.text || '').replace(/^\[!(NOTE|WARNING)\]\s*/, '');
  }).join(' ');
  return collect(Lexer.lex(markdown)).replace(/\s+/g, ' ').trim();
}

export function descriptionText(text, length = 155) {
  const clean = String(text).replace(/\s+/g, ' ').trim();
  if (clean.length <= length) return clean;
  const boundary = clean.lastIndexOf(' ', length - 1);
  // Keep an unusually long identifier intact rather than split it.
  const nextSpace = clean.indexOf(' ', length);
  const end = boundary > 0 ? boundary : (nextSpace < 0 ? clean.length : nextSpace);
  return clean.slice(0, end).trimEnd() + (end < clean.length ? '…' : '');
}

export async function loadPages(root, { language = 'en' } = {}) {
  async function walk(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    const files = await Promise.all(entries.map(entry => entry.isDirectory() ? walk(path.join(dir, entry.name)) : (entry.name.endsWith('.md') ? [path.join(dir, entry.name)] : [])));
    return files.flat();
  }
  const files = (await walk(root)).sort();
  return Promise.all(files.map(async file => {
    const id = path.relative(root, file).replaceAll(path.sep, '/').replace(/\.md$/, '');
    const slug = id.split('/').at(-1);
    const parsed = parseContent(await readFile(file, 'utf8'));
    const text = plainText(parsed.markdown);
    const code = [];
    const headings = [];
    const collectFields = tokens => {
      for (const token of tokens) {
        if (token.type === 'code') code.push(token.text);
        if (token.type === 'heading') headings.push(plainText(token.text));
        if (token.tokens) collectFields(token.tokens);
        if (token.items) collectFields(token.items);
      }
    };
    collectFields(Lexer.lex(parsed.markdown));
    const group = sections.find(section => section.pages.includes(slug));
    const kind = id.startsWith('laboratuvarlar/') ? 'laboratuvar' : id.startsWith('rehberler/') ? 'rehber' : 'sayfa';
    const summary = (language === 'en' && summaries[slug]) || parsed.description || text.replace(parsed.title, '').trim();
    return { ...parsed, id, slug, text, code: code.join(' '), headings: headings.join(' '), kind, group: group?.key || kind, section: group?.name || (kind === 'laboratuvar' ? 'Labs' : 'Reference'), description: descriptionText(summary), minutes: Math.max(2, Math.ceil(text.split(/\s+/).length / 190)), order: group ? sections.indexOf(group) * 100 + group.pages.indexOf(slug) : labOrder.indexOf(slug) };
  }));
}
export function normalizeBase(value = '/execmap') {
  if (value === '' || value === '/') return '';
  if (!/^\/[a-zA-Z0-9_/-]+\/?$/.test(value) || value.includes('..') || value.includes('//')) throw new Error('Invalid SITE_BASEURL');
  return value.replace(/\/$/, '');
}
// Section indexes (`x/index`) are addressed by their directory URL, as GitHub Pages serves both.
export function pageUrl(id, base = '') {
  if (id === 'index') return `${base}/`;
  if (id.endsWith('/index')) return `${base}/${id.slice(0, -'index'.length)}`;
  return `${base}/${id}.html`;
}
export function rewriteLink(href, pageId, base, pageIds, pageAddress = id => pageUrl(id, base)) {
  if (/^(https?:|mailto:)/i.test(href) || href.startsWith('#')) return href;
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) throw new Error(`Unsupported link: ${href}`);
  const match = href.match(/^([^?#]*)(.*)$/);
  if (!match[1].endsWith('.md')) return href;
  const id = path.posix.normalize(path.posix.join(path.posix.dirname(pageId), match[1])).replace(/\.md$/, '');
  if (!pageIds.has(id)) throw new Error(`Broken content link: ${pageId} -> ${href}`);
  return pageAddress(id) + match[2];
}
