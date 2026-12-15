/**
 * Base de datos común (Supabase). La clave "anon" es PÚBLICA a propósito: va dentro de la app y la
 * seguridad la ponen las reglas RLS de supabase/schema.sql (cada usuario solo ve lo suyo).
 * PANEL_SUPABASE_URL / PANEL_SUPABASE_ANON_KEY permiten usar otro proyecto (pruebas).
 */
export const SUPABASE_URL = process.env.PANEL_SUPABASE_URL || "https://isujwvjkgtjmpjoikwic.supabase.co";
export const SUPABASE_ANON_KEY = process.env.PANEL_SUPABASE_ANON_KEY || "sb_publishable_VUzbHXTQUAx8iQP_Uomleg_TsygBYUs";

export const cloudConfigured = () => Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
