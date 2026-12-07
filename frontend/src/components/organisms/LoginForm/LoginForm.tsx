import React, {useState} from "react";
import {Button} from "../../atoms/Button";
import { FormField } from "../../molecules/FormField";
import {useLogin} from "../../../hooks/authentication/useLogin";

interface LoginFormProps  {
  onLoginSuccess: () => void;
}

export const LoginForm = ({onLoginSuccess}:LoginFormProps) =>{
  const [username, setUsername]=useState("");
  const [password, setPassword]=useState("");

  const {login, isLoading, error} = useLogin(onLoginSuccess);

  const handleSubmit = (e: React.FormEvent) =>{
    e.preventDefault();
    login(username, password);
  };
  return (
    <form 
      onSubmit={handleSubmit} 
      className="flex flex-col gap-6 w-full p-8 bg-white border border-slate-200 rounded-2xl shadow-sm"
    >
      <div className="flex flex-col space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Iniciar sesión</h1>
        <p className="text-sm text-slate-500">Ingresa con tu usuario de la sucursal</p>
      </div>

      <div className="flex flex-col gap-4">
        <FormField
          label="Nombre de Usuario"
          placeholder="Ej: jefatura"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
        />
        
        <FormField
          label="Contraseña"
          type="password"
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </div>

     
      {error && (
        <div className="p-3 text-sm text-red-500 bg-red-50 rounded-md border border-red-200">
          {error}
        </div>
      )}

     
      <Button type="submit" className="w-full bg-slate-900 hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900" disabled={isLoading}>
        {isLoading ? "Validando…" : "Ingresar"}
      </Button>
    </form>
  );
}