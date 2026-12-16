import { useCallback, useEffect, useState } from "react";
import { API_BASE, State, api } from "./api";
import OperationsDesk from "./pages/OperationsDesk";
import PassengerView from "./pages/PassengerView";
import NetworkLab from "./pages/NetworkLab";
import BenchmarkLab from "./pages/BenchmarkLab";
import AlgorithmMap from "./pages/AlgorithmMap";

type Page = "ops" | "pax" | "net" | "bench" | "map";

const PAGES: { id: Page; name: string }[] = [
  { id: "ops", name: "Operasyon Masası" },
  { id: "pax", name: "Yolcu Ekranı" },
  { id: "net", name: "Ağ ve Sıkıştırma" },
  { id: "bench", name: "Performans Laboratuvarı" },
  { id: "map", name: "Algoritma Haritası" },
];

export default function App() {
  const [page, setPage] = useState<Page>("ops");
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<State>("/api/session/state")
      .then(setState)
      .catch((e) => setError(e.message));
  }, []);

  const run = useCallback(async (path: string, body?: unknown) => {
    setBusy(true);
    setError(null);
    try {
      setState(await api<State>(path, body ?? {}));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }, []);

  const upload = useCallback(
    async (file: File) => {
      setBusy(true);
      setError(null);
      try {
        const fd = new FormData();
        fd.append("file", file);
        const q = state
          ? `?contact_gates=${state.config.contact_gates}&buffer_min=${state.config.buffer_min}&wide_body_first_four=${state.config.wide_body_first_four}&runway_policy=${state.config.runway_policy}`
          : "";
        const res = await fetch(API_BASE + "/api/session/upload-csv" + q, {
          method: "POST",
          body: fd,
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.detail ?? "CSV yüklenemedi.");
        }
        setState(await res.json());
      } catch (e: any) {
        setError(e.message);
      } finally {
        setBusy(false);
      }
    },
    [state]
  );

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="emblem">AOCC</span>
            <span>
              Havaalanı Operasyon Planlama ve Karar Destek Simülatörü
              <small>BMT317 Algoritmalar · AOCC / A-CDM + Yer Operasyonları</small>
            </span>
          </div>
          <nav className="tabs">
            {PAGES.map((p) => (
              <button
                key={p.id}
                className={"tab" + (page === p.id ? " active" : "")}
                onClick={() => setPage(p.id)}
              >
                {p.name}
              </button>
            ))}
          </nav>
        </div>
      </header>
      {error && (
        <div style={{ padding: "10px 20px 0" }}>
          <div className="banner err">
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h4>İşlem yapılamadı</h4>
                <p className="small">{error}</p>
              </div>
              <button className="btn secondary small" onClick={() => setError(null)}>
                Kapat
              </button>
            </div>
          </div>
        </div>
      )}
      {!state && !error && (
        <p className="spinner" style={{ padding: 22 }}>
          Sistem yükleniyor...
        </p>
      )}
      {state && page === "ops" && (
        <OperationsDesk state={state} run={run} upload={upload} busy={busy} />
      )}
      {state && page === "pax" && <PassengerView state={state} />}
      {state && page === "net" && <NetworkLab state={state} />}
      {page === "bench" && <BenchmarkLab />}
      {page === "map" && <AlgorithmMap />}
    </div>
  );
}