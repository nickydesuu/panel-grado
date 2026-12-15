-- Tipos de tarea propios de cada usuario ("Prácticas", "Exposición"…).
-- Las tareas los guardan en Task.type como "c:<id>".
CREATE TABLE "TaskType" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TaskType_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "TaskType_userId_name_key" ON "TaskType"("userId", "name");
