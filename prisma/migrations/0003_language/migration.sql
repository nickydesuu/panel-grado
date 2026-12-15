-- Idioma de la interfaz de cada usuario: es | ca | en
ALTER TABLE "UserSettings" ADD COLUMN "language" TEXT NOT NULL DEFAULT 'es';
