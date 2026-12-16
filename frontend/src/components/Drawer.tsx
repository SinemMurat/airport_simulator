import { ReactNode, useEffect } from "react";

export default function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <>
      <div className="drawer-back" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label={title}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <h3>{title}</h3>
          <button className="btn secondary small" onClick={onClose}>Kapat</button>
        </div>
        {children}
      </aside>
    </>
  );
}
