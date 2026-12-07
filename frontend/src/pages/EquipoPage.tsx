// Equipo de reposición: qué alertas recibe cada reponedor.
//  - Personal interno: su zona de trabajo (góndolas).
//  - Reponedor externo (mercaderista): las marcas que repone, estén donde estén.
import { useEffect, useMemo, useState } from "react";
import { Building2, CheckCircle2, MapPin, Pencil, Tag, Users } from "lucide-react";
import { MainTemplate } from "../components/templates/MainTemplate";
import { Boton, Card, Chip, Segmentado, Vacio, cx } from "../components/ui";
import { usePolling } from "../hooks/polling/usePolling";
import { equipoService, type MarcaItem, type MiembroEquipo } from "../services/equipo.service";
import { gondolaService, type GondolaMonitor } from "../services/gondola.service";

type Tipo = "INTERNO" | "EXTERNO";

const Opcion = ({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button type="button" onClick={onClick}
    className={cx("rounded-md px-2.5 py-1.5 text-left text-xs font-medium ring-1 ring-inset transition cursor-pointer",
      activo ? "bg-slate-900 text-white ring-slate-900 dark:bg-slate-100 dark:text-slate-900" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50")}>
    {children}
  </button>
);

const Editor = ({ m, gondolas, marcas, onListo, onCancelar }: {
  m: MiembroEquipo; gondolas: GondolaMonitor[]; marcas: MarcaItem[];
  onListo: (n: MiembroEquipo) => void; onCancelar: () => void;
}) => {
  const [tipo, setTipo] = useState<Tipo>(m.tipo);
  const [empresa, setEmpresa] = useState(m.empresa);
  const [gs, setGs] = useState<Set<number>>(new Set(m.gondolas.map((g) => g.id)));
  const [ms, setMs] = useState<Set<number>>(new Set(m.marcas.map((x) => x.id)));
  const [guardando, setGuardando] = useState(false);
  const alternar = (set: Set<number>, fn: (s: Set<number>) => void, id: number) => {
    const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); fn(n);
  };
  const guardar = async () => {
    setGuardando(true);
    try { onListo(await equipoService.guardar(m.id, { tipo, empresa, gondolas: [...gs], marcas: [...ms] })); }
    finally { setGuardando(false); }
  };
  return (
    <div className="space-y-4 border-t border-slate-100 p-5">
      <Segmentado<Tipo> valor={tipo} onChange={setTipo} opciones={[
        { valor: "INTERNO", texto: "Personal interno · por zona" },
        { valor: "EXTERNO", texto: "Reponedor externo · por marca" },
      ]} />
      {tipo === "INTERNO" ? (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Góndolas de su zona ({gs.size})</p>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4">
            {gondolas.map((g) => (
              <Opcion key={g.id} activo={gs.has(g.id)} onClick={() => alternar(gs, setGs, g.id)}>
                <span className="font-semibold">{g.codigo}</span> · {g.nombre.replace(/^Góndola /, "")}
              </Opcion>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <label className="block max-w-sm">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Empresa o proveedor</span>
            <input value={empresa} onChange={(e) => setEmpresa(e.target.value)} placeholder="Ej: proveedor o agencia de mercaderismo"
              className="w-full rounded-lg border-0 px-3 py-2 text-sm ring-1 ring-inset ring-slate-300" />
          </label>
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Marcas que repone ({ms.size})</p>
            {marcas.length === 0 ? (
              <p className="text-sm text-slate-500">El catálogo aún no tiene marcas. Se cargan al importar el archivo del ERP con la columna «marca».</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {marcas.map((x) => (
                  <Opcion key={x.id} activo={ms.has(x.id)} onClick={() => alternar(ms, setMs, x.id)}>
                    {x.nombre} <span className="opacity-60">· {x.productos} SKU</span>
                  </Opcion>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      <p className="text-xs text-slate-500">
        {tipo === "INTERNO"
          ? "Recibirá las alertas de estas góndolas. Sin góndolas asignadas, ve todas las alertas de la sala."
          : "Recibirá las alertas de los productos de estas marcas, en cualquier góndola. Sin marcas asignadas, ve todas."}
      </p>
      <div className="flex gap-2">
        <Boton disabled={guardando} onClick={() => void guardar()}><CheckCircle2 className="h-4 w-4" /> Guardar</Boton>
        <Boton variante="fantasma" onClick={onCancelar}>Cancelar</Boton>
      </div>
    </div>
  );
};

export const EquipoPage = () => {
  const [equipo, setEquipo] = useState<MiembroEquipo[] | null>(null);
  const [marcas, setMarcas] = useState<MarcaItem[]>([]);
  const [editando, setEditando] = useState<number | null>(null);
  const { datos: gondolas } = usePolling(() => gondolaService.getGondolas(), 60000);

  useEffect(() => {
    void equipoService.listar().then(setEquipo);
    void equipoService.marcas().then(setMarcas);
  }, []);

  const resumen = useMemo(() => ({
    internos: (equipo ?? []).filter((m) => m.tipo === "INTERNO").length,
    externos: (equipo ?? []).filter((m) => m.tipo === "EXTERNO").length,
  }), [equipo]);

  return (
    <MainTemplate
      title="Equipo de reposición"
      subtitle="Qué alertas recibe cada reponedor: el personal interno, las de su zona; los reponedores externos, las de sus marcas"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2 text-xs text-slate-600">
          <Chip className="bg-white ring-slate-200"><MapPin className="h-3 w-3" /> {resumen.internos} internos · por zona</Chip>
          <Chip className="bg-white ring-slate-200"><Tag className="h-3 w-3" /> {resumen.externos} externos · por marca</Chip>
          <span className="self-center text-slate-500">La jefatura y TI siempre ven todas las alertas. Los usuarios nuevos los crea Administración / TI.</span>
        </div>

        {equipo && equipo.length === 0 && (
          <Card><Vacio icon={Users} titulo="Aún no hay reponedores" texto="Administración / TI debe crear los usuarios con el rol de reposición." /></Card>
        )}

        {(equipo ?? []).map((m) => (
          <Card key={m.id}>
            <div className="flex flex-wrap items-start justify-between gap-3 p-5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-semibold text-slate-900">{m.nombre}</h3>
                  <Chip className={m.tipo === "EXTERNO" ? "bg-violet-50 text-violet-800 ring-violet-200" : "bg-sky-50 text-sky-800 ring-sky-200"}>
                    {m.tipo === "EXTERNO" ? "Externo · por marca" : "Interno · por zona"}
                  </Chip>
                </div>
                <p className="text-xs text-slate-500">
                  @{m.username}
                  {m.tipo === "EXTERNO" && m.empresa && <> · <Building2 className="inline h-3 w-3" /> {m.empresa}</>}
                  {" · "}{m.alertas_abiertas} alertas abiertas en su asignación
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {m.tipo === "INTERNO"
                    ? (m.gondolas.length ? m.gondolas.map((g) => (
                        <span key={g.id} className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700" title={g.nombre}>{g.codigo}</span>
                      )) : <span className="text-xs text-slate-400">Sin zona asignada: ve todas las alertas</span>)
                    : (m.marcas.length ? m.marcas.map((x) => (
                        <span key={x.id} className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">{x.nombre}</span>
                      )) : <span className="text-xs text-slate-400">Sin marcas asignadas: ve todas las alertas</span>)}
                </div>
              </div>
              {editando !== m.id && (
                <Boton variante="secundario" onClick={() => setEditando(m.id)}><Pencil className="h-4 w-4" /> Asignar</Boton>
              )}
            </div>
            {editando === m.id && (
              <Editor m={m} gondolas={gondolas ?? []} marcas={marcas}
                onCancelar={() => setEditando(null)}
                onListo={(n) => { setEquipo((e) => (e ?? []).map((x) => (x.id === n.id ? n : x))); setEditando(null); }} />
            )}
          </Card>
        ))}
      </div>
    </MainTemplate>
  );
};
