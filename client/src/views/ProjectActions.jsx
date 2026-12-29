import { useState } from "react";
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "../config/firebase";

const overlay = {
  position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)",
  display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000,
};
const modal = { background: "#fff", color: "#000", padding: 20, borderRadius: 8, width: 320 };
const field = { width: "100%", padding: 8, marginBottom: 12, boxSizing: "border-box" };
const row = { display: "flex", justifyContent: "flex-end", gap: 8 };
const button = (background) => ({
  background, color: "#fff", border: "none", borderRadius: 5, padding: "8px 14px", cursor: "pointer",
});

const BLUE = "#0d6efd";
const RED = "#dc3545";
const GRAY = "#6c757d";
const GREEN = "#198754";

function ProjectActions({ user, projects }) {
    const [mode, setMode] = useState(null); // "create" | "delete" | null
    const [name, setName] = useState("");
    const [startDate, setStartDate] = useState("");
    const [endDate, setEndDate] = useState("");
    const [changeDate, setChangeDate] = useState("");
    const [selectedId, setSelectedId] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const close = () => {
        setMode(null);
        setName("");
        setSelectedId("");
        setError("");
        setStartDate("");
        setEndDate("");
        setChangeDate("");
    };

    const run = async (action, failMessage) => {
        setBusy(true);
        setError("");
        try {
        await action();
        close();
        } catch (err) {
        console.error(failMessage, err);
        setError(failMessage);
        } finally {
        setBusy(false);
        }
    };

    const sendNotification = async (title, body) => {
        try {
            await addDoc(collection(db, "users", user.uid, "notifications"), {
            title,
            body,
            read: false,
            createdAt: serverTimestamp(),
            });
        } catch (err) {
            console.error("Failed to send notification:", err);
        }
    };

    const handleCreate = (e) => {
        e.preventDefault();
        if (!name.trim() || !user || !startDate || !endDate || endDate < startDate) return;
        run(async () => {
            await addDoc(collection(db, "projects"), {
                name: name.trim(),
                startDate,
                endDate,
                ownerId: user.uid,
                memberIds: [user.uid],
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
            });
            await sendNotification("Project Created", `${name.trim()} has been created successfully.`);
        }, "Could not create the project.");
    };

    const handleDelete = (e) => {
        e.preventDefault();
        const project = projects.find((p) => p.id === selectedId);
        if (!project) return;

        run(async () => {
            await deleteDoc(doc(db, "projects", project.id));
            await sendNotification("Project Deleted", `${project.name} has been deleted.`);
        }, "Could not delete the project.");
    };

    const selected = projects.find((p) => p.id === selectedId);
    const handleChangeDate = (e) => {
        e.preventDefault();
        if (!selected || !changeDate) return;
        if (selected.startDate && changeDate < selected.startDate) return;

        run(async () => {
            await updateDoc(doc(db, "projects", selected.id), {
                endDate: changeDate,
                updatedAt: serverTimestamp(),
            });
            await sendNotification("Project Date Changed", `${selected.name} end date has been changed to ${changeDate}.`);
        }, "Could not change the project date.");
    }

    const modes = {
      create: { title: "Create Project", label: "Create", color: BLUE, submit: handleCreate,
        ready: name.trim() && startDate && endDate },
      delete: { title: "Delete Project", label: "Delete", color: RED, submit: handleDelete,
        ready: selectedId },
      date: { title: "Change End Date", label: "Update", color: GREEN, submit: handleChangeDate,
        ready: selectedId && changeDate },
    };
    const current = modes[mode];

return (
  <>
    <div style={{ display: "flex", gap: 8 }}>
      <button style={button(BLUE)} onClick={() => setMode("create")}>Create Project</button>
      <button style={button(RED)} onClick={() => setMode("delete")}>Delete Project</button>
      <button style={button(GREEN)} onClick={() => setMode("date")}>Change Date</button>
    </div>

    {current && (
      <div style={overlay}>
        <form style={modal} onSubmit={current.submit}>
          <h5>{current.title}</h5>

          {mode === "create" ? (
            <>
              <input style={field} autoFocus placeholder="Project name"
                value={name} onChange={(e) => setName(e.target.value)} />
              <label>Start date</label>
              <input style={field} type="date" required
                value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              <label>End date</label>
              <input style={field} type="date" required min={startDate}
                value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </>
          ) : (
            <select style={field} value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
              <option value="">Select a project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          )}

          {mode === "date" && (
            <>
              <label>New end date</label>
              <input style={field} type="date" required min={selected?.startDate}
                value={changeDate} onChange={(e) => setChangeDate(e.target.value)} />
            </>
          )}

          {error && <p style={{ color: RED }}>{error}</p>}

          <div style={row}>
            <button type="button" style={button(GRAY)} onClick={close} disabled={busy}>Cancel</button>
            <button type="submit" style={button(current.color)} disabled={busy || !current.ready}>
              {current.label}
            </button>
          </div>
        </form>
      </div>
    )}
  </>
  );
}

export default ProjectActions;