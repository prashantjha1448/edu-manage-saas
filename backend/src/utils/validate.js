/**
 * Express middleware factory validating req.params, req.query, and req.body with Zod schemas.
 */
export const validateRequest = ({ params, query, body } = {}) => {
  return (req, _res, next) => {
    const validated = {};

    if (params) {
      validated.params = params.parse(req.params);
    }
    if (query) {
      validated.query = query.parse(req.query);
    }
    if (body) {
      validated.body = body.parse(req.body);
    }

    req.validated = validated;
    next();
  };
};
