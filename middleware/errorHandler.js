/**
 * Central Error Handler Middleware
 * Express 5 forwards thrown errors or rejected promises automatically.
 * Returns consistent { message } JSON and prevents leaking internal stacks.
 */
export default function errorHandler(err, req, res, next) {
    console.error("Error encountered:", err);

    // If headers already sent, delegate to default Express handler
    if (res.headersSent) {
        return next(err);
    }

    const statusCode = err.status || err.statusCode || 500;
    const message = err.message || "Internal server error";

    return res.status(statusCode).json({
        message
    });
}
