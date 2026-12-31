export class CalibreError extends Error {
  constructor(code, message, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/** Codes meaning the account cannot write at all, so retrying other books is pointless. */
export const ACCESS_ERRORS = ['forbidden', 'unauthorized', 'missing_password', 'insecure_basic'];
