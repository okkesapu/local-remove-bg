import React from 'react';
import type { HistoryResponse, HistoryItem } from '../types';
import { formatIndonesianDate, formatBytes } from '../utils/formatters';
import { ArrowUpDown, ArrowUp, ArrowDown, Download, Trash2, Zap } from 'lucide-react';

interface HistoryTableProps {
  historyData: HistoryResponse | null;
  isLoading: boolean;
  onPageChange: (newPage: number) => void;
  onLimitChange: (newLimit: 20 | 50) => void;
  onSortChange: (column: string) => void;
  onDeleteRecord: (id: string) => void;
  onSelectRecord: (record: HistoryItem) => void;
}

export const HistoryTable: React.FC<HistoryTableProps> = ({
  historyData,
  isLoading,
  onPageChange,
  onLimitChange,
  onSortChange,
  onDeleteRecord,
  onSelectRecord
}) => {
  if (!historyData) {
    return (
      <div className="p-8 text-center text-slate-500 animate-pulse">
        Memuat data riwayat pemrosesan...
      </div>
    );
  }

  const { items, page, limit, total_items, total_pages, sort_by, sort_order } = historyData;

  const renderSortArrow = (column: string) => {
    if (sort_by !== column) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 opacity-60 inline-block ml-1" />;
    }
    return sort_order === 'ASC' ? (
      <ArrowUp className="w-3.5 h-3.5 text-blue-500 inline-block ml-1 font-bold" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-blue-500 inline-block ml-1 font-bold" />
    );
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xl overflow-hidden transition-colors">
      
      {/* Table Header / Summary */}
      <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <span>Riwayat Pemrosesan Lokal</span>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300">
              {total_items} Foto
            </span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Disimpan secara privat di penyimpanan database SQLite komputer Anda.
          </p>
        </div>

        {/* Rows Per Page Selector (Strictly 20 or 50 as per CLAUDE.md) */}
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
          <label htmlFor="rows-per-page">Baris Per Halaman:</label>
          <select
            id="rows-per-page"
            value={limit}
            onChange={(e) => onLimitChange(parseInt(e.target.value) as 20 | 50)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
          >
            <option value={20}>1-20 Baris</option>
            <option value={50}>1-50 Baris</option>
          </select>
        </div>
      </div>

      {/* Responsive Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm text-slate-600 dark:text-slate-300">
          <thead className="text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 select-none">
            <tr>
              <th scope="col" className="py-3.5 px-4">Preview</th>

              {/* Click-to-sort headers */}
              <th
                scope="col"
                onClick={() => onSortChange('original_filename')}
                className="py-3.5 px-4 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title="Urutkan berdasarkan Nama Berkas"
              >
                <div className="flex items-center">
                  <span>Nama Berkas</span>
                  {renderSortArrow('original_filename')}
                </div>
              </th>

              <th
                scope="col"
                onClick={() => onSortChange('image_width')}
                className="py-3.5 px-4 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title="Urutkan berdasarkan Resolusi"
              >
                <div className="flex items-center">
                  <span>Resolusi</span>
                  {renderSortArrow('image_width')}
                </div>
              </th>

              <th
                scope="col"
                onClick={() => onSortChange('original_filesize_bytes')}
                className="py-3.5 px-4 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title="Urutkan berdasarkan Ukuran Asli"
              >
                <div className="flex items-center">
                  <span>Ukuran</span>
                  {renderSortArrow('original_filesize_bytes')}
                </div>
              </th>

              <th
                scope="col"
                onClick={() => onSortChange('device_used')}
                className="py-3.5 px-4 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title="Urutkan berdasarkan Akselerator"
              >
                <div className="flex items-center">
                  <span>Perangkat</span>
                  {renderSortArrow('device_used')}
                </div>
              </th>

              <th
                scope="col"
                onClick={() => onSortChange('inference_time_ms')}
                className="py-3.5 px-4 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title="Urutkan berdasarkan Waktu Inferensi"
              >
                <div className="flex items-center">
                  <span>Inferensi</span>
                  {renderSortArrow('inference_time_ms')}
                </div>
              </th>

              <th
                scope="col"
                onClick={() => onSortChange('created_at')}
                className="py-3.5 px-4 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title="Urutkan berdasarkan Tanggal Pemrosesan"
              >
                <div className="flex items-center">
                  <span>Waktu Selesai (id-ID)</span>
                  {renderSortArrow('created_at')}
                </div>
              </th>

              <th scope="col" className="py-3.5 px-4 text-center">Aksi</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-slate-400">
                  Belum ada riwayat pemrosesan gambar. Silakan unggah atau paste gambar di atas.
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr
                  key={item.id}
                  className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors group"
                >
                  {/* Thumbnail */}
                  <td className="py-3 px-4">
                    <div
                      onClick={() => onSelectRecord(item)}
                      className="w-12 h-12 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-checkerboard cursor-pointer flex items-center justify-center hover:scale-105 transition-transform"
                      title="Klik untuk membuka di editor"
                    >
                      <img
                        src={item.thumbnail_filepath}
                        alt={item.original_filename}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    </div>
                  </td>

                  {/* Filename */}
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-white max-w-[180px] truncate">
                    <span title={item.original_filename}>{item.original_filename}</span>
                  </td>

                  {/* Resolution */}
                  <td className="py-3 px-4 font-mono text-xs text-slate-500 dark:text-slate-400">
                    {item.image_width} × {item.image_height}
                  </td>

                  {/* File Size */}
                  <td className="py-3 px-4 text-xs font-mono">
                    {formatBytes(item.original_filesize_bytes)}
                  </td>

                  {/* Hardware Device */}
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        item.device_used === 'NPU'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : item.device_used === 'GPU'
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                          : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      <Zap className="w-3 h-3" />
                      {item.device_used}
                    </span>
                  </td>

                  {/* Latency */}
                  <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {item.inference_time_ms.toFixed(0)} ms
                  </td>

                  {/* Localized Timestamp (id-ID) */}
                  <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {formatIndonesianDate(item.created_at)}
                  </td>

                  {/* Actions */}
                  <td className="py-3 px-4 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      <a
                        href={item.output_filepath}
                        download={`remove_bg_${item.original_filename}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors"
                        title="Unduh hasil"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                      <button
                        onClick={() => onDeleteRecord(item.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors"
                        title="Hapus rekaman"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Controls */}
      <div className="p-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
        <div>
          Menampilkan halaman <strong className="text-slate-800 dark:text-slate-200">{page}</strong> dari{' '}
          <strong className="text-slate-800 dark:text-slate-200">{total_pages}</strong> (Total{' '}
          <strong className="text-slate-800 dark:text-slate-200">{total_items}</strong> rekaman)
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1 || isLoading}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
          >
            Sebelumnya
          </button>

          <span className="px-3 py-1 font-mono font-semibold text-slate-800 dark:text-slate-200">
            {page} / {total_pages}
          </span>

          <button
            onClick={() => onPageChange(page + 1)}
            disabled={page >= total_pages || isLoading}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
          >
            Berikutnya
          </button>
        </div>
      </div>

    </div>
  );
};
