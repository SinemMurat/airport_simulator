import { useEffect, useMemo, useState } from "react";
import { State, api } from "../api";
import NetworkMap, { NEdge, NNode } from "../components/NetworkMap";
import { Group, Split } from "../components/Split";

interface MapData {
  nodes: NNode[];
  taxi_edges: NEdge[];
  closed_ids: number[];
  gate_ids: number[];
  remote_ids: number[];
  exit_ids: number[];
  runway_ids: number[];
  terminal_id: number;
}

interface Method {
  name: string;
  approach: string;
  complexity: string;
  distance: number;
  steps: number;
  compares: number;
  time_us: number;
}

interface RouteRes {
  path: number[];
  path_labels: string[];
  distance_m: number;
  minutes: number;
  all_agree: boolean;
  methods: Method[];
}

export default function NetworkLab({ state }: { state: State }) {
  const [map, setMap] = useState<MapData | null>(null);
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);
  const [route, setRoute] = useState<RouteRes | null>(null);
  const [routeErr, setRouteErr] = useState<string | null>(null);

  const dep = state.config.contact_gates + "|" + state.closed_gates.join(",");

  useEffect(() => {
    api<MapData>("/api/network/map").then((m) => {
      setMap(m);
      setFrom((f) => f ?? m.exit_ids[1]);
      setTo((t) =>
        t !== null &&
        !m.closed_ids.includes(t) &&
        m.nodes.some((n) => n.id === t && (n.kind === "gate" || n.kind === "remote"))
          ? t
          : m.gate_ids.find((gid) => !m.closed_ids.includes(gid)) ?? m.gate_ids[0]
      );
    });
  }, [dep]);

  useEffect(() => {
    if (from === null || to === null) return;
    setRouteErr(null);
    api<RouteRes>("/api/network/route", { from_id: from, to_id: to })
      .then(setRoute)
      .catch((e) => {
        setRoute(null);
        setRouteErr(e.message);
      });
  }, [from, to, dep]);

  const label = (id: number) => map?.nodes.find((n) => n.id === id)?.label ?? "";
  const starts = useMemo(() => (map ? [...map.runway_ids, ...map.exit_ids] : []), [map]);
  const ends = useMemo(
    () => (map ? [...map.gate_ids, ...map.remote_ids].filter((i) => !map.closed_ids.includes(i)) : []),
    [map]
  );
  const pathEdges = route ? route.path.slice(1).map((v, i) => ({ u: route.path[i], v })) : [];

  return (
    <Split
      side={
        <>
          <Group title="Rota Seçimi">
            <div className="toolbar">
              <label className="field">
                Çıkış Noktası (Pist)
                <select value={from ?? ""} onChange={(e) => setFrom(+e.target.value)}>
                  {starts.map((i) => (
                    <option key={i} value={i}>
                      {label(i)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Hedef Kapı / Park
                <select value={to ?? ""} onChange={(e) => setTo(+e.target.value)}>
                  {ends.map((i) => (
                    <option key={i} value={i}>
                      {label(i)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </Group>

          <p className="muted small">
            Operasyon Masası’nda tüm gün bakıma alınan kapılar taksi rotasında otomatik olarak
            devre dışı bırakılır.
          </p>
        </>
      }
    >
      <section className="card">
        <header>
          <div>
            <h3>Pistten Kapıya En Kısa Taksi Rotası</h3>
            <p>Dijkstra (Dizi & Min-Heap) ve Floyd–Warshall algoritmalarıyla yer yönlendirme</p>
          </div>
        </header>

        {routeErr && (
          <div className="notice bad" style={{ marginBottom: 10 }}>
            {routeErr}
          </div>
        )}

        {route && (
          <div className="notice ok" style={{ marginBottom: 10 }}>
            <strong>{route.path_labels.join(" → ")}</strong> · {route.distance_m} metre, yaklaşık{" "}
            {String(route.minutes).replace(".", ",")} dakika taksi süresi
          </div>
        )}

        {map && (
          <NetworkMap
  nodes={map.nodes}
  baseEdges={map.taxi_edges}
  hiEdges={pathEdges}
  hiNodes={route?.path ?? []}
  closed={map.closed_ids}
  hide={["terminal"]}
  showWeights
  color="#d12465"
/>
        )}

        {route && (
          <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
            <p className="small" style={{ color: route.all_agree ? "var(--green)" : "var(--red)" }}>
              {route.all_agree
                ? "Üç yöntem (Dijkstra Dizi, Dijkstra Min-Heap, Floyd–Warshall) aynı en kısa mesafeyi buldu."
                : "Uyarı: Yöntem sonuçları farklı!"}
            </p>
            <details>
              <summary>3 Yöntemi Karşılaştır</summary>
              <table>
                <thead>
                  <tr>
                    <th>Yöntem</th>
                    <th>Yaklaşım</th>
                    <th>Karmaşıklık</th>
                    <th className="num">Karşılaştırma</th>
                    <th className="num">Adım</th>
                    <th className="num">Süre (µs)</th>
                  </tr>
                </thead>
                <tbody>
                  {route.methods.map((m) => (
                    <tr key={m.name}>
                      <td>
                        <strong>{m.name}</strong>
                      </td>
                      <td>{m.approach}</td>
                      <td>{m.complexity}</td>
                      <td className="num">{m.compares.toLocaleString("tr-TR")}</td>
                      <td className="num">{m.steps.toLocaleString("tr-TR")}</td>
                      <td className="num">{m.time_us}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </div>
        )}
      </section>
    </Split>
  );
}