/**
 * Limits shared by the browser and the API. Keep this module dependency-free:
 * client components import it, so anything imported here ships to the browser.
 */

/**
 * Largest secret we accept, in UTF-8 bytes — not characters, since emoji and
 * CJK characters take 3–4 bytes each.
 */
export const MAX_PLAINTEXT_BYTES = 10_000;

/**
 * Ciphertext size bounds the API accepts: AES-GCM adds a 12-byte IV and a
 * 16-byte tag, and unpadded base64url encodes every 3 bytes as 4 characters.
 * The minimum is a 1-byte secret, so an empty one can never be stored.
 */
const encodedLength = (plaintextBytes: number) => Math.ceil(((plaintextBytes + 12 + 16) * 4) / 3);
export const MIN_ENCRYPTED_DATA_LENGTH = encodedLength(1);
export const MAX_ENCRYPTED_DATA_LENGTH = encodedLength(MAX_PLAINTEXT_BYTES);

/** How long an unopened share link stays valid. */
export const SECRET_TTL_SECONDS = 24 * 60 * 60;

/** Length of the nanoid used as a secret's id. */
export const SECRET_ID_LENGTH = 21;
