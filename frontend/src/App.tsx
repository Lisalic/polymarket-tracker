import { Outlet } from "react-router-dom";
import "./App.css";

export default function App() {
  return (
    <div className="app">
      <header className="app-header">
        <h1>Polymarket monitor</h1>
      </header>
      <Outlet />
    </div>
  );
}
