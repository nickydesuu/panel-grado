-- Sincronización con la nube (Supabase): cuentas con correo, fecha de cambio en todas las tablas
-- que se sincronizan y registro de borrados (lo rellenan triggers, también en borrados en cascada).
ALTER TABLE "User" ADD COLUMN "email" TEXT;
ALTER TABLE "User" ADD COLUMN "cloudId" TEXT;
ALTER TABLE "User" ADD COLUMN "updatedAt" DATETIME NOT NULL DEFAULT 0;
ALTER TABLE "TaskType" ADD COLUMN "updatedAt" DATETIME NOT NULL DEFAULT 0;
ALTER TABLE "Notification" ADD COLUMN "updatedAt" DATETIME NOT NULL DEFAULT 0;
ALTER TABLE "ClassNote" ADD COLUMN "updatedAt" DATETIME NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "User_cloudId_key" ON "User"("cloudId");
CREATE TABLE "_sync_deleted" ("tbl" TEXT NOT NULL, "rowKey" TEXT NOT NULL, "userId" TEXT NOT NULL, "deletedAt" INTEGER NOT NULL, PRIMARY KEY ("tbl", "rowKey"));
CREATE TRIGGER "sync_del_Subject" AFTER DELETE ON "Subject" BEGIN INSERT OR REPLACE INTO "_sync_deleted" ("tbl", "rowKey", "userId", "deletedAt") VALUES ('Subject', OLD."id", OLD."userId", CAST(strftime('%s', 'now') AS INTEGER) * 1000); END;
CREATE TRIGGER "sync_del_TaskType" AFTER DELETE ON "TaskType" BEGIN INSERT OR REPLACE INTO "_sync_deleted" ("tbl", "rowKey", "userId", "deletedAt") VALUES ('TaskType', OLD."id", OLD."userId", CAST(strftime('%s', 'now') AS INTEGER) * 1000); END;
CREATE TRIGGER "sync_del_Task" AFTER DELETE ON "Task" BEGIN INSERT OR REPLACE INTO "_sync_deleted" ("tbl", "rowKey", "userId", "deletedAt") VALUES ('Task', OLD."id", OLD."userId", CAST(strftime('%s', 'now') AS INTEGER) * 1000); END;
CREATE TRIGGER "sync_del_Note" AFTER DELETE ON "Note" BEGIN INSERT OR REPLACE INTO "_sync_deleted" ("tbl", "rowKey", "userId", "deletedAt") VALUES ('Note', OLD."id", OLD."userId", CAST(strftime('%s', 'now') AS INTEGER) * 1000); END;
CREATE TRIGGER "sync_del_Grade" AFTER DELETE ON "Grade" BEGIN INSERT OR REPLACE INTO "_sync_deleted" ("tbl", "rowKey", "userId", "deletedAt") VALUES ('Grade', OLD."id", OLD."userId", CAST(strftime('%s', 'now') AS INTEGER) * 1000); END;
CREATE TRIGGER "sync_del_Notification" AFTER DELETE ON "Notification" BEGIN INSERT OR REPLACE INTO "_sync_deleted" ("tbl", "rowKey", "userId", "deletedAt") VALUES ('Notification', OLD."id", OLD."userId", CAST(strftime('%s', 'now') AS INTEGER) * 1000); END;
CREATE TRIGGER "sync_del_ClassNote" AFTER DELETE ON "ClassNote" BEGIN INSERT OR REPLACE INTO "_sync_deleted" ("tbl", "rowKey", "userId", "deletedAt") VALUES ('ClassNote', OLD."id", OLD."userId", CAST(strftime('%s', 'now') AS INTEGER) * 1000); END;
CREATE TRIGGER "sync_del_UserFile" AFTER DELETE ON "UserFile" BEGIN INSERT OR REPLACE INTO "_sync_deleted" ("tbl", "rowKey", "userId", "deletedAt") VALUES ('UserFile', OLD."userId" || ':' || OLD."kind", OLD."userId", CAST(strftime('%s', 'now') AS INTEGER) * 1000); END;
