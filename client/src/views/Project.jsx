import { useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { doc, getDoc, collection, query, where, orderBy, onSnapshot } from "firebase/firestore";
import { db } from "../config/firebase";
import "./Project.css";
import ProjectActions from "./ProjectActions";
import { Link } from "react-router-dom";
//import Calendar from 'react-calendar';
//import 'react-calendar/dist/Calendar.css';

function Project() {
  const { user } = useAuth();
  //const [value, onChange] = useState(new Date());
  const [projects, setProjects] = useState([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [membersByProject, setMembersByProject] = useState({});

  useEffect(() => {
  if (!user) { setLoadingProjects(false); return; }

  const q = query(
    collection(db, "projects"),
    where("memberIds", "array-contains", user.uid),
    orderBy("createdAt", "desc")
  );

  const unsubscribe = onSnapshot(q, async (snapshot) => {
    const fetched = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    setProjects(fetched);
    setLoadingProjects(false);

    // ← add this block to fetch members for each project
    const membersMap = {};
    await Promise.all(
      fetched.map(async (project) => {
        const memberIds = Array.isArray(project.memberIds) ? project.memberIds : [];
        const memberDocs = await Promise.all(
          memberIds.map((memberId) => getDoc(doc(db, "users", memberId)))
        );
        membersMap[project.id] = memberDocs
          .filter((d) => d.exists())
          .map((d) => ({ id: d.id, ...d.data() }));
      })
    );
    setMembersByProject(membersMap);  // ← update state
  });

  return unsubscribe;
}, [user]);

  const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local time
  const isClosed = (p) => Boolean(p.endDate) && p.endDate < today;
  const openProjects = projects.filter((p) => !isClosed(p));
  const closedProjects = projects.filter(isClosed);

  const columns = { display: "grid", gridTemplateColumns: "3.5fr 3.0fr 1.5fr", columnGap: 24 };

  const renderBox = (title, list) => (
    <div style={{ border: "1px solid #444", borderRadius: 5, padding: 10, marginBottom: 16 }}>
      <div style={{ ...columns, paddingLeft: 20, marginBottom: 10 }}>
        <h6 style={{ margin: 0, marginLeft: -20 }}>{title}</h6>
        <h6 style={{ margin: 0 }}>Start date</h6>
        <h6 style={{ margin: 0 }}>End date</h6>
      </div>

      {list.length === 0 ? (
        <p style={{ margin: 0 }}>Nothing to display</p>
      ) : (
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          {list.map((project) => (
            <li key={project.id}>
              <div style={columns}>
                <Link to={{ search: `?page=board&projectId=${project.id}` }}>{project.name}</Link>
                <span>{project.startDate || "Not set"}</span>
                <span>{project.endDate || "Not set"}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );


  return (
    <div>
      <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <h2 style={{ margin: 0 }}>
          Projects
        </h2>
        <ProjectActions user={user} projects={projects} />
      </div>
      <hr />
      {loadingProjects ? (
        <div className="projects-container">
          <p className="projects-empty">Loading projects...</p>
        </div>
      ) : projects.length === 0 ? (
        <div className="projects-container">
          <p className="projects-empty">No projects yet. Create one to get started.</p>
        </div>
      ) : (
        <>
          {renderBox("Projects", openProjects)}
          {renderBox("Closed Projects", closedProjects)}
        </>
      )}
      </>
      <br></br>
      
      {/*
      <div className="calendar-wrapper">
        <Calendar onChange={onChange} value={value} />
      </div>
      */}
      

      {/*

      <div style={{ border: "1px solid #444", borderRadius: "5px", padding: "10px", width: "320px", height: "auto" }}>
        <h6 style={{ marginTop: 0 }}>Board Members</h6>
        {(() => {
          const allMembers = Object.values(membersByProject)
            .flat()
            .filter((member, index, self) =>
              self.findIndex((m) => m.id === member.id) === index
            );
          return allMembers.length === 0 ? (
            <p style={{ color: "#000" }}>No members found.</p>
          ) : (
            <ul style={{ paddingLeft: "20px", margin: 0, color: "#000" }}>
              {allMembers.map((member) => (
                <li key={member.id}>
                  {member.username || member.email || member.id}
                </li>
              ))}
            </ul>
          );
        })()}
      </div>
      */}
    </div>
  );
}

export default Project;
