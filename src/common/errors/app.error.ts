export class AppError extends Error {
  public statusCode: number;
  public code?: string;

  constructor(arg1: string | number, arg2?: string | number, arg3?: string) {
    let message = 'An error occurred';
    let statusCode = 400;
    let code = 'APP_ERROR';

    if (typeof arg1 === 'number') {
      statusCode = arg1;
      code = typeof arg2 === 'string' ? arg2 : 'APP_ERROR';
      message = arg3 || 'An error occurred';
    } else {
      message = arg1;
      if (typeof arg2 === 'number') statusCode = arg2;
      if (typeof arg3 === 'string') code = arg3;
    }

    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    Error.captureStackTrace(this, this.constructor);
  }
}
