(function (scope) {
  'use strict';
  let sequence = 0;
  const MODES = new Set(['symmetric', 'public']);

  class CryptoLesson {
    #mode;
    #phase = 0;
    #recipientKeys = null;
    #senderKey = null;
    #packet = null;
    #id = '';

    constructor(mode) {
      if (!MODES.has(mode)) throw new TypeError('Unknown lesson mode');
      this.#mode = mode;
    }

    get mode() { return this.#mode; }
    get phase() { return this.#phase; }
    get keyId() { return this.#id; }
    get packet() {
      if (!this.#packet) return null;
      return {
        ciphertext: this.#packet.ciphertext.slice(0),
        iv: this.#packet.iv?.slice(0) ?? null,
        algorithm: this.#mode === 'symmetric' ? 'AES-GCM' : 'RSA-OAEP',
      };
    }

    async prepare() {
      if (this.#phase !== 0) throw new Error('Keys already prepared');
      if (!scope.crypto?.subtle) throw new Error('Web Crypto is unavailable');
      const symmetric = this.#mode === 'symmetric';
      this.#recipientKeys = await scope.crypto.subtle.generateKey(
        symmetric ? { name: 'AES-GCM', length: 256 } : {
          name: 'RSA-OAEP', modulusLength: 2048,
          publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256',
        },
        false, ['encrypt', 'decrypt'],
      );
      this.#id = String(++sequence).padStart(2, '0');
      this.#phase = 1;
    }

    share() {
      if (this.#phase !== 1) throw new Error('Prepare keys before sharing');
      // One page represents two people. No actual network transfer happens here.
      this.#senderKey = this.#mode === 'symmetric'
        ? this.#recipientKeys : this.#recipientKeys.publicKey;
      this.#phase = 2;
    }

    clearMessage() {
      if (this.#phase >= 2) {
        this.#packet = null;
        this.#phase = 2;
      }
    }

    retryDecryption() {
      if (this.#phase === 4) this.#phase = 3;
    }

    async encrypt(message) {
      if (this.#phase < 2) throw new Error('Share the encryption key first');
      const bytes = new TextEncoder().encode(message);
      if (!bytes.length || bytes.length > 190) {
        const error = new Error('短い文章を入力してください（UTF-8で190バイトまで）。');
        error.code = 'MESSAGE_LENGTH';
        throw error;
      }
      const symmetric = this.#mode === 'symmetric';
      // A fresh random 96-bit IV is generated on EVERY AES-GCM encryption.
      const iv = symmetric ? scope.crypto.getRandomValues(new Uint8Array(12)) : null;
      const ciphertext = await scope.crypto.subtle.encrypt(
        symmetric ? { name: 'AES-GCM', iv } : { name: 'RSA-OAEP' },
        this.#senderKey, bytes,
      );
      this.#packet = { ciphertext, iv };
      this.#phase = 3;
      return this.packet;
    }

    async decrypt(choice = 'correct') {
      if (this.#phase < 3 || !this.#packet) throw new Error('Encrypt a message first');
      const symmetric = this.#mode === 'symmetric';
      if (!['correct', symmetric ? 'different' : 'public'].includes(choice)) {
        throw new TypeError('Unknown key choice');
      }
      let key = symmetric ? this.#recipientKeys : this.#recipientKeys.privateKey;
      if (choice === 'different') {
        key = await scope.crypto.subtle.generateKey(
          { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
        );
      } else if (choice === 'public') {
        // This key has only the encrypt usage; Web Crypto rejects decrypt().
        key = this.#recipientKeys.publicKey;
      }
      try {
        const decrypted = await scope.crypto.subtle.decrypt(
          symmetric ? { name: 'AES-GCM', iv: this.#packet.iv } : { name: 'RSA-OAEP' },
          key, this.#packet.ciphertext,
        );
        this.#phase = 4;
        return new TextDecoder().decode(decrypted);
      } catch (cause) {
        if (choice !== 'correct' && ['OperationError', 'InvalidAccessError'].includes(cause.name)) {
          const error = new Error('The selected key cannot decrypt this message', { cause });
          error.code = 'KEY_MISMATCH';
          throw error;
        }
        throw cause;
      }
    }
  }

  // Educational key transport: RSA protects a session key; AES protects messages.
  // This is not a TLS handshake and does not authenticate the public key.
  class HybridLesson {
    #pair; #public; #sender; #receiver; #wrapped; #packet; #phase = 0;
    get phase() { return this.#phase; }
    get wrappedPacket() { return this.#wrapped?.slice(0) ?? null; }
    get packet() { return this.#packet ? { algorithm: 'AES-GCM', ciphertext: this.#packet.ciphertext.slice(0), iv: this.#packet.iv.slice(0) } : null; }
    async prepare() {
      if (this.#phase !== 0) throw new Error('Keys already prepared');
      this.#pair = await scope.crypto.subtle.generateKey({name:'RSA-OAEP',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},false,['wrapKey','unwrapKey']);
      this.#phase = 1;
    }
    share() {
      if (this.#phase !== 1) throw new Error('Prepare keys first');
      this.#public = this.#pair.publicKey; this.#phase = 2;
    }
    async wrapSessionKey() {
      if (this.#phase !== 2) throw new Error('Share the public key first');
      const key = await scope.crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt','decrypt']);
      const wrapped = await scope.crypto.subtle.wrapKey('raw',key,this.#public,{name:'RSA-OAEP'});
      this.#sender = key; this.#wrapped = wrapped; this.#phase = 3;
      return this.wrappedPacket;
    }
    async unwrapSessionKey(choice = 'correct') {
      if (this.#phase !== 3) throw new Error('Wrap the session key first');
      if (!['correct','public'].includes(choice)) throw new TypeError('Unknown key choice');
      try {
        this.#receiver = await scope.crypto.subtle.unwrapKey('raw',this.#wrapped,choice === 'public' ? this.#public : this.#pair.privateKey,{name:'RSA-OAEP'},{name:'AES-GCM'},false,['encrypt','decrypt']);
        this.#phase = 4;
      } catch (cause) { this.#rethrow(cause, choice); }
    }
    clearMessage() { if (this.#phase >= 4) { this.#packet = null; this.#phase = 4; } }
    async encrypt(message) {
      if (this.#phase < 4) throw new Error('Unwrap the session key first');
      const bytes = new TextEncoder().encode(message);
      if (!bytes.length || bytes.length > 190) { const e = new Error('短い手紙を入力してください。'); e.code = 'MESSAGE_LENGTH'; throw e; }
      const iv = scope.crypto.getRandomValues(new Uint8Array(12));
      const ciphertext = await scope.crypto.subtle.encrypt({name:'AES-GCM',iv},this.#sender,bytes);
      this.#packet = {ciphertext,iv}; this.#phase = 5; return this.packet;
    }
    async decrypt(choice = 'correct') {
      if (this.#phase < 5) throw new Error('Encrypt a message first');
      if (!['correct','private','public'].includes(choice)) throw new TypeError('Unknown key choice');
      try {
        const key = choice === 'correct' ? this.#receiver : choice === 'private' ? this.#pair.privateKey : this.#public;
        const bytes = await scope.crypto.subtle.decrypt({name:'AES-GCM',iv:this.#packet.iv},key,this.#packet.ciphertext);
        this.#phase = 6; return new TextDecoder().decode(bytes);
      } catch (cause) { this.#rethrow(cause, choice); }
    }
    #rethrow(cause, choice) {
      if (choice !== 'correct' && ['OperationError','InvalidAccessError'].includes(cause.name)) { const e = new Error('The selected key cannot open this item',{cause}); e.code = 'KEY_MISMATCH'; throw e; }
      throw cause;
    }
  }
  const api = { CryptoLesson, HybridLesson };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else scope.CryptoHandsOn = api;
})(globalThis);
