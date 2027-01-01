import { RESERVED_SUFFIXES } from './constants.mjs';

const HOSTNAME = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

/**
 * Explains why a hostname cannot be used as an address, or returns null when it is valid.
 * The messages are written for a contributor reading CI output, so they name the fix.
 *
 * @param {unknown} value
 * @returns {string | null}
 */
export function explainHostname(value) {
  if (typeof value !== 'string') return 'must be a string';
  if (/^[a-z][a-z0-9+.-]*:\/\//.test(value)) return 'must not include a scheme such as https://';
  if (value.includes('/')) return 'must not include a path';
  if (value.includes(':')) return 'must not include a port (use the default Minecraft port) or an IPv6 literal';
  if (/\s/.test(value)) return 'must not contain whitespace';
  if (value !== value.toLowerCase()) return `must be lowercase (use "${value.toLowerCase()}")`;
  if (value.endsWith('.')) return 'must not end with a dot';
  if (/^[0-9.]+$/.test(value)) return 'IP addresses are not allowed; use a hostname';
  if (value.length > 253) return 'is longer than 253 characters';
  if (!value.includes('.')) return 'must contain at least two labels, for example play.example.net';
  if (RESERVED_SUFFIXES.some((suffix) => value.endsWith(suffix))) return 'uses a reserved local or test suffix';
  if (!HOSTNAME.test(value)) return 'contains invalid characters or an invalid label; non-ASCII names must be punycode (xn--)';
  return null;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidHostname(value) {
  return explainHostname(value) === null;
}

/**
 * True when `hostname` belongs to the wildcard `domain`: equal to it, or a subdomain of it.
 * Both arguments are expected to be already validated lowercase hostnames.
 *
 * @param {string} hostname
 * @param {string} domain
 */
export function matchesWildcard(hostname, domain) {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}
