import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { recordAuditLog } from '../audit/audit.repository.js';

export const parseListQuery = (
  query = {},
  { allowedSortMap = { id: 'id' }, defaultSort = 'id', defaultDir = 'DESC' } = {}
) => {
  const { page, limit, offset } = parsePagination(query, { defaultLimit: 20, maxLimit: 100 });
  const search = typeof query.search === 'string' ? query.search.trim() : '';
  const rawSort = typeof query.sortBy === 'string' ? query.sortBy.trim() : defaultSort;
  const sortCol = allowedSortMap[rawSort] || allowedSortMap[defaultSort] || Object.values(allowedSortMap)[0];
  const rawDir = typeof query.sortDir === 'string' ? query.sortDir.trim().toUpperCase() : defaultDir;
  const sortDir = rawDir === 'ASC' ? 'ASC' : 'DESC';

  return { page, limit, offset, search, sortCol, sortDir };
};

export const paginatedResponse = ({ items, total, page, limit }) => ({
  items,
  meta: buildPaginationMeta({ page, limit, total }),
});

export const writeAdminAudit = async (
  { req, schoolId, entityType, entityId, action, severity = null, summary = null, metadata = {} },
  client = pool
) => {
  const parsedId = Number(entityId);
  const safeEntityId =
    Number.isInteger(parsedId) && parsedId >= 0 ? parsedId : Number(schoolId ?? req?.schoolId ?? 0);
  const enrichedMetadata =
    Number.isInteger(parsedId) && parsedId >= 0
      ? metadata
      : { ...(metadata || {}), entityRef: String(entityId ?? '') };

  await recordAuditLog(
    {
      schoolId: schoolId ?? req.schoolId,
      actorUserId: req.user?.id ?? null,
      entityType,
      entityId: safeEntityId,
      action,
      severity,
      summary,
      metadata: enrichedMetadata,
      ipAddress: req?.ip ?? null,
    },
    client
  );
};

export const normalizeSectionName = (raw) => {
  const trimmed = String(raw || '').trim();
  if (/^[a-z]$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  return trimmed;
};

export const assertInSchool = async (table, id, schoolId, label = 'Record', client = pool) => {
  const { rows } = await client.query(
    `SELECT * FROM ${table} WHERE id = $1 AND school_id = $2 LIMIT 1`,
    [id, schoolId]
  );
  if (!rows[0]) {
    throw new ApiError(404, `${label} not found in this school`);
  }
  return rows[0];
};

export const assertClassAndSectionInSchool = async (
  { schoolId, classId, sectionId = null, requireActive = true },
  client = pool
) => {
  const cls = await assertInSchool('classes', classId, schoolId, 'Class', client);
  if (requireActive && cls.is_active === false) {
    throw new ApiError(400, `Class "${cls.name}" is inactive and cannot be assigned to new records`);
  }

  let section = null;
  if (sectionId !== null && sectionId !== undefined) {
    section = await assertInSchool('sections', sectionId, schoolId, 'Section', client);
    if (Number(section.class_id) !== Number(classId)) {
      throw new ApiError(400, 'Selected section does not belong to the selected class');
    }
    if (requireActive && section.is_active === false) {
      throw new ApiError(
        400,
        `Section "${section.name}" is inactive and cannot be assigned to new records`
      );
    }
  }

  return { cls, section };
};

export const collectDependencies = async (client, schoolId, targetId, checks) => {
  const found = [];
  for (const check of checks) {
    const { table, column, label } = check;
    const { rows } = await client.query(
      `SELECT 1 FROM ${table} WHERE school_id = $1 AND ${column} = $2 LIMIT 1`,
      [schoolId, targetId]
    );
    if (rows[0]) {
      found.push(label);
    }
  }
  return found;
};
