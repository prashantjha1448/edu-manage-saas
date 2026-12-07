import { useState } from 'react';
import { BookOpen, Boxes, DoorOpen } from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import { SectionHeader, StatusPill } from './AdminUiPrimitives.jsx';

export default function Phase10Extras({ schoolId, meta }) {
  const { pushToast } = useToast();
  const perms = meta?.permissions || {};
  const features = meta?.license?.features || {};

  const canLibrary = features.library !== false && (perms['library.view'] || perms['extras.manage']);
  const canInventory = features.inventory !== false && (perms['inventory.view'] || perms['extras.manage']);
  const canGate = Boolean(perms['reception.view'] || perms['reception.manage'] || perms['extras.manage']);

  const availableTabs = [
    ...(canLibrary ? [['library', 'Library Catalog & Issue']] : []),
    ...(canInventory ? [['inventory', 'Campus Inventory']] : []),
    ...(canGate ? [['gate', 'Visitor / Gate Pass']] : []),
  ];

  const [subTab, setSubTab] = useState(availableTabs[0]?.[0] || 'library');
  const activeTab = availableTabs.some(([id]) => id === subTab) ? subTab : availableTabs[0]?.[0] || 'library';

  const booksQ = useAdminQuery(() => adminErpApi.listLibraryBooks(schoolId, { limit: 50 }), [schoolId], {
    enabled: canLibrary && activeTab === 'library',
  });
  const issuesQ = useAdminQuery(() => adminErpApi.listLibraryIssues(schoolId, { limit: 50 }), [schoolId], {
    enabled: canLibrary && activeTab === 'library',
  });
  const invQ = useAdminQuery(() => adminErpApi.listInventory(schoolId, { limit: 50 }), [schoolId], {
    enabled: canInventory && activeTab === 'inventory',
  });
  const gateQ = useAdminQuery(() => adminErpApi.listGatePasses(schoolId, { limit: 50 }), [schoolId], {
    enabled: canGate && activeTab === 'gate',
  });

  const [bookForm, setBookForm] = useState({ title: '', author: '', isbn: '', category: 'Academic', shelfCode: '', totalCopies: 5 });
  const [issueForm, setIssueForm] = useState({ bookId: '', borrowerName: '', dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10) });
  const [invForm, setInvForm] = useState({ sku: '', name: '', category: 'Stationery', unit: 'pcs', quantity: 20, reorderLevel: 5 });
  const [gateForm, setGateForm] = useState({ personName: '', personPhone: '', purpose: '', badgeNumber: '', vehicleNumber: '' });

  const books = booksQ.data?.items || [];

  async function run(fn, msg, reloadFn) {
    try {
      await fn();
      pushToast(msg);
      await reloadFn?.();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  return (
    <div>
      <SectionHeader
        title="Library, Inventory & Visitor Gate Pass"
        subtitle="Manage library catalog & book issue/return, stock inventory levels, and visitor gate passes."
      />

      <div className="apple-tabs" role="tablist">
        {availableTabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" className="apple-tab-btn" aria-selected={activeTab === id} onClick={() => setSubTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'library' && (
        <div className="apple-grid-2">
          <div style={{ display: 'grid', gap: '1rem', alignContent: 'start' }}>
            <form className="apple-card apple-form-grid" onSubmit={(e) => { e.preventDefault(); run(() => adminErpApi.createLibraryBook(schoolId, bookForm), 'Book added to catalog.', booksQ.reload); }}>
              <div className="apple-field"><label>Book Title</label><input className="apple-input" required value={bookForm.title} onChange={(e) => setBookForm({ ...bookForm, title: e.target.value })} /></div>
              <div className="apple-field"><label>Author</label><input className="apple-input" required value={bookForm.author} onChange={(e) => setBookForm({ ...bookForm, author: e.target.value })} /></div>
              <div className="apple-field"><label>Copies</label><input type="number" min={1} className="apple-input" value={bookForm.totalCopies} onChange={(e) => setBookForm({ ...bookForm, totalCopies: Number(e.target.value) })} /></div>
              <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary"><BookOpen size={14} aria-hidden="true" /> Add Book</button></div>
            </form>

            <form className="apple-card apple-form-grid" onSubmit={(e) => { e.preventDefault(); run(() => adminErpApi.issueLibraryBook(schoolId, issueForm), 'Book issued.', () => Promise.all([booksQ.reload(), issuesQ.reload()])); }}>
              <div className="apple-field"><label>Select Book</label><select className="apple-select" required value={issueForm.bookId} onChange={(e) => setIssueForm({ ...issueForm, bookId: e.target.value })}><option value="">Select</option>{books.filter((b) => b.available_copies > 0).map((b) => <option key={b.id} value={b.id}>{b.title} ({b.available_copies} avail)</option>)}</select></div>
              <div className="apple-field"><label>Borrower Name</label><input className="apple-input" required value={issueForm.borrowerName} onChange={(e) => setIssueForm({ ...issueForm, borrowerName: e.target.value })} /></div>
              <div className="apple-field"><label>Due Date</label><input type="date" className="apple-input" required value={issueForm.dueDate} onChange={(e) => setIssueForm({ ...issueForm, dueDate: e.target.value })} /></div>
              <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary">Issue Book</button></div>
            </form>
          </div>

          <div className="apple-card">
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Library books and issues">
              <table className="apple-table">
                <thead><tr><th>Book / Borrower</th><th>Due</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>
                  {(issuesQ.data?.items || []).map((iss) => (
                    <tr key={iss.id}>
                      <td><strong>{iss.book_title}</strong> • {iss.borrower_name}</td>
                      <td>{String(iss.due_date).slice(0, 10)}</td>
                      <td><StatusPill status={iss.status} /></td>
                      <td>
                        {iss.status === 'issued' && (
                          <button type="button" className="apple-btn apple-btn-primary apple-btn-sm" onClick={() => run(() => adminErpApi.returnLibraryBook(schoolId, iss.id, 0), 'Book returned.', () => Promise.all([booksQ.reload(), issuesQ.reload()]))}>
                            Mark Returned
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'inventory' && (
        <div className="apple-grid-2">
          <form className="apple-card apple-form-grid" onSubmit={(e) => { e.preventDefault(); run(() => adminErpApi.createInventoryItem(schoolId, invForm), 'Inventory item added.', invQ.reload); }}>
            <div className="apple-field"><label>SKU</label><input className="apple-input" required value={invForm.sku} onChange={(e) => setInvForm({ ...invForm, sku: e.target.value.toUpperCase() })} placeholder="CHALK-01" /></div>
            <div className="apple-field"><label>Item Name</label><input className="apple-input" required value={invForm.name} onChange={(e) => setInvForm({ ...invForm, name: e.target.value })} /></div>
            <div className="apple-field"><label>Initial Qty</label><input type="number" className="apple-input" value={invForm.quantity} onChange={(e) => setInvForm({ ...invForm, quantity: Number(e.target.value) })} /></div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary"><Boxes size={14} aria-hidden="true" /> Add Item</button></div>
          </form>

          <div className="apple-card">
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Inventory items">
              <table className="apple-table">
                <thead><tr><th>SKU</th><th>Item</th><th>Qty</th><th>Stock Alert</th><th>Quick Adjust</th></tr></thead>
                <tbody>
                  {(invQ.data?.items || []).map((it) => (
                    <tr key={it.id}>
                      <td><code>{it.sku}</code></td>
                      <td><strong>{it.name}</strong> ({it.category})</td>
                      <td>{it.quantity} {it.unit}</td>
                      <td><StatusPill status={it.is_low_stock ? 'low' : 'active'} /></td>
                      <td style={{ display: 'flex', gap: '0.35rem' }}>
                        <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => run(() => adminErpApi.adjustInventory(schoolId, it.id, { txType: 'in', quantityDelta: 5 }), '+5 stock added.', invQ.reload)}>+5</button>
                        <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => run(() => adminErpApi.adjustInventory(schoolId, it.id, { txType: 'out', quantityDelta: 1 }), '-1 issued.', invQ.reload)}>-1</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'gate' && (
        <div className="apple-grid-2">
          <form className="apple-card apple-form-grid" onSubmit={(e) => { e.preventDefault(); run(() => adminErpApi.createGatePass(schoolId, gateForm), 'Visitor pass issued.', gateQ.reload); }}>
            <div className="apple-field"><label>Visitor Name</label><input className="apple-input" required value={gateForm.personName} onChange={(e) => setGateForm({ ...gateForm, personName: e.target.value })} /></div>
            <div className="apple-field"><label>Phone</label><input className="apple-input" value={gateForm.personPhone} onChange={(e) => setGateForm({ ...gateForm, personPhone: e.target.value })} /></div>
            <div className="apple-field"><label>Purpose</label><input className="apple-input" required value={gateForm.purpose} onChange={(e) => setGateForm({ ...gateForm, purpose: e.target.value })} placeholder="Parent meeting" /></div>
            <div className="apple-field"><label>Badge No</label><input className="apple-input" value={gateForm.badgeNumber} onChange={(e) => setGateForm({ ...gateForm, badgeNumber: e.target.value })} placeholder="V-04" /></div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary"><DoorOpen size={14} aria-hidden="true" /> Issue Gate Pass</button></div>
          </form>

          <div className="apple-card">
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Visitor gate passes">
              <table className="apple-table">
                <thead><tr><th>Visitor</th><th>Purpose</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>
                  {(gateQ.data?.items || []).map((g) => (
                    <tr key={g.id}>
                      <td><strong>{g.person_name}</strong> {g.badge_number && `(${g.badge_number})`}</td>
                      <td>{g.purpose}</td>
                      <td><StatusPill status={g.exited_at ? 'exited' : 'inside'} /></td>
                      <td>
                        {!g.exited_at && (
                          <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => run(() => adminErpApi.markGateExit(schoolId, g.id), 'Visitor exit recorded.', gateQ.reload)}>Mark Exit</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
