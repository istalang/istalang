/**
 * The scanner's diagnostics, codes 1000–1999.
 *
 * Every scanner error still yields a token of the intended kind, with a best-effort value, so the
 * parser sees the structure the author meant and reports no cascade of follow-up errors.
 */

import { defineDiagnostics } from '../../foundation/diagnostics/catalog.ts';

export const scannerDiagnostics = defineDiagnostics('scanner', {
  unexpectedCharacter: {
    code: 1001,
    message: (text: string) => `Unexpected character '${text}'.`,
  },
  unterminatedString: {
    code: 1002,
    message: () => 'Unterminated string literal: strings end on the line they start.',
  },
  invalidEscape: {
    code: 1003,
    message: (sequence: string, validEscapes: string) =>
      `Invalid escape sequence '${sequence}'. Valid escapes are ${validEscapes}.`,
  },
  invalidUnicodeEscape: {
    code: 1004,
    message: () => 'A \\u{…} escape takes 1 to 6 hex digits naming a Unicode scalar value.',
  },
  misplacedSeparator: {
    code: 1005,
    message: () => "A numeric separator '_' must stand between two digits.",
  },
  missingDigits: {
    code: 1006,
    message: (prefix: string) => `Expected digits after '${prefix}'.`,
  },
  invalidDigit: {
    code: 1007,
    message: (digit: string, base: string) => `'${digit}' is not a digit of a ${base} literal.`,
  },
  invalidNumericSuffix: {
    code: 1008,
    message: (suffix: string) =>
      `Unknown suffix '${suffix}' on a number. Durations take ms, s, m, h or d.`,
  },
  fractionalDuration: {
    code: 1009,
    message: () => 'A duration takes an integer magnitude, as in 90m rather than 1.5h.',
  },
  tabIndentation: {
    code: 1010,
    message: () => 'Indentation must use spaces, not tabs.',
  },
  unterminatedTemplate: {
    code: 1011,
    message: () => 'Unterminated template: no ` closes it.',
  },
  unterminatedTemplateValue: {
    code: 1012,
    message: () => "Unterminated template value: no '}' closes it.",
  },
  unterminatedRawString: {
    code: 1013,
    message: () => 'Unterminated triple-quoted string: no """ closes it.',
  },
  templateNestingTooDeep: {
    code: 1014,
    message: (limit: number) =>
      `Templates nest more than ${limit} deep here; this value is read as text.`,
  },

  unterminatedRegex: {
    code: 1015,
    message: () => 'A regex literal must close with / on the same line.',
  },
  invalidRegexFlag: {
    code: 1016,
    message: (flag: string) =>
      flag === 'g'
        ? "Use findAll or replaceAll for all matches. A Regex takes no 'g' flag."
        : `Unknown regex flag '${flag}'. The available flags are i, m and s.`,
  },
  invalidHexEscape: {
    code: 1017,
    message: () => 'A \\x escape takes exactly two hex digits.',
  },
  ambiguousNul: {
    code: 1018,
    message: () =>
      'Octal escapes are not supported. Use \\x00 to write NUL before a decimal digit.',
  },
  duplicateRegexFlag: {
    code: 1019,
    message: (flag: string) => `Duplicate regex flag '${flag}'.`,
  },
});
