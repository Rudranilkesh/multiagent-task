import { useEffect, useReducer, useState } from "react";
import { api } from "./api.js";

export function useCollection(resource, param, filter) {
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");
    const [revision, reload] = useReducer(value => value + 1, 0);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        let timer;

        async function load() {
            try {
                const data = await api.get("/api/" + resource, { params: { [param]: filter }, signal });
                if (signal.aborted) return;
                const rows = data[resource];
                setItems(rows);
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
    }, [resource, param, filter, revision]);

    return { items, loading, loadError, reload };
}
