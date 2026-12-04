export class HttpError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export const badRequest = (message, fields) => new HttpError(400, message, fields);
export const notFound = (what = 'Record') => new HttpError(404, `${what} not found.`);
export const conflict = (message, fields) => new HttpError(409, message, fields);

/** Wraps an async route handler so rejections reach the error middleware. */
export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
