export function LoadingState({ message = "Loading..." }) {
    return (
        <div role="status" className="w-full min-h-64 max-w-5xl p-4">
            <span className="sr-only">{message}</span>
            <div aria-hidden className="space-y-4 motion-safe:animate-pulse">
                <div className="h-5 w-1/3 rounded-lg bg-zinc-800" />
                {[1, 2, 3, 4].map(row => (
                    <div key={row} className="flex items-center gap-4 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                        <div className="size-10 rounded-full bg-zinc-800" />
                        <div className="flex-1 space-y-2">
                            <div className="h-3 w-1/3 rounded bg-zinc-700" />
                            <div className="h-2 w-2/3 rounded bg-zinc-800" />
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
