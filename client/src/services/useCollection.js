import { useEffect, useReducer, useState } from "react";
import { api } from "./api.js";

export function useCollection(resource, param, filter) {
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");
    const [revision, reload] = useReducer(value => value + 1, 0);
    const [search, setSearch] = useState("");
    const [query, setQuery] = useState("");
    const [page, setPage] = useState(1);
    const [pagination, setPagination] = useState(null);
    const [removing, setRemoving] = useState(null);

    useEffect(() => {
        const timer = setTimeout(() => {
            if (search.trim() !== query) {
                setPage(1);
                setQuery(search.trim());
            }
        }, 300);
        return () => clearTimeout(timer);
    }, [search, query]);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        let timer;
        async function load() {
            try {
                const params = { page, limit: 12, q: query };
                if (param) params[param] = filter;
                const data = await api.get("/api/" + resource, { params, signal });
                if (signal.aborted) return;
                const rows = data[resource];
                if (!rows.length && page > 1) {
                    setPage(Math.max(1, data.pagination.pages));
                    return;
                }
                setItems(rows);
                setPagination(data.pagination);
                setLoadError("");
                if (resource === "tasks" && rows.some(task => ["pending", "running"].includes(task.status))) {
                    timer = setTimeout(load, 4000);
                }
            } catch (err) {
                if (!signal.aborted) setLoadError(err.response?.data?.error || "Failed to load " + resource + ".");
            } finally {
                if (!signal.aborted) setLoading(false);
            }
        }

        setLoading(true);
        load();
        return () => {
            controller.abort();
            clearTimeout(timer);
        };
    }, [resource, param, filter, revision, page, query]);

    async function remove(id) {
        setRemoving(id);
        try {
            await api.delete("/api/" + resource + "/" + encodeURIComponent(id));
            setItems(rows => rows.filter(row => row._id !== id));
            reload();
        } finally {
            setRemoving(null);
        }
    }

    return {
        items: items.filter(row => row._id !== removing), loading, loadError, reload, remove,
        search, setSearch, query, pagination, setPage, resource
    };
}
