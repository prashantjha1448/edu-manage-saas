export class ApiError extends Error {
 constructor(statusCode , message = 'something went Worng ' , errors = []){
        super(message);
        this.statusCode = statusCode;
        this.errors = errors;
        this.isOperational = true;
        Error.captureStackTrace(this , this.constructor);

    }
}