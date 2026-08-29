import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

const base64Url = (value: Buffer) => value.toString('base64url')
const fromBase64Url = (value: string) => Buffer.from(value, 'base64url')

export const randomToken = (bytes = 32) => base64Url(randomBytes(bytes))

export const hashSecret = (value: string, pepper: string, purpose: string) => createHash('sha256')
  .update(`budgdt:${purpose}:`)
  .update(pepper)
  .update(':')
  .update(value)
  .digest('hex')

const encryptionKey = (pepper: string) => createHash('sha256')
  .update('budgdt:oauth-login-state:')
  .update(pepper)
  .digest()

export const encryptLoginSecret = (value: string, pepper: string) => {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(pepper), iv)
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  return [base64Url(iv), base64Url(authTag), base64Url(ciphertext)].join('.')
}

export const decryptLoginSecret = (value: string, pepper: string) => {
  const [encodedIv, encodedTag, encodedCiphertext, extra] = value.split('.')
  if (!encodedIv || !encodedTag || !encodedCiphertext || extra) throw new Error('Invalid encrypted login state')

  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(pepper), fromBase64Url(encodedIv))
  decipher.setAuthTag(fromBase64Url(encodedTag))
  return Buffer.concat([decipher.update(fromBase64Url(encodedCiphertext)), decipher.final()]).toString('utf8')
}

export const pkceChallenge = (verifier: string) => createHash('sha256').update(verifier).digest('base64url')
