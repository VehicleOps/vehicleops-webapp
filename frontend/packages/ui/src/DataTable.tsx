import type { ReactNode } from 'react';

export interface Column<T> { key: string; header: string; render: (row: T) => ReactNode; numeric?: boolean }

export interface DataTableProps<T> {
  caption: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** Hàng bấm được (mở chi tiết). */
  onRowClick?: (row: T) => void;
  /** Cột cuối chứa thao tác của hàng, không kích hoạt `onRowClick`. */
  actions?: (row: T) => ReactNode;
}

/**
 * Bảng dữ liệu của Quản trị. Trên điện thoại mỗi hàng thành một thẻ, nhãn cột lấy từ `data-label`
 * (CLAUDE.md Mục 7.0, "Bảng → danh sách thẻ").
 */
export function DataTable<T>({ caption, columns, rows, rowKey, onRowClick, actions }: DataTableProps<T>) {
  return (
    <div className="data-table-scroll">
    <table className="data-table">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          {columns.map((c) => <th key={c.key} scope="col" className={c.numeric ? 'data-table__num' : undefined}>{c.header}</th>)}
          {actions ? <th scope="col"><span className="sr-only">Thao tác</span></th> : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={rowKey(row)} className={onRowClick ? 'data-table__row--link' : undefined}
            onClick={onRowClick ? () => onRowClick(row) : undefined}>
            {columns.map((c, n) => (
              <td key={c.key} data-label={c.header} className={c.numeric ? 'data-table__num' : undefined}>
                {n === 0 && onRowClick ? (
                  <button type="button" className="data-table__open" onClick={(e) => { e.stopPropagation(); onRowClick(row); }}>{c.render(row)}</button>
                ) : c.render(row)}
              </td>
            ))}
            {actions ? <td className="data-table__actions" onClick={(e) => e.stopPropagation()}><div className="data-table__action-group">{actions(row)}</div></td> : null}
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}
