import 'server-only';
import * as z from 'zod';
import {
  MAX_ENCRYPTED_DATA_LENGTH,
  MIN_ENCRYPTED_DATA_LENGTH,
  SECRET_ID_LENGTH,
} from '@/lib/constants';

const base64Url = /^[A-Za-z0-9_-]+$/;

export const shareSecretSchema = z.object({
  encryptedData: z
    .string()
    .min(MIN_ENCRYPTED_DATA_LENGTH)
    .max(MAX_ENCRYPTED_DATA_LENGTH)
    .regex(base64Url),
});

export const secretIdSchema = z.string().length(SECRET_ID_LENGTH).regex(base64Url);
