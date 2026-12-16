import { ReactNode } from "react";

/** Sol: seçenekler. Sağ: seçilen içerik. */
export function Split({ side, children }: { side: ReactNode; children: ReactNode }) {
  return (
    <div className="split">
      <aside className="side">{side}</aside>
      <main className="main">{children}</main>
    </div>
  );
}

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return <section className="group"><h4>{title}</h4>{children}</section>;
}

export interface MenuItem<T extends string> { id: T; name: string; note?: string }

export function Menu<T extends string>({ items, value, onChange }: { items: MenuItem<T>[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="menu">
      {items.map((it, i) => (
        <button key={it.id} className={"menu-item" + (value === it.id ? " on" : "")} onClick={() => onChange(it.id)}>
          <span className="n">{i + 1}</span>
          <span>{it.name}{it.note && <small>{it.note}</small>}</span>
        </button>
      ))}
    </div>
  );
}
