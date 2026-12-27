import { SearchBox, Pagination } from "../components/ui/CollectionControls.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useCollection } from "../services/useCollection.js";
import { useState, useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Plus, ListChecks, Play, RotateCcw, Ban, Trash2, ExternalLink } from "lucide-react";
import toast from "react-hot-toast";
import { AppLayout } from "../components/layout/AppLayout.jsx";
import { Button } from "../components/ui/Button.jsx";
import { StatusBadge } from "../components/ui/StatusBadge.jsx";
import { EmptyState } from "../components/ui/EmptyState.jsx";
import { LoadingState } from "../components/ui/LoadingState.jsx";
import { Table } from "../components/ui/Table.jsx";
import { Modal, ConfirmDialog } from "../components/ui/Modal.jsx";
import { Input, Select, Textarea } from "../components/ui/Input.jsx";
import { BotAvatar, formatDate, formatDuration } from "../utils/botIcons.jsx";
import { api } from "../services/api.js";

const FILTERS = [
    { key: "all", label: "All" },
    { key: "running", label: "Running" },
    { key: "completed", label: "Completed" },
    { key: "failed", label: "Failed" },
    { key: "cancelled", label: "Cancelled" },
];

export function TasksPage() {
    const { canWrite } = useAuth();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [bots, setBots] = useState([]);
    const [botState, setBotState] = useState("loading");
    const [filter, setFilter] = useState("all");
    const collection = useCollection("tasks", "status", filter);
    const { items: tasks, loading, loadError, reload } = collection;

    // Create modal
    const [showCreate, setShowCreate] = useState(searchParams.get("new") === "1");
    const [botId, setBotId] = useState(searchParams.get("botId") || "");
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [creating, setCreating] = useState(false);

    // Delete confirm
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);

    const requestedBot = searchParams.get("botId");
    useEffect(() => {
        if (!canWrite || !showCreate) return;
        const controller = new AbortController();
        const { signal } = controller;
        setBotState("loading");
        async function loadOptions() {
            let response;
            try {
                response = await api.get("/api/bots/options", { signal });
            } catch (error) {
                // Older servers may treat "options" as an invalid ObjectId.
                if (signal.aborted || ![400, 404, 500].includes(error.response?.status)) throw error;
                response = await api.get("/api/bots", { signal });
            }
            const options = response.bots;
            if (requestedBot && !options.some(bot => bot._id === requestedBot)) {
                const { bot } = await api.get("/api/bots/" + encodeURIComponent(requestedBot), { signal });
                if (bot?._id !== requestedBot) throw new Error("Selected bot unavailable");
                return [bot, ...options];
            }
            return options;
        }
        loadOptions().then(options => {
            if (signal.aborted) return;
            setBots(options);
            setBotId(current => requestedBot || (options.some(bot => bot._id === current) ? current : options[0]?._id || ""));
            setBotState("ready");
        }).catch(() => {
            if (!signal.aborted) setBotState("error");
        });
        return () => controller.abort();
    }, [canWrite, showCreate, requestedBot]);

    useEffect(() => {
        if (searchParams.get("new") === "1") {
            setShowCreate(true);
        }
    }, [searchParams]);

    const closeCreate = () => {
        setShowCreate(false);
        if (searchParams.has("new") || searchParams.has("botId")) {
            setSearchParams({});
        }
    };

    const handleCreateTask = async (e) => {
        e.preventDefault();
        if (!botId) {
            toast.error("Please select an active bot.");
            return;
        }
        if (!description.trim()) {
            toast.error("Please enter task instructions.");
            return;
        }
        setCreating(true);
        try {
            await api.post("/api/tasks", {botId, title: title.trim() || undefined, description: description.trim()});
            toast.success("Task started");
            closeCreate();
            reload();
        } catch (err) {
            toast.error(err.response?.data?.error || "Failed to create task.");
        } finally {
            setCreating(false);
        }
    };

    const [cancelling, setCancelling] = useState(null);
    const handleCancel = async (e, task) => {
        e.stopPropagation();
        try {
            setCancelling(task._id);
            await api.post(`/api/tasks/${task._id}/cancel`);
            toast.success("Task cancelled");
        } catch (err) {
            toast.error(err.response?.data?.error || "Failed to cancel task.");
        } finally {
            setCancelling(null);
            reload();
        }
    };

    const handleRetry = async (e, task) => {
        e.stopPropagation();
        try {
            await api.post(`/api/tasks/${task._id}/retry`);
            toast.success("Task restarted");
            reload();
        } catch (err) {
            toast.error(err.response?.data?.error || "Failed to retry task.");
        }
    };

    const handleDelete = async () => {
        if (!deleteTarget) return;
        setDeleting(true);
        try {
            setDeleteTarget(null);
            await collection.remove(deleteTarget._id);
            toast.success("Task deleted");
        } catch (err) {
            toast.error(err.response?.data?.error || "Failed to delete task.");
        } finally {
            setDeleting(false);
        }
    };

    const columns = [
        {
            key: "title",
            header: "Task",
            render: (row) => (
                <div className="max-w-xs sm:max-w-sm">
                    <p className="text-zinc-100 truncate">{row.title}</p>
                    <p className="text-xs text-zinc-400 truncate">{row.description}</p>
                </div>
            ),
        },
        {
            key: "bot",
            header: "Bot",
            render: (row) => (
                <div className="flex items-center gap-2">
                    <BotAvatar name={row.botId?.avatar} className="size-7" />
                    <span className="text-[13px] text-zinc-300">{row.botId?.name || "Deleted Bot"}</span>
                </div>
            ),
        },
        {
            key: "status",
            header: "Status",
            render: (row) => <StatusBadge status={row.status} />,
        },
        {
            key: "createdAt",
            header: "Created",
            render: (row) => <span className="text-xs text-zinc-400">{formatDate(row.createdAt)}</span>,
        },
        {
            key: "durationMs",
            header: "Duration",
            render: (row) => <span className="text-xs text-zinc-400">{formatDuration(row.durationMs)}</span>,
        },
        {
            key: "actions",
            header: "",
            className: "text-right",
            render: (row) => (
                <div className="flex items-center justify-end gap-1">
                    {canWrite && ["running", "pending"].includes(row.status) && (
                        <button onClick={(e) => handleCancel(e, row)} disabled={!!cancelling} aria-busy={cancelling === row._id} title="Cancel task" className="p-1.5 text-zinc-400 hover:text-rose-400 rounded-full hover:bg-rose-500/10 transition cursor-pointer">
                            <Ban className="size-3.5" />
                        </button>
                    )}
                    {canWrite && ["failed", "cancelled"].includes(row.status) && (
                        <button onClick={(e) => handleRetry(e, row)} title="Retry task" className="p-1.5 text-zinc-400 hover:text-zinc-100 rounded-full hover:bg-zinc-800 transition cursor-pointer">
                            <RotateCcw className="size-3.5" />
                        </button>
                    )}
                    <Link to={`/tasks/${row._id}`} onClick={(e) => e.stopPropagation()} title="View details" className="p-1.5 text-zinc-400 hover:text-zinc-100 rounded-full hover:bg-zinc-800 transition">
                        <ExternalLink className="size-3.5" />
                    </Link>
                    {canWrite && <button
                        onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTarget(row);
                        }}
                        title="Delete task"
                        className="p-1.5 text-zinc-400 hover:text-rose-400 rounded-full hover:bg-rose-500/10 transition cursor-pointer"
                    >
                        <Trash2 className="size-3.5" />
                    </button>}
                </div>
            ),
        },
    ];

    return (
        <AppLayout
            title="Tasks"
            subtitle="Assign work to your bots and monitor live execution."
            actions={canWrite &&
                <Button size="sm" onClick={() => setShowCreate(true)}>
                    <Plus className="size-3.5" />
                    New Task
                </Button>
            }
        >
            {/* Filters */}
            <div className="flex flex-wrap items-center gap-1.5 mb-4">
                {FILTERS.map((f) => (
                    <button
                        key={f.key}
                        onClick={() => { setFilter(f.key); collection.setPage(1); }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${filter === f.key ? "bg-zinc-100 text-zinc-950" : "bg-zinc-900 text-zinc-400 border border-zinc-800 hover:bg-zinc-800 hover:text-zinc-200"}`}
                    >
                        {f.label}
                    </button>
                ))}
            </div>

            <SearchBox collection={collection} />
            {loading ? (
                <LoadingState message="Loading tasks..." />
            ) : loadError ? (
                <EmptyState title={loadError} action={<Button onClick={reload}>Try again</Button>} />
            ) : tasks.length === 0 ? (
                <EmptyState
                    icon={ListChecks}
                    title="No tasks found"
                    description={collection.query ? "Try another title or description." : !canWrite ? "No tasks match this filter." : filter === "all" ? "Create a task and assign it to one of your bots to get started." : `No ${filter} tasks right now.`}
                    action={canWrite && !collection.query &&
                        <Button size="sm" onClick={() => setShowCreate(true)}>
                            <Plus className="size-3.5" />
                            Create Task
                        </Button>
                    }
                />
            ) : (
                <Table columns={columns} data={tasks} onRowClick={(row) => navigate(`/tasks/${row._id}`)} />
            )}

            {/* Create Task Modal */}
            <Modal open={showCreate && canWrite} onClose={closeCreate} title="Create New Task" description="Select a bot and describe what you want it to accomplish.">
                {botState === "loading" ? <LoadingState message="Loading bots..." />
                    : botState === "error" ? <p role="alert">Could not load bots. Reopen this form to retry.</p>
                    : bots.length === 0 ? (
                    <div className="text-center py-4 space-y-3">
                        <p className="text-xs text-zinc-400">You need at least one bot before creating a task.</p>
                        <Link to="/bots/new">
                            <Button size="sm">Create a Bot</Button>
                        </Link>
                    </div>
                ) : (
                    <form onSubmit={handleCreateTask} className="space-y-4">
                        <Select label="Assigned Bot *" value={botId} onChange={(e) => setBotId(e.target.value)}>
                            {bots.map((b) => (
                                <option key={b._id} value={b._id}>
                                    {b.name}
                                </option>
                            ))}
                        </Select>

                        <Input label="Task Title (Optional)" placeholder="e.g. Compare AI CRM tools and export CSV" value={title} onChange={(e) => setTitle(e.target.value)} />

                        <Textarea label="Task Instructions *" rows={5} placeholder="Describe the goal, websites or APIs to check, and any report format (CSV, TXT, JSON) you want generated..." value={description} onChange={(e) => setDescription(e.target.value)} required />

                        <div className="flex justify-end gap-2 pt-2">
                            <Button variant="outline" onClick={closeCreate} disabled={creating}>
                                Cancel
                            </Button>
                            <Button type="submit" loading={creating}>
                                <Play className="size-3.5" />
                                Start Execution
                            </Button>
                        </div>
                    </form>
                )}
            </Modal>

            <Pagination collection={collection} />
            <ConfirmDialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} onConfirm={handleDelete} loading={deleting} title="Delete Task" description={`Delete "${deleteTarget?.title}" and its execution logs?`} confirmLabel="Delete" />
        </AppLayout>
    );
}
