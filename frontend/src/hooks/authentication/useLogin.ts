import { useState } from "react";
import { authService } from "../../services/auth.service";
import { useAuthStore } from "../../store/useAuthStore"; // Importa el nuevo store

export const useLogin = (onSuccess: () => void) => {
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const setAuth = useAuthStore((state) => state.login); // Función del store

    const login = async (username: string, password: string) => {
        setIsLoading(true);
        setError(null);

        try {
            // authService.login ahora debe retornar { token, user: { username, rol, ... } }
            const data = await authService.login(username, password);
            
            // Guardamos en el store global
            setAuth(data.user); 
            localStorage.setItem('username', username);

            onSuccess();
        } catch (err: any) {
            console.error(err);
            setError("Credenciales incorrectas o error del servidor");
        } finally {
            setIsLoading(false);
        }
    };
    
    return { login, isLoading, error };
};