import { ApiError } from './ApiError.js';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

/**
 * Parses and clamps pagination query params (max limit capped at 50).
 */
export const parsePagination = (
  query = {},
  { defaultLimit = DEFAULT_LIMIT, maxLimit = MAX_LIMIT } = {}
) => {
  const rawPage = query.page === undefined || query.page === '' ? 1 : Number(query.page);
  const rawLimit =
    query.limit === undefined || query.limit === '' ? defaultLimit : Number(query.limit);

  if (!Number.isInteger(rawPage) || rawPage < 1) {
    throw new ApiError(400, 'page must be a positive integer');
  }
  if (!Number.isInteger(rawLimit) || rawLimit < 1) {
    throw new ApiError(400, 'limit must be a positive integer');
  }

  const limit = Math.min(rawLimit, maxLimit);
  const offset = (rawPage - 1) * limit;

  return { page: rawPage, limit, offset };
};

/**
 * Builds standardized pagination metadata for API list responses.
 */
export const buildPaginationMeta = ({ page, limit, total }) => {
  const safeTotal = Math.max(0, Number(total) || 0);
  const totalPages = Math.max(1, Math.ceil(safeTotal / limit));
  return {
    page,
    limit,
    total: safeTotal,
    totalPages,
    hasNext: page < totalPages,
    hasPrev: page > 1,
  };
};
