import assert from 'node:assert/strict';
import test from 'node:test';
import { browserSpeechConstructor, browserSpeechError, createBrowserRecognition, speechLocales } from '../src/services/browserSpeech.ts';

class FakeRecognition {
  start() {}
  stop() {}
  abort() {}
}

test('maps the three selected languages to browser locale hints', () => {
  assert.deepEqual(speechLocales, { en: 'en-IN', hi: 'hi-IN', mr: 'mr-IN' });
  for (const language of ['en', 'hi', 'mr']) {
    const instance = createBrowserRecognition(FakeRecognition, language, { result() {}, error() {}, end() {} });
    assert.equal(instance.lang, speechLocales[language]);
    assert.equal(instance.continuous, false);
    assert.equal(instance.interimResults, false);
  }
});

test('feature detection handles unsupported and prefixed browsers', () => {
  globalThis.window = {};
  assert.equal(browserSpeechConstructor(), undefined);
  globalThis.window = { webkitSpeechRecognition: FakeRecognition };
  assert.equal(browserSpeechConstructor(), FakeRecognition);
  delete globalThis.window;
});

test('delivers final transcript and safe error messages only through callbacks', () => {
  const results = [];
  const errors = [];
  let ended = false;
  const instance = createBrowserRecognition(FakeRecognition, 'mr', {
    result: (value) => results.push(value), error: (value) => errors.push(value), end: () => { ended = true; },
  });
  instance.onresult({ resultIndex: 0, results: [
    { isFinal: false, 0: { transcript: 'ignored interim' } },
    { isFinal: true, 0: { transcript: ' मशीन m1 ' } },
  ] });
  instance.onerror({ error: 'not-allowed' });
  instance.onend();
  assert.deepEqual(results, ['मशीन m1']);
  assert.match(errors[0], /permission was denied/i);
  assert.equal(ended, true);
  assert.doesNotMatch(browserSpeechError('private-provider-details'), /private-provider-details/);
});
