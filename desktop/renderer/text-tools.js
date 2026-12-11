/**
 * Text helpers for the OMEGA editor: syntax highlighting and converting
 * between text offsets and the line/column positions OMEGA reports.
 *
 * Plain functions with no DOM access, so they run both in the window
 * (as `window.OmegaText`) and in Node tests (via require).
 *
 * Columns count Unicode code points, matching the OMEGA lexer: an emoji
 * is one column even though it is two UTF-16 units in a JS string.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.OmegaText = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // One alternative per token kind; checked in this order at each position
  // (so '//' is a comment, not two divisions). Strings may be unterminated
  // so half-typed code still highlights sensibly.
  const TOKEN_PATTERN = new RegExp(
    [
      '(//[^\\n]*)', // 1: comment
      '("(?:[^"\\\\\\n]|\\\\.)*"?)', // 2: string
      '(\\d+(?:\\.\\d+)?)', // 3: number
      '([A-Za-z_][A-Za-z0-9_]*)', // 4: word
      '(==|!=|<=|>=|[+\\-*/=<>&,])', // 5: operator
      '([()])', // 6: parenthesis
    ].join('|'),
    'g',
  );

  function escapeHtml(text) {
    return text.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  }

  /**
   * Return HTML for `source` with tokens wrapped in <span class="tok-…">.
   *
   * @param {string} source
   * @param {object} language
   * @param {string[]} language.keywords  Usable keywords (create, when, and …).
   * @param {string[]} [language.literals] Keyword values (true, false).
   * @param {string[]} [language.reserved] Reserved, not yet implemented.
   */
  function highlight(source, language) {
    const keywords = new Set(language.keywords);
    const literals = new Set(language.literals || []);
    const reserved = new Set(language.reserved || []);
    let html = '';
    let last = 0;

    TOKEN_PATTERN.lastIndex = 0;
    let match;
    while ((match = TOKEN_PATTERN.exec(source)) !== null) {
      html += escapeHtml(source.slice(last, match.index));
      const text = match[0];
      let kind;
      if (match[1] !== undefined) kind = 'comment';
      else if (match[2] !== undefined) kind = 'string';
      else if (match[3] !== undefined) kind = 'number';
      else if (match[4] !== undefined) {
        if (keywords.has(text)) kind = 'keyword';
        else if (literals.has(text)) kind = 'literal';
        else if (reserved.has(text)) kind = 'reserved';
        else kind = 'name';
      } else if (match[5] !== undefined) kind = 'operator';
      else kind = 'paren';
      html += `<span class="tok-${kind}">${escapeHtml(text)}</span>`;
      last = match.index + text.length;
    }
    html += escapeHtml(source.slice(last));
    return html;
  }

  /**
   * Offset into `text` of a 1-based line and column (columns in code
   * points). Positions past the end of a line or the text are clamped.
   */
  function offsetAt(text, line, column) {
    let offset = 0;
    for (let current = 1; current < line; current += 1) {
      const newline = text.indexOf('\n', offset);
      if (newline === -1) return text.length;
      offset = newline + 1;
    }
    for (let current = 1; current < column; current += 1) {
      if (offset >= text.length || text[offset] === '\n') break;
      offset += text.codePointAt(offset) > 0xffff ? 2 : 1;
    }
    return offset;
  }

  /** 1-based { line, column } of an offset into `text` (columns in code points). */
  function positionAt(text, offset) {
    const before = text.slice(0, offset);
    const lineStart = before.lastIndexOf('\n') + 1;
    const line = before.split('\n').length;
    const column = Array.from(before.slice(lineStart)).length + 1;
    return { line, column };
  }

  /** Number of lines in `text` (an empty text has one line). */
  function lineCount(text) {
    let count = 1;
    for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) count += 1;
    return count;
  }

  return { highlight, offsetAt, positionAt, lineCount, escapeHtml };
});
