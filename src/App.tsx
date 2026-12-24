import { Route, Routes } from "react-router-dom";
import { Backdrop } from "./components/Backdrop";
import { configError } from "./lib/firebase";
import { HostPage } from "./pages/HostPage";
import { PlayerPage } from "./pages/PlayerPage";

export default function App() {
  if (configError) {
    return (
      <main className="shell">
        <h1>Setup needed</h1>
        <p className="banner" role="alert">{configError}</p>
      </main>
    );
  }

  return (
    <>
      <Backdrop />
      <Routes>
        <Route path="/" element={<HostPage />} />
        <Route path="/play" element={<PlayerPage />} />
      </Routes>
    </>
  );
}
