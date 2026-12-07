import { Moon, Sun } from "lucide-react";
import { useTema } from "../../store/useTema";
import { cx } from "./index";

export const BotonTema = ({ className }: { className?: string }) => {
  const { tema, alternar } = useTema();
  return (
    <button onClick={alternar} title={tema === "oscuro" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
      className={cx("rounded-md p-1.5 transition cursor-pointer", className)}>
      {tema === "oscuro" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
};
