import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationBarProps {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
}

export function PaginationBar({
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
  itemLabel = 'registros',
}: PaginationBarProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalPages <= 1) return null;

  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, totalItems);

  // Ventana compacta de páginas (máximo 5 botones numéricos visibles)
  const maxVisible = 5;
  let firstPage = Math.max(1, safePage - Math.floor(maxVisible / 2));
  const lastPage = Math.min(totalPages, firstPage + maxVisible - 1);
  if (lastPage - firstPage + 1 < maxVisible) {
    firstPage = Math.max(1, lastPage - maxVisible + 1);
  }
  const pages = Array.from({ length: lastPage - firstPage + 1 }, (_, i) => firstPage + i);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
      <p className="text-xs text-[#6C717C] font-mono tabular-nums">
        Mostrando <span className="text-[#A1A6B0]">{start}–{end}</span> de{' '}
        <span className="text-[#A1A6B0]">{totalItems}</span> {itemLabel}
      </p>

      <div className="inline-flex items-center gap-1 rounded-xl border hairline bg-[#17181B] p-1">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          aria-label="Página anterior"
          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-[#A1A6B0] hover:bg-[#24262B] hover:text-[#F4F4F5] disabled:opacity-35 disabled:hover:bg-transparent transition-colors"
        >
          <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span className="hidden sm:inline">Anterior</span>
        </button>

        {pages.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPageChange(p)}
            className={`min-w-[28px] rounded-lg px-2 py-1.5 font-mono text-xs tabular-nums transition-colors ${
              p === safePage
                ? 'bg-[#24262B] border hairline text-[#F4F4F5] font-medium'
                : 'text-[#6C717C] hover:text-[#F4F4F5]'
            }`}
          >
            {p}
          </button>
        ))}

        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          aria-label="Página siguiente"
          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-[#A1A6B0] hover:bg-[#24262B] hover:text-[#F4F4F5] disabled:opacity-35 disabled:hover:bg-transparent transition-colors"
        >
          <span className="hidden sm:inline">Siguiente</span>
          <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}
