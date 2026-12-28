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

  const api = { CryptoLesson };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else scope.CryptoHandsOn = api;
})(globalThis);
