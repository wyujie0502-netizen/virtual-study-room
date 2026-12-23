const crypto = require('crypto');

// 去掉了容易看错的 I / L / O / 0 / 1 等字符
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function randomCode(length = 6) {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  }
  return out;
}

function randomInviteToken() {
  return crypto.randomBytes(16).toString('hex');
}

module.exports = { CODE_ALPHABET, randomCode, randomInviteToken };