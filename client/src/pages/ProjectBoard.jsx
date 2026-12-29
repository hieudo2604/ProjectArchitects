import React, { useEffect, useState, useRef } from "react";
import { Column } from "../components/board/Column";
import { useAuth } from "../contexts/AuthContext";
import { useParams } from "react-router-dom";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import {
  arrayUnion,
  collection,
  doc,
  addDoc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch
} from "firebase/firestore";
import {
  DndContext,
  closestCorners,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  DragOverlay
} from "@dnd-kit/core";
import { db } from "../config/firebase";

const KANBAN_COLUMNS = [
  { id: "todo", name: "To-Do" },
  { id: "in-progress", name: "In-Progress" },
  { id: "done", name: "Done" }
];

const createEmptyBoard = () => ({
  todo: [],
  "in-progress": [],
  done: []
});

export default function KanbanBoard({ projectId: projectIdProp }) {
  const { projectId: routeProjectId } = useParams();
  const projectId = projectIdProp || routeProjectId;
  const { user } = useAuth();
  const [tasksByColumn, setTasksByColumn] = useState(createEmptyBoard);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [memberMessage, setMemberMessage] = useState("");
  const [members, setMembers] = useState([]);
  const [membersLoading, setMembersLoading] = useState(true);
  const [boardLoading, setBoardLoading] = useState(true);
  const [activeTask, setActiveTask] = useState(null); // Add state for the active (dragged) task
  const [isClosed, setIsClosed] = useState(false);
  const [showAddTask, setShowAddTask] = useState(false);
  const [newTask, setNewTask] = useState("");

  //Add the check inside the component, where projectId is available
    useEffect(() => {
    setIsClosed(false);
    if (!projectId) return;

    return onSnapshot(doc(db, "projects", projectId), (snap) => {
      const endDate = snap.data()?.endDate;
      const today = new Date().toLocaleDateString("en-CA");
      setIsClosed(Boolean(endDate) && endDate < today);
    });
  }, [projectId]);

  //Configure sensors with an activation constraint (prevents accidental drags)
    const sensors = useSensors(
      useSensor(PointerSensor, {
        activationConstraint: {
          distance: 5, // must drag 5px before it activates
        },
      }),
      useSensor(KeyboardSensor, {
        coordinateGetter: sortableKeyboardCoordinates,
      })
    );

  //Add a handleDragStart handler
    const handleDragStart = (event) => {
      const { active } = event;
      const activeId = String(active.id);
      
      if (isClosed) return;

      for (const column of KANBAN_COLUMNS) {
        const task = tasksByColumn[column.id].find((t) => t.id === activeId);
        if (task) {
          setActiveTask(task);
          break;
        }
      }
    };

  useEffect(() => {
    if (!projectId) {
      setMembers([]);
      setMembersLoading(false);
      return undefined;
    }

    setMembersLoading(true);

    const projectRef = doc(db, "projects", projectId);
    const unsubscribe = onSnapshot(projectRef, async (projectSnapshot) => {
      if (!projectSnapshot.exists()) {
        setMembers([]);
        setMembersLoading(false);
        return;
      }

      const data = projectSnapshot.data();
      const memberIds = Array.isArray(data.memberIds) ? data.memberIds : [];

      if (memberIds.length === 0) {
        setMembers([]);
        setMembersLoading(false);
        return;
      }

      const memberDocs = await Promise.all(
        memberIds.map((memberId) => getDoc(doc(db, "users", memberId)))
      );

      setMembers(
        memberDocs
          .filter((memberDoc) => memberDoc.exists())
          .map((memberDoc) => ({
            id: memberDoc.id,
            ...memberDoc.data()
          }))
      );
      setMembersLoading(false);
    });

    return unsubscribe;
  }, [projectId]);

  useEffect(() => {
    let isActive = true;

    if (!projectId) {
      setTasksByColumn(createEmptyBoard());
      setBoardLoading(false);
      setSaveMessage("");
      return undefined;
    }

    setBoardLoading(true);
    setSaveMessage("");

    const loadBoardState = async () => {
      try {
        const projectRef = doc(db, "projects", projectId);
        const [projectSnapshot, tasksSnapshot] = await Promise.all([
          getDoc(projectRef),
          getDocs(collection(db, "projects", projectId, "tasks"))
        ]);

        if (!isActive) {
          return;
        }

        if (!projectSnapshot.exists()) {
          setTasksByColumn(createEmptyBoard());
          return;
        }

        const taskDocsById = new Map(
          tasksSnapshot.docs.map((taskDoc) => [
            taskDoc.id,
            { id: taskDoc.id, ...taskDoc.data() }
          ])
        );
        const boardState = projectSnapshot.data()?.boardState;

        if (boardState?.taskIdsByColumn) {
          const restoredState = KANBAN_COLUMNS.reduce((accumulator, column) => {
            const taskIds = Array.isArray(boardState.taskIdsByColumn[column.id])
              ? boardState.taskIdsByColumn[column.id]
              : [];

            accumulator[column.id] = taskIds
              .map((taskId) => taskDocsById.get(taskId))
              .filter(Boolean)
              .map((task) => ({
                id: task.id,
                title: task.title || "Untitled task",
                assignedUserIds: Array.isArray(task.assignedUserIds)
                  ? task.assignedUserIds
                  : []
              }));

            return accumulator;
          }, createEmptyBoard());

          setTasksByColumn(restoredState);
          return;
        }

        const fallbackState = createEmptyBoard();
        tasksSnapshot.docs.forEach((taskDoc) => {
          const taskData = taskDoc.data();
          const columnId = KANBAN_COLUMNS.some((column) => column.id === taskData.columnId)
            ? taskData.columnId
            : "todo";

          fallbackState[columnId].push({
            id: taskDoc.id,
            title: taskData.title || "Untitled task",
            assignedUserIds: Array.isArray(taskData.assignedUserIds)
              ? taskData.assignedUserIds
              : [],
            order: typeof taskData.order === "number" ? taskData.order : 0
          });
        });

        KANBAN_COLUMNS.forEach((column) => {
          fallbackState[column.id].sort((leftTask, rightTask) => {
            const leftOrder = typeof leftTask.order === "number" ? leftTask.order : 0;
            const rightOrder = typeof rightTask.order === "number" ? rightTask.order : 0;
            return leftOrder - rightOrder;
          });

          fallbackState[column.id] = fallbackState[column.id].map(({ order, ...task }) => task);
        });

        setTasksByColumn(fallbackState);
      } catch (error) {
        console.error("Error loading board state:", error);
        setTasksByColumn(createEmptyBoard());
      } finally {
        if (isActive) {
          setBoardLoading(false);
        }
      }
    };

    loadBoardState();

    return () => {
      isActive = false;
    };
  }, [projectId]);

  const addTask = (title, column) => {
    if (isClosed) return;
    const newTask = {
      id: Date.now().toString(),
      title,
      assignedUserIds: []
    };

    setTasksByColumn((prev) => ({
      ...prev,
      [column]: [...prev[column], newTask]
    }));
  };

  const deleteTask = (taskId) => {
    if (isClosed) return;
    setTasksByColumn((prev) => {
      const newState = { ...prev };
      for (const column in newState) {
        newState[column] = newState[column].filter((task) => task.id !== taskId);
      }
      return newState;
    });
  };

  const findTaskLocation = (taskId, state) => {
    for (const column of KANBAN_COLUMNS) {
      const index = state[column.id].findIndex((task) => task.id === taskId);
      if (index !== -1) {
        return { columnId: column.id, index };
      }
    }

    return null;
  };

  const isColumnId = (id) => KANBAN_COLUMNS.some((column) => column.id === id);

  const toggleMemberAssignment = (taskId, memberId) => {
  setTasksByColumn((prev) => {
    const nextState = { ...prev };

    if (isClosed) return;

    for (const column of KANBAN_COLUMNS) {
      const columnId = column.id;
      const taskIndex = nextState[columnId].findIndex((task) => task.id === taskId);

      if (taskIndex === -1) continue;

      const task = nextState[columnId][taskIndex];
      const assignedUserIds = Array.isArray(task.assignedUserIds) ? task.assignedUserIds : [];

      const updatedAssignedUserIds = assignedUserIds.includes(memberId)
        ? []
        : [memberId];

      nextState[columnId] = [...nextState[columnId]];
      nextState[columnId][taskIndex] = { ...task, assignedUserIds: updatedAssignedUserIds };
      break;
    }

    return nextState;
  });
};

  const handleAssignment = (taskId, memberId) => {
    if (isClosed) return;

    const task = Object.values(tasksByColumn).flat().find((t) => t.id === taskId);
    if (!task) return;

    if ((task.assignedUserIds || []).includes(memberId)) {
      pendingAssignments.current.delete(taskId);        // removed before saving
    } else {
      pendingAssignments.current.set(taskId, memberId); // waiting for save
    }
    toggleMemberAssignment(taskId, memberId);
  };

  const sendAssignmentNotifications = async () => {
    const project = await getDoc(doc(db, "projects", projectId));
    const tasks = Object.values(tasksByColumn).flat();

    for (const [taskId, memberId] of pendingAssignments.current) {
      const task = tasks.find((t) => t.id === taskId);
      const member = members.find((m) => m.id === memberId);

      if (task) {   // skips deleted tasks
        const body = `${project.data()?.name}: ${task.title} is assigned to ${member?.username || member?.email}.`;
        await Promise.all(
          [...new Set([memberId, user.uid])].map((uid) =>
            addDoc(collection(db, "users", uid, "notifications"), {
              title: "Task Assigned", body, read: false, createdAt: serverTimestamp(),
            })
          )
        );
      }
      pendingAssignments.current.delete(taskId);
    }
  };

  const handleDragEnd = (event) => {
    setActiveTask(null);
    const { active, over } = event;

    if (isClosed) return;

    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);

    setTasksByColumn((prev) => {
      const source = findTaskLocation(activeId, prev);
      if (!source) return prev;

      let destinationColumnId = source.columnId;
      let destinationIndex = prev[source.columnId].length - 1;

      if (isColumnId(overId)) {
        destinationColumnId = overId;
        destinationIndex = prev[destinationColumnId].length;
      } else {
        const overLocation = findTaskLocation(overId, prev);
        if (!overLocation) return prev;
        destinationColumnId = overLocation.columnId;
        destinationIndex = overLocation.index;
      }

      if (source.columnId === destinationColumnId) {
        if (source.index === destinationIndex) return prev;

        return {
          ...prev,
          [source.columnId]: arrayMove(
            prev[source.columnId],
            source.index,
            destinationIndex
          )
        };
      }

      const sourceTasks = [...prev[source.columnId]];
      const destinationTasks = [...prev[destinationColumnId]];

      const [movedTask] = sourceTasks.splice(source.index, 1);
      destinationTasks.splice(destinationIndex, 0, movedTask);

      return {
        ...prev,
        [source.columnId]: sourceTasks,
        [destinationColumnId]: destinationTasks
      };
    });
  };

  const handleSaveBoard = async () => {
    if (isClosed) return;
    if (!projectId) {
      setSaveMessage("Cannot save: missing project id.");
      return;
    }

    if (!user?.uid) {
      setSaveMessage("Cannot save: you must be logged in.");
      return;
    }

    try {
      setSaving(true);
      setSaveMessage("");
      await sendAssignmentNotifications().catch((err) =>
        console.error("Failed to send assignment notification:", err)
      );

      const boardColumns = KANBAN_COLUMNS.map((column) => ({
        id: column.id,
        name: column.name,
        taskCount: tasksByColumn[column.id].length
      }));

      const flatTasks = KANBAN_COLUMNS.flatMap((column) =>
        tasksByColumn[column.id].map((task, index) => ({
          id: task.id,
          title: task.title,
          assignedUserIds: Array.isArray(task.assignedUserIds)
            ? task.assignedUserIds
            : [],
          columnId: column.id,
          order: index,
          updatedBy: user.uid
        }))
      );

      const projectRef = doc(db, "projects", projectId);
      const tasksCollectionRef = collection(db, "projects", projectId, "tasks");
      const existingTasksSnapshot = await getDocs(tasksCollectionRef);

      const localTaskIds = new Set(flatTasks.map((task) => task.id));
      const batch = writeBatch(db);

      batch.set(
        projectRef,
        {
          boardState: {
            columns: boardColumns,
            taskIdsByColumn: KANBAN_COLUMNS.reduce((accumulator, column) => {
              accumulator[column.id] = tasksByColumn[column.id].map((task) => task.id);
              return accumulator;
            }, {}),
            totalTasks: flatTasks.length,
            lastSavedAt: serverTimestamp(),
            lastSavedBy: user.uid
          },
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );

      for (const task of flatTasks) {
        const taskRef = doc(db, "projects", projectId, "tasks", task.id);
        batch.set(
          taskRef,
          {
            title: task.title,
            assignedUserIds: task.assignedUserIds,
            columnId: task.columnId,
            order: task.order,
            updatedAt: serverTimestamp(),
            updatedBy: task.updatedBy
          },
          { merge: true }
        );
      }

      existingTasksSnapshot.forEach((taskDoc) => {
        if (!localTaskIds.has(taskDoc.id)) {
          batch.delete(taskDoc.ref);
        }
      });

      await batch.commit();
      setSaveMessage("Saved successfully!");
    } catch (error) {
      console.error("Error saving board:", error);
      setSaveMessage("Failed to save board.");
    } finally {
      setSaving(false);
    }
  };

  const pendingAssignments = useRef(new Map());

  useEffect(() => {
    pendingAssignments.current.clear();   // switching projects
  }, [projectId]);

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd} collisionDetection={closestCorners}>
      {isClosed && <p>🔒 This project is closed. The board is view-only.</p>}
      <fieldset
        disabled={isClosed}
        style={{ border: 0, padding: 0, margin: 0, minWidth: 0, pointerEvents: isClosed ? "none" : "auto" }}
      >
      <div style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          {/* Left: members */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", pointerEvents: "auto" }}>
            <strong>Board Members:</strong>
            {membersLoading ? (
              <span>Loading...</span>
            ) : members.length === 0 ? (
              <span>No members found.</span>
            ) : (
              members.map((member) => (
                <div
                  key={member.id}
                  title={[member.username, member.email].filter(Boolean).join("\n")}
                  style={{ width: 36, height: 36, borderRadius: "50%", background: "#1d4ed8", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, cursor: "pointer" }}
                >
                  {(member.username || member.email || "?").charAt(0).toUpperCase()}
                </div>
              ))
            )}
          </div>

          {/* Right: buttons */}
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" onClick={() => setShowAddTask(true)}
              style={{ padding: "8px 12px", border: "none", borderRadius: 6, background: "#1d4ed8", color: "#fff", height: 40 }}>
              Add Task
            </button>
            <button type="button" onClick={handleSaveBoard} disabled={saving}
              style={{ padding: "8px 12px", border: "none", borderRadius: 6, background: saving ? "#8aa4b3" : "#0f766e", color: "#fff", height: 40 }}>
              {saving ? "Saving..." : "Save Board"}
            </button>
          </div>
        </div>
        {saveMessage ? <p style={{ marginTop: 8 }}>{saveMessage}</p> : null}
      </div>

      {boardLoading ? <p>Loading board...</p> : null}

      <div style={{ display: "flex", gap: "16px", textAlign: "center" }}>
      {KANBAN_COLUMNS.map((column) => (
        <SortableContext
          key={column.id}
          items={tasksByColumn[column.id].map((t) => t.id)}  // ← wrap each column
          strategy={verticalListSortingStrategy}
        >
          <Column
            columnId={column.id}
            title={column.name}
            tasks={tasksByColumn[column.id]}
            members={members}
            currentUserId={user?.uid}
            onToggleAssignment={handleAssignment}
            onDelete={deleteTask}
          />
        </SortableContext>
      ))}
    </div>
    </fieldset>
    {showAddTask && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newTask.trim()) return;
              addTask(newTask.trim(), "todo");   // 🔵 always To-Do
              setNewTask("");
              setShowAddTask(false);
            }}
            style={{ background: "#fff", color: "#000", padding: 20, borderRadius: 8, width: 320 }}
          >
            <h5>Add Task</h5>
            <input autoFocus placeholder="Enter a new task..." value={newTask}
              onChange={(e) => setNewTask(e.target.value)}
              style={{ width: "100%", padding: 8, marginBottom: 12, boxSizing: "border-box" }} />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" onClick={() => { setNewTask(""); setShowAddTask(false); }}>Cancel</button>
              <button type="submit" disabled={!newTask.trim()}>Add</button>
            </div>
          </form>
        </div>
      )}
      {/* Ghost card that follows the cursor while dragging */}
      <DragOverlay>
        {activeTask ? (
          <div style={{
            padding: "10px 14px",
            background: "#fff",
            borderRadius: "8px",
            boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
            opacity: 0.95,
            cursor: "grabbing",
            fontWeight: 500,
            border: "2px solid #1d4ed8",
          }}>
            {activeTask.title}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}