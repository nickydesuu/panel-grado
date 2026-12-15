-- Apartado Clases: horario semanal (JSON) y notas pequeñas.
ALTER TABLE "UserSettings" ADD COLUMN "timetable" TEXT;

CREATE TABLE "ClassNote" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "date" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClassNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ClassNote_userId_date_idx" ON "ClassNote"("userId", "date");
