export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 128
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7
export const SESSION_UPDATE_AGE_SECONDS = 60 * 60 * 24
export const SESSION_FRESH_AGE_SECONDS = 60 * 15
export const VERIFY_EMAIL_TTL_SECONDS = 60 * 60
export const RESET_PASSWORD_TTL_SECONDS = 60 * 30
export const DELETE_ACCOUNT_TTL_SECONDS = 60 * 60

export const CAPTCHA_ENDPOINTS = [
  '/sign-up/email',
  '/sign-in/email',
  '/request-password-reset',
] as const

export const AUTH_RATE_RULES = {
  '/sign-in/email': { window: 60, max: 5 },
  '/sign-up/email': { window: 600, max: 3 },
  '/request-password-reset': { window: 3600, max: 3 },
  '/send-verification-email': { window: 3600, max: 3 },
  '/reset-password': { window: 600, max: 5 },
  '/verify-email': { window: 600, max: 10 },
  '/sign-in/social': { window: 60, max: 10 },
  '/link-social': { window: 60, max: 10 },
  '/change-password': { window: 600, max: 5 },
  '/delete-user': { window: 600, max: 5 },
} as const

export const LOGIN_FAILURE_RULES = {
  perEmailAndIp: { window: 900, max: 5 },
  perEmail: { window: 3600, max: 50 },
} as const

export const MAIL_REQUEST_RULES = {
  perEmailAndIp: { window: 3600, max: 3 },
  perEmail: { window: 3600, max: 10 },
} as const
