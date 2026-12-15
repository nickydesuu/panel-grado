-- Imágenes de cada usuario (foto de perfil y fondo) dentro de la base de datos,
-- para que se vean en todos los PC cuando se usa la nube.
CREATE TABLE "UserFile" (
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "data" BLOB NOT NULL,
    "updatedAt" DATETIME NOT NULL,

    PRIMARY KEY ("userId", "kind"),
    CONSTRAINT "UserFile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
