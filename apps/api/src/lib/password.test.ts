import { describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword } from './password'

describe('password hashing', () => {
  it('verifies the right password and rejects others', async () => {
    const hash = await hashPassword('Correct horse 9!', 1000)
    expect(hash).toMatch(/^pbkdf2\$1000\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/)
    expect(await verifyPassword('Correct horse 9!', hash)).toBe(true)
    expect(await verifyPassword('correct horse 9!', hash)).toBe(false)
    expect(await verifyPassword('', hash)).toBe(false)
  })

  it('salts every hash', async () => {
    const [a, b] = await Promise.all([hashPassword('same', 1000), hashPassword('same', 1000)])
    expect(a).not.toBe(b)
  })

  it('never matches malformed or missing hashes', async () => {
    for (const bad of [null, undefined, '', 'plain', 'pbkdf2$x$y$z', 'pbkdf2$999999999$AA==$AA==', 'bcrypt$1$a$b']) {
      expect(await verifyPassword('anything', bad)).toBe(false)
    }
  })
})
