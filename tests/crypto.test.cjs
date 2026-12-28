const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CryptoLesson } = require('../crypto.js');

for (const mode of ['symmetric', 'public']) {
  test(`${mode}: key preparation, sharing, encryption and decryption`, async () => {
    const lesson = new CryptoLesson(mode);
    assert.equal(lesson.phase, 0);
    assert.throws(() => lesson.share(), /Prepare/);
    await assert.rejects(lesson.encrypt('未共有'), /Share/);
    await assert.rejects(lesson.decrypt(), /Encrypt/);
    await lesson.prepare();
    assert.equal(lesson.phase, 1);
    assert.ok(lesson.keyId);
    lesson.share();
    assert.equal(lesson.phase, 2);
    const message = '明日、図書館で会おう。🔑';
    const packet = await lesson.encrypt(message);
    assert.equal(lesson.phase, 3);
    assert.equal(packet.algorithm, mode === 'symmetric' ? 'AES-GCM' : 'RSA-OAEP');
    assert.ok(packet.ciphertext.byteLength > 0);
    assert.equal(await lesson.decrypt(), message);
    assert.equal(lesson.phase, 4);
  });

  test(`${mode}: an unsuitable key is rejected, and the correct key still works`, async () => {
    const lesson = new CryptoLesson(mode);
    await lesson.prepare(); lesson.share(); await lesson.encrypt('内緒の一文');
    const wrongChoice = mode === 'symmetric' ? 'different' : 'public';
    await assert.rejects(lesson.decrypt(wrongChoice), { code: 'KEY_MISMATCH' });
    assert.equal(lesson.phase, 3);
    assert.equal(await lesson.decrypt(), '内緒の一文');
    lesson.retryDecryption();
    assert.equal(lesson.phase, 3);
    assert.equal(await lesson.decrypt(), '内緒の一文');
  });

  test(`${mode}: repeating encryption and editing messages`, async () => {
    const lesson = new CryptoLesson(mode);
    await lesson.prepare(); lesson.share();
    const first = await lesson.encrypt('同じ文章');
    await lesson.decrypt();
    const second = await lesson.encrypt('同じ文章');
    assert.notDeepEqual(new Uint8Array(first.ciphertext), new Uint8Array(second.ciphertext));
    if (mode === 'symmetric') {
      assert.equal(second.iv.length, 12);
      assert.notDeepEqual(first.iv, second.iv);
    }
    assert.equal(await lesson.decrypt(), '同じ文章');
    const id = lesson.keyId;
    lesson.clearMessage();
    assert.equal(lesson.packet, null);
    assert.equal(lesson.phase, 2);
    assert.equal(lesson.keyId, id);
    await lesson.encrypt('新しい文章');
    assert.equal(await lesson.decrypt(), '新しい文章');
  });

  test(`${mode}: input limits and packet copies`, async () => {
    const lesson = new CryptoLesson(mode);
    await lesson.prepare(); lesson.share();
    await assert.rejects(lesson.encrypt(''), { code: 'MESSAGE_LENGTH' });
    await assert.rejects(lesson.encrypt('x'.repeat(191)), { code: 'MESSAGE_LENGTH' });
    await lesson.encrypt('x'.repeat(190));
    const copy = lesson.packet;
    new Uint8Array(copy.ciphertext).fill(0);
    if (copy.iv) copy.iv.fill(0);
    assert.equal(await lesson.decrypt(), 'x'.repeat(190));
  });
}
test('Unknown modes and key selections fail clearly', async () => {
  assert.throws(() => new CryptoLesson('unknown'), TypeError);
  const lesson = new CryptoLesson('public');
  await lesson.prepare(); lesson.share(); await lesson.encrypt('test');
  await assert.rejects(lesson.decrypt('unknown'), TypeError);
});

const { HybridLesson } = require('../crypto.js');
test('hybrid: wrapped session key is recovered before AES encrypts the message', async () => {
  const l = new HybridLesson();
  await assert.rejects(l.encrypt('早すぎる'), /Unwrap/);
  await l.prepare(); l.share();
  const wrapped = await l.wrapSessionKey();
  assert.equal(wrapped.byteLength, 256);
  assert.equal(l.packet, null);
  await assert.rejects(l.encrypt('まだ開封前'), /Unwrap/);
  await l.unwrapSessionKey();
  const p = await l.encrypt('手紙の中身は共通鍵で守る🔑');
  assert.equal(p.algorithm, 'AES-GCM');
  assert.equal(p.iv.length, 12);
  assert.equal(await l.decrypt(), '手紙の中身は共通鍵で守る🔑');
});
test('hybrid: public key cannot unwrap; private RSA key cannot decrypt AES data', async () => {
  const l = new HybridLesson(); await l.prepare(); l.share(); await l.wrapSessionKey();
  await assert.rejects(l.unwrapSessionKey('public'), {code:'KEY_MISMATCH'});
  assert.equal(l.phase, 3);
  await l.unwrapSessionKey(); await l.encrypt('役割分担');
  await assert.rejects(l.decrypt('private'), {code:'KEY_MISMATCH'});
  await assert.rejects(l.decrypt('public'), {code:'KEY_MISMATCH'});
  assert.equal(await l.decrypt(), '役割分担');
});
test('hybrid: packet copies, repeat encryption, message edit and input limits', async () => {
  const l = new HybridLesson(); await l.prepare(); l.share();
  const wrapped = await l.wrapSessionKey(); new Uint8Array(wrapped).fill(0);
  await l.unwrapSessionKey();
  await assert.rejects(l.encrypt(''), {code:'MESSAGE_LENGTH'});
  await assert.rejects(l.encrypt('a'.repeat(191)), {code:'MESSAGE_LENGTH'});
  const first = await l.encrypt('同じ文'); await l.decrypt();
  const second = await l.encrypt('同じ文'); assert.notDeepEqual(first.iv, second.iv);
  const copy = l.packet; copy.iv.fill(0); new Uint8Array(copy.ciphertext).fill(0);
  assert.equal(await l.decrypt(), '同じ文');
  l.clearMessage(); assert.equal(l.packet, null);
  await l.encrypt('変更'); assert.equal(await l.decrypt(), '変更');
});
