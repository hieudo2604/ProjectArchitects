import React, { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import useDarkmode from "../components/layout/Darkmode";
import Sidebar from "../components/layout/Sidebar";
import "./Dashboard.css";
import About from "../views/About"
import Logout from "../components/auth/Logout";
import Overview from "../views/Overview";
import Project from "../views/Project";
import Notification from "../views/Notification";
import ProjectBoard from "../pages/ProjectBoard";

function Dashboard() {
  const [isDark, setIsDark] = useDarkmode("isDark", false);
  const [isOpen, setIsOpen] = useState(true);
  const navigate = useNavigate();
  const location = useLocation();
  const activePage = new URLSearchParams(location.search).get("page") || "overview";
  const selectedProjectId = new URLSearchParams(location.search).get("projectId");

  const setActivePage = (page, projectId) => {
    const searchParams = new URLSearchParams();
    searchParams.set("page", page);

    if (projectId) {
      searchParams.set("projectId", projectId);
    } else if (page === "board" && selectedProjectId) {
      searchParams.set("projectId", selectedProjectId);
    }

    navigate(`/dashboard?${searchParams.toString()}`);
  };

  return (
    <div className="App" data-theme={isDark ? "dark" : "light"}>
      <Sidebar isDark={isDark} handleChange={() => setIsDark(!isDark)} setActivePage={setActivePage} isOpen={isOpen} setIsOpen={setIsOpen}/>
      <main className={`content ${isDark ? "dark" : "light"}  ${isOpen ? "expanded" : "collapsed"}`}>
        {activePage ==="about" && <About />}
        {/*{activePage ==="overview" && <Overview />} */}
        {activePage ==="project" && <Project />}
        {activePage === "overview" && <Overview setActivePage={setActivePage} />} 
        {activePage === "board" && <ProjectBoard projectId={selectedProjectId} />}
        {activePage ==="notification" && <Notification />}
        {activePage ==="logout" && <Logout />}
      </main>
    </div>
  );
}

export default Dashboard;