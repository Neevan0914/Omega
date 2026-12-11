'use strict';

/**
 * What the editor needs to know about the language, derived from the
 * lexer's keyword table so highlighting always matches the language.
 */

const { KEYWORDS, LITERAL_KEYWORDS, RESERVED_KEYWORDS } = require('../src/lexer/token');

/**
 * @param {string} version
 * @returns {{ version: string, keywords: string[], literals: string[], reserved: string[] }}
 *   keywords: usable keywords (create, when, and …); literals: true/false;
 *   reserved: kept for future features (none at the moment).
 */
function languageInfo(version) {
  const words = Object.keys(KEYWORDS);
  const reserved = words.filter((word) => RESERVED_KEYWORDS.has(KEYWORDS[word]));
  const literals = words.filter((word) => LITERAL_KEYWORDS.has(KEYWORDS[word]));
  const keywords = words.filter((word) => !reserved.includes(word) && !literals.includes(word));
  return { version, keywords, literals, reserved };
}

module.exports = { languageInfo };
