import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { requireFeature } from '../../middlewares/license.middleware.js';
import { requireAnyPermission } from '../../middlewares/rbac.middleware.js';
import { assertInSchool, paginatedResponse, parseListQuery, writeAdminAudit } from './shared.js';

const router = Router({ mergeParams: true });

const bookSchema = z.object({
  isbn: z.string().trim().max(40).nullable().optional(),
  title: z.string().trim().min(2).max(180),
  author: z.string().trim().min(2).max(120),
  category: z.string().trim().max(60).default('General'),
  shelfCode: z.string().trim().max(30).nullable().optional(),
  totalCopies: z.coerce.number().int().min(1).default(1),
});

const issueBookSchema = z.object({
  bookId: z.coerce.number().int().positive(),
  borrowerName: z.string().trim().min(2).max(120),
  borrowerUserId: z.coerce.number().int().positive().nullable().optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const inventorySchema = z.object({
  sku: z.string().trim().min(2).max(50),
  name: z.string().trim().min(2).max(140),
  category: z.string().trim().max(60).default('General'),
  unit: z.string().trim().max(25).default('pcs'),
  quantity: z.coerce.number().int().min(0).default(0),
  reorderLevel: z.coerce.number().int().min(0).default(5),
  unitCostPaise: z.coerce.number().int().min(0).default(0),
  location: z.string().trim().max(80).nullable().optional(),
});

const stockTxSchema = z.object({
  txType: z.enum(['in', 'out', 'adjustment']),
  quantityDelta: z.coerce.number().int().refine((n) => n !== 0, 'Quantity change must be non-zero'),
  remarks: z.string().trim().max(300).nullable().optional(),
});

const visitorSchema = z.object({
  personName: z.string().trim().min(2).max(120),
  personPhone: z.string().trim().max(20).nullable().optional(),
  purpose: z.string().trim().min(2).max(255),
  vehicleNumber: z.string().trim().max(30).nullable().optional(),
  badgeNumber: z.string().trim().max(30).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

// ── Library: Books & Issue / Return ──
router.get('/library/books', requireFeature('library'), requireAnyPermission('library.view', 'extras.manage'), async (req, res) => {
  const { page, limit, offset, search } = parseListQuery(req.query);
  const params = [req.schoolId];
  let where = 'WHERE school_id = $1';
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (title ILIKE $${params.length} OR author ILIKE $${params.length} OR COALESCE(isbn, '') ILIKE $${params.length})`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM library_books ${where}`, params),
    pool.query(
      `SELECT * FROM library_books ${where} ORDER BY id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/library/books', requireFeature('library'), requireAnyPermission('library.books.create', 'extras.manage'), async (req, res) => {
  const body = bookSchema.parse(req.body);
  const { rows } = await pool.query(
    `INSERT INTO library_books (school_id, isbn, title, author, category, shelf_code, total_copies, available_copies)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $7) RETURNING *`,
    [req.schoolId, body.isbn ?? null, body.title, body.author, body.category, body.shelfCode ?? null, body.totalCopies]
  );
  await writeAdminAudit({ req, entityType: 'library_book', entityId: rows[0].id, action: 'create', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

router.get('/library/issues', requireFeature('library'), requireAnyPermission('library.view', 'extras.manage'), async (req, res) => {
  const { page, limit, offset } = parseListQuery(req.query);
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM library_issues WHERE school_id = $1`, [req.schoolId]),
    pool.query(
      `SELECT li.*, lb.title AS book_title, lb.author AS book_author
       FROM library_issues li JOIN library_books lb ON lb.id = li.book_id
       WHERE li.school_id = $1
       ORDER BY CASE WHEN li.status = 'issued' THEN 0 ELSE 1 END, li.issue_date DESC
       LIMIT $2 OFFSET $3`,
      [req.schoolId, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/library/issues', requireFeature('library'), requireAnyPermission('library.issue', 'extras.manage'), async (req, res) => {
  const body = issueBookSchema.parse(req.body);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const book = await assertInSchool('library_books', body.bookId, req.schoolId, 'Book', client);
    if (book.available_copies <= 0) throw new ApiError(409, 'No available copies left to issue');
    await client.query(
      `UPDATE library_books SET available_copies = available_copies - 1 WHERE id = $1 AND school_id = $2`,
      [book.id, req.schoolId]
    );
    const { rows } = await client.query(
      `INSERT INTO library_issues (school_id, book_id, borrower_user_id, borrower_name, due_date, issued_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [req.schoolId, book.id, body.borrowerUserId ?? null, body.borrowerName, body.dueDate, req.user.id]
    );
    await writeAdminAudit({ req, entityType: 'library_issue', entityId: rows[0].id, action: 'issue_book', metadata: body }, client);
    await client.query('COMMIT');
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

router.post('/library/issues/:issueId/return', requireFeature('library'), requireAnyPermission('library.return', 'extras.manage'), async (req, res) => {
  const issueId = Number(req.params.issueId);
  const finePaise = Number(req.body?.finePaise || 0);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const issue = await assertInSchool('library_issues', issueId, req.schoolId, 'Library issue', client);
    if (issue.status === 'returned') throw new ApiError(409, 'Book already returned');
    const { rows } = await client.query(
      `UPDATE library_issues SET status = 'returned', return_date = CURRENT_DATE, fine_paise = $3 WHERE id = $1 AND school_id = $2 RETURNING *`,
      [issueId, req.schoolId, finePaise]
    );
    await client.query(
      `UPDATE library_books SET available_copies = LEAST(total_copies, available_copies + 1) WHERE id = $1 AND school_id = $2`,
      [issue.book_id, req.schoolId]
    );
    await writeAdminAudit({ req, entityType: 'library_issue', entityId: issueId, action: 'return_book', metadata: { finePaise } }, client);
    await client.query('COMMIT');
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

// ── Inventory ──
router.get('/inventory', requireFeature('inventory'), requireAnyPermission('inventory.view', 'extras.manage'), async (req, res) => {
  const { page, limit, offset, search } = parseListQuery(req.query);
  const params = [req.schoolId];
  let where = 'WHERE school_id = $1';
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (name ILIKE $${params.length} OR sku ILIKE $${params.length} OR category ILIKE $${params.length})`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM inventory_items ${where}`, params),
    pool.query(
      `SELECT *, (quantity <= reorder_level) AS is_low_stock FROM inventory_items ${where} ORDER BY is_low_stock DESC, name ASC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/inventory', requireFeature('inventory'), requireAnyPermission('inventory.create', 'extras.manage'), async (req, res) => {
  const body = inventorySchema.parse(req.body);
  const { rows } = await pool.query(
    `INSERT INTO inventory_items (school_id, sku, name, category, unit, quantity, reorder_level, unit_cost_paise, location)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
    [req.schoolId, body.sku.toUpperCase(), body.name, body.category, body.unit, body.quantity, body.reorderLevel, body.unitCostPaise, body.location ?? null]
  );
  await writeAdminAudit({ req, entityType: 'inventory_item', entityId: rows[0].id, action: 'create', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

router.post('/inventory/:itemId/adjust', requireFeature('inventory'), requireAnyPermission('inventory.adjust', 'extras.manage'), async (req, res) => {
  const itemId = Number(req.params.itemId);
  const body = stockTxSchema.parse(req.body);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const item = await assertInSchool('inventory_items', itemId, req.schoolId, 'Inventory item', client);
    const signedDelta = body.txType === 'out' ? -Math.abs(body.quantityDelta) : body.quantityDelta;
    const nextQty = item.quantity + signedDelta;
    if (nextQty < 0) throw new ApiError(400, 'Insufficient stock quantity');
    const { rows } = await client.query(
      `UPDATE inventory_items SET quantity = $3, updated_at = NOW() WHERE id = $1 AND school_id = $2 RETURNING *`,
      [itemId, req.schoolId, nextQty]
    );
    await client.query(
      `INSERT INTO inventory_transactions (school_id, item_id, tx_type, quantity_delta, remarks, actor_user_id)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [req.schoolId, itemId, body.txType, signedDelta, body.remarks ?? null, req.user.id]
    );
    await writeAdminAudit({ req, entityType: 'inventory_item', entityId: itemId, action: `stock_${body.txType}`, metadata: body }, client);
    await client.query('COMMIT');
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

// ── Visitor & Gate Pass ──
router.get('/gate-passes', requireAnyPermission('reception.view', 'reception.manage', 'extras.manage'), async (req, res) => {
  const { page, limit, offset, search } = parseListQuery(req.query);
  const params = [req.schoolId];
  let where = 'WHERE gl.school_id = $1';
  if (req.query.openOnly === 'true') where += ' AND gl.exited_at IS NULL';
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (gl.person_name ILIKE $${params.length} OR gl.purpose ILIKE $${params.length} OR COALESCE(gl.badge_number, '') ILIKE $${params.length})`;
  }
  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM gate_logs gl ${where}`, params),
    pool.query(
      `SELECT gl.*, u.name AS logged_by_name
       FROM gate_logs gl LEFT JOIN users u ON u.id = gl.logged_by_user_id
       ${where}
       ORDER BY gl.entered_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    ),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows, total: countRows[0].total, page, limit }) });
});

router.post('/gate-passes', requireAnyPermission('reception.manage', 'extras.manage'), async (req, res) => {
  const body = visitorSchema.parse(req.body);
  const { rows } = await pool.query(
    `INSERT INTO gate_logs
      (school_id, guard_staff_id, logged_by_user_id, entry_type, direction, person_name, person_phone, purpose, vehicle_number, badge_number, notes)
     VALUES ($1, NULL, $2, 'visitor_entry', 'in', $3, $4, $5, $6, $7, $8) RETURNING *`,
    [req.schoolId, req.user.id, body.personName, body.personPhone ?? null, body.purpose, body.vehicleNumber ?? null, body.badgeNumber ?? null, body.notes ?? null]
  );
  await writeAdminAudit({ req, entityType: 'gate_pass', entityId: rows[0].id, action: 'create', metadata: body });
  res.status(201).json({ success: true, data: rows[0] });
});

router.patch('/gate-passes/:gateId/exit', requireAnyPermission('reception.manage', 'extras.manage'), async (req, res) => {
  const gateId = Number(req.params.gateId);
  await assertInSchool('gate_logs', gateId, req.schoolId, 'Visitor pass');
  const { rows } = await pool.query(
    `UPDATE gate_logs SET exited_at = NOW(), direction = 'out' WHERE id = $1 AND school_id = $2 RETURNING *`,
    [gateId, req.schoolId]
  );
  await writeAdminAudit({ req, entityType: 'gate_pass', entityId: gateId, action: 'mark_exit' });
  res.json({ success: true, data: rows[0] });
});

export default router;
