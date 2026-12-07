export default function PaginationControls({
  totalItems,
  page,
  pageSize,
  onPageChange,
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);

  return (
    <div className="sa-pager">
      <span className="sa-muted">
        Showing {start}–{end} of {totalItems}
      </span>
      <div className="sa-actions">
        <button
          type="button"
          className="sa-btn"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
        >
          Previous
        </button>
        <span className="sa-muted">
          Page {safePage} / {totalPages}
        </span>
        <button
          type="button"
          className="sa-btn"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
