-- Notas de Moodle (informe de calificaciones del alumno), una fila por actividad.
CREATE TABLE "Grade" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "subjectId" TEXT,
    "courseId" INTEGER NOT NULL,
    "itemId" INTEGER NOT NULL,
    "module" TEXT NOT NULL,
    "instance" INTEGER NOT NULL,
    "cmid" INTEGER,
    "name" TEXT NOT NULL,
    "grade" TEXT,
    "raw" REAL,
    "max" REAL,
    "min" REAL,
    "outOf10" REAL,
    "passed" BOOLEAN,
    "submitted" BOOLEAN NOT NULL DEFAULT false,
    "submittedAt" DATETIME,
    "gradedAt" DATETIME,
    "feedback" TEXT,
    "url" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Grade_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Grade_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Grade_userId_itemId_key" ON "Grade"("userId", "itemId");

CREATE INDEX "Grade_userId_subjectId_idx" ON "Grade"("userId", "subjectId");

-- ¿Moodle deja ver las notas de esta asignatura? null = aún no se sabe
ALTER TABLE "Subject" ADD COLUMN "gradesVisible" BOOLEAN;

-- Notificaciones: las de Moodle (avisos de vencimiento, notas…) y las del panel (entregas nuevas, notas nuevas)
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "moodleId" INTEGER,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "url" TEXT,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Notification_userId_moodleId_key" ON "Notification"("userId", "moodleId");

CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");
