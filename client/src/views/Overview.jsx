import { useEffect, useState } from "react";
import { arrayUnion, collection, doc, getDoc, setDoc, getDocs, onSnapshot, query, updateDoc, where } from "firebase/firestore";
import { useAuth } from "../contexts/AuthContext";
import { db } from "../config/firebase";
import emailjs from "@emailjs/browser";

const card = { border: "1px solid #8886", borderRadius: 12, padding: 16, minWidth: 0 };
const header = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 12 };
const memberRow = { display: "grid", gridTemplateColumns: "1fr 2fr", gap: 12, padding: "8px 0" };
const field = { width: "100%", padding: 8, marginBottom: 12, boxSizing: "border-box" };
const btn = (background) => ({ background, color: "#fff", border: "none", borderRadius: 6, padding: "8px 14px", cursor: "pointer" });
const STATUSES = [
  { id: "done", label: "Completed", color: "#22c55e" },
  { id: "in-progress", label: "In-Progress", color: "#f59e0b" },
  { id: "todo", label: "To-do", color: "#3b82f6" },
];

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good Morning";
  if (hour < 18) return "Good Afternoon";
  return "Good Evening";
}

function Overview() {
  const { user } = useAuth();
  const [username, setUsername] = useState("");
  const [projects, setProjects] = useState([]);
  const [members, setMembers] = useState([]);
  const [chosenId, setChosenId] = useState("");
  const [tasks, setTasks] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [email, setEmail] = useState("");
  const [inviteId, setInviteId] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const today = new Date().toLocaleDateString("en-CA");
  const isClosed = (p) => Boolean(p.endDate) && p.endDate < today;
  const closedCount = projects.filter(isClosed).length;
  const projectId = projects.some((p) => p.id === chosenId) ? chosenId : projects[0]?.id;

  useEffect(() => {
    if (!user) return;
    getDoc(doc(db, "users", user.uid))
      .then((snap) => setUsername(snap.data()?.username || ""))
      .catch(console.error);
    const q = query(collection(db, "projects"), where("memberIds", "array-contains", user.uid));
    return onSnapshot(q, (snap) => setProjects(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, [user]);

  // Unique members across all projects
  useEffect(() => {
    let cancelled = false;
    const ids = [...new Set(projects.flatMap((p) => p.memberIds || []))];
    Promise.all(ids.map((id) => getDoc(doc(db, "users", id))))
      .then((snaps) => {
        if (!cancelled) setMembers(snaps.filter((s) => s.exists()).map((s) => ({ id: s.id, ...s.data() })));
      })
      .catch(console.error);
    return () => { cancelled = true; };
  }, [projects]);

  // Tasks of the selected project
  useEffect(() => {
    setTasks([]);
    if (!projectId) return;
    return onSnapshot(collection(db, "projects", projectId, "tasks"), (snap) =>
      setTasks(snap.docs.map((d) => d.data()))
    );
  }, [projectId]);

  const counts = STATUSES.map((s) => ({ ...s, count: tasks.filter((t) => t.columnId === s.id).length }));
  const total = counts.reduce((sum, s) => sum + s.count, 0);
  let end = 0;
  const slices = counts.map((s) => {
    const start = end;
    end += total ? (s.count / total) * 100 : 0;
    return `${s.color} ${start}% ${end}%`;
  });

  const closeAdd = () => {
    setShowAdd(false);
    setEmail("");
    setInviteId("");
    setMessage("");
  };

  const handleInvite = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const found = await getDocs(query(collection(db, "users"), where("email", "==", email.trim())));
      if (found.empty) {
        const invited = email.trim().toLowerCase();
        await setDoc(doc(db, "invites", `${inviteId}_${invited}`), {
          email: invited,
          projectId: inviteId,
          invitedBy: user.uid,
        });
        await emailjs.send(
          import.meta.env.VITE_EMAILJS_SERVICE_ID,
          import.meta.env.VITE_EMAILJS_TEMPLATE_ID,
        {
          to_email: invited,
          project_name: projects.find((p) => p.id === inviteId)?.name,
          link: window.location.origin,
        },
        { publicKey: import.meta.env.VITE_EMAILJS_PUBLIC_KEY }
      );
      setMessage("✅ Invite sent!");
      return;
    }
      await updateDoc(doc(db, "projects", inviteId), { memberIds: arrayUnion(found.docs[0].id) });
      closeAdd();
    } catch (err) {
      console.error("Invite failed:", err);
      setMessage("Could not add the member.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h2 style={{ margin: 0 }}>{getGreeting()}, {username || "User"}!</h2>
      <hr />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 24, marginBottom: 24 }}>
        {[["Total Projects", projects.length], ["Closed Projects", closedCount], ["On-going Projects", projects.length - closedCount]].map(
          ([label, value]) => (
            <div key={label} style={card}>
              <div>{label}</div>
              <div style={{ fontSize: 40, fontWeight: 700 }}>{value}</div>
            </div>
          )
        )}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 24 }}>
        <div style={card}>
          <div style={header}>
            <strong>Team Collaboration</strong>
            <button style={btn("#0d6efd")} onClick={() => setShowAdd(true)}>Add</button>
          </div>
          <div style={{ ...memberRow, fontWeight: 600 }}><span>Name</span><span>Projects</span></div>
          <div style={{ maxHeight: 260, overflowY: "auto" }}>
            {members.map((m) => (
              <div key={m.id} style={{ ...memberRow, borderTop: "1px solid #8883" }}>
                <span>{m.username || m.email}</span>
                <span>{projects.filter((p) => p.memberIds?.includes(m.id)).map((p) => p.name).join(", ")}</span>
              </div>
            ))}
          </div>
        </div>

        <div style={card}>
          <div style={header}>
            <strong>Project Progress</strong>
            <select value={projectId || ""} onChange={(e) => setChosenId(e.target.value)} style={{ padding: 6, maxWidth: "55%" }}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div style={{
            width: 180, height: 180, borderRadius: "50%", margin: "16px auto",
            background: total ? `conic-gradient(${slices.join(", ")})` : "#8884",
            // the mask cuts the hole that makes it a donut
            mask: "radial-gradient(circle, transparent 55px, #000 56px)",
            WebkitMask: "radial-gradient(circle, transparent 55px, #000 56px)",
          }} />
          <div style={{ textAlign: "center", marginBottom: 12 }}>{total ? `${total} tasks` : "No tasks yet"}</div>
          <div style={{ display: "flex", justifyContent: "space-around" }}>
            {counts.map((s) => (
              <div key={s.id} style={{ textAlign: "center" }}>
                <div style={{ color: s.color, fontWeight: 700 }}>● {s.label}</div>
                <div>{s.count}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {showAdd && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
          <form onSubmit={handleInvite} style={{ background: "#fff", color: "#000", padding: 20, borderRadius: 8, width: 320 }}>
            <h5>Add Member</h5>
            <input type="email" required placeholder="Member email" style={field}
              value={email} onChange={(e) => setEmail(e.target.value)} />
            <select required style={field} value={inviteId} onChange={(e) => setInviteId(e.target.value)}>
              <option value="">Select a project</option>
              {projects.filter((p) => !isClosed(p)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {message && <p style={{ color: "#dc3545" }}>{message}</p>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" style={btn("#6c757d")} onClick={closeAdd}>Cancel</button>
              <button type="submit" style={btn("#0d6efd")} disabled={busy}>{busy ? "Adding..." : "Add"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default Overview;

