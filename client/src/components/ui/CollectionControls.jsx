import { Search, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./Button.jsx";

export function SearchBox({ collection }) {
    const { resource, search, setSearch } = collection;
    return (
        <label className="mb-4 flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900 px-4 focus-within:border-blue-400">
            <Search className="size-4 shrink-0 text-zinc-400" aria-hidden />
            <input type="search" maxLength={80} value={search} onChange={e => setSearch(e.target.value)}
                placeholder={"Search " + resource} aria-label={"Search " + resource}
                className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-zinc-400" />
        </label>
    );
}

export function Pagination({ collection }) {
    const { pagination, setPage, loading, loadError } = collection;
    if (!pagination || pagination.pages < 2 || loadError) return null;
    const { page, pages, total } = pagination;
    return (
        <nav aria-label="Pagination" className="mt-5 flex items-center justify-between gap-2 text-xs text-zinc-400">
            <span aria-live="polite">{total} results</span>
            <div className="flex items-center gap-3">
                <Button variant="outline" size="sm" aria-label="Previous page" disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>
                    <ChevronLeft size={16} />
                </Button>
                <span>Page {page} of {pages}</span>
                <Button variant="outline" size="sm" aria-label="Next page" disabled={loading || page >= pages} onClick={() => setPage(page + 1)}>
                    <ChevronRight size={16} />
                </Button>
            </div>
        </nav>
    );
}
