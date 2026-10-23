import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { explainHostname, matchesWildcard } from '../scripts/lib/hosts.mjs';

describe('explainHostname', () => {
  it('accepts plain lowercase hostnames and punycode labels', () => {
    for (const host of ['play.example.net', 'mc.example.com.br', 'a1.b2.xn--p1ai']) {
      assert.equal(explainHostname(host), null, host);
    }
  });

  it('explains each rejection so that CI output tells the contributor what to change', () => {
    const cases = [
      ['https://play.example.net', 'scheme'],
      ['play.example.net/path', 'path'],
      ['play.example.net:25565', 'port'],
      ['Play.example.net', 'lowercase'],
      ['play.example.net.', 'dot'],
      ['192.168.0.1', 'IP addresses'],
      ['play.example.net server', 'whitespace'],
      ['localhost', 'two labels'],
      ['server.local', 'reserved'],
      ['server.test', 'reserved'],
      ['-bad.example.net', 'invalid characters'],
      ['bad_label.example.net', 'invalid characters'],
      ['ação.example.net', 'invalid characters'],
    ];
    for (const [host, fragment] of cases) {
      const problem = explainHostname(host);
      assert.ok(problem, `${host} should be rejected`);
      assert.match(problem, new RegExp(fragment, 'i'), host);
    }
  });

  it('rejects non-string input', () => {
    assert.equal(explainHostname(42), 'must be a string');
  });
});

describe('matchesWildcard', () => {
  it('matches the domain itself and any subdomain, but not a lookalike suffix', () => {
    assert.equal(matchesWildcard('example.net', 'example.net'), true);
    assert.equal(matchesWildcard('play.example.net', 'example.net'), true);
    assert.equal(matchesWildcard('deep.play.example.net', 'example.net'), true);
    assert.equal(matchesWildcard('notexample.net', 'example.net'), false);
    assert.equal(matchesWildcard('example.net.evil.org', 'example.net'), false);
  });
});
