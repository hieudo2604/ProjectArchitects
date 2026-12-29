import { useState, useEffect } from 'react';
import Header from '../components/layout/Header';
import './Home.css';
import { useAuth } from '../contexts/AuthContext';
import { healthCheck } from '../services/api';
import './Home.css';
import LandingPage from '../pages/LandingPage';

function Home() {
  const { user, logout } = useAuth();
  const [serverStatus, setServerStatus] = useState('checking...');

  const checkServerHealth = async () => {
    try {
      const response = await healthCheck();
      setServerStatus(response.status === 'ok' ? '✓ Connected' : '✗ Error');
    } catch {
      setServerStatus('✗ Disconnected');
    }
  };

  useEffect(() => {
    // Check server health on component mount
    // eslint-disable-next-line react-hooks/set-state-in-effect
    checkServerHealth();
  }, []);

  // Landing page content
  return (
    <div className="home">
      <Header />
      <LandingPage />
    </div>
  );
}

export default Home;
