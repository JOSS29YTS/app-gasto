import { hash as argon2Hash, verify as argon2Verify } from '@node-rs/argon2';
import bcrypt from 'bcryptjs';

const ARGON2_OPTIONS = {
  algorithm: 2, // Algorithm.Argon2id (const enum value = 2)
  memoryCost: 19456, // 19 MiB (OWASP recommended minimum)
  timeCost: 2,
  parallelism: 1,
};

export async function hashPassword(plain: string): Promise<string> {
  return argon2Hash(plain, ARGON2_OPTIONS);
}

export async function verifyPassword(
  storedHash: string,
  plain: string
): Promise<{ valid: boolean; needsRehash: boolean }> {
  if (storedHash.startsWith('$argon2')) {
    try {
      const valid = await argon2Verify(storedHash, plain);
      return { valid, needsRehash: false };
    } catch {
      return { valid: false, needsRehash: false };
    }
  }

  // Compatibilidad retroactiva con hashes bcrypt existentes: re-hashear en el próximo login
  if (
    storedHash.startsWith('$2a$') ||
    storedHash.startsWith('$2b$') ||
    storedHash.startsWith('$2y$')
  ) {
    const valid = await bcrypt.compare(plain, storedHash);
    return { valid, needsRehash: valid };
  }

  return { valid: false, needsRehash: false };
}
