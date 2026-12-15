# Panel Grado (app de escritorio)

App de Windows para gestionar entregas, asignaturas, calendario y apuntes del grado, sincronizada con **Moodle** y su **calendario iCal**. Funciona en cualquier PC: al instalarla, un asistente pide tus datos.

> Es una copia independiente del panel original (`Documents\wWeb`). No comparten datos ni código en ejecución.

## Instalar

Ejecuta `dist\Panel-Grado-Setup-<versión>.exe`. Se instala para tu usuario (no pide permisos de administrador) y crea accesos directos en el Escritorio y en Inicio.

- La primera vez Windows puede avisar con **"Windows protegió su PC"** porque el instalador no está firmado: *Más información → Ejecutar de todas formas*.
- Tus datos se guardan en `%APPDATA%\Panel Grado` (base de datos `panel.db`, imágenes de fondo, registros en `logs\main.log`). **Desinstalar no los borra.**

## Primer arranque: asistente

1. **Tu cuenta** — nombre, curso, usuario y contraseña (solo para entrar al panel). Puede haber varias cuentas en el mismo PC; cada una con sus datos.
2. **Moodle** — dirección, usuario y contraseña, con *Probar y guardar*. La contraseña se guarda **cifrada con tu cuenta de Windows** (DPAPI).
3. **Calendario** — enlace de exportación `.ics` de Moodle (o Google Calendar).
4. **Asignaturas** — se traen de tus cursos de Moodle (eliges cuáles) o se crean a mano. Solo se importan tareas de las asignaturas visibles.
5. **Preferencias** — frecuencia de sincronización, desde qué fecha importar entregas, bóveda de Obsidian (opcional) y abrir con Windows.

Todo se puede cambiar después en **Ajustes**.

## Qué hace la app

- Ventana propia + icono en la **bandeja** (cerrar = esconder; sigue sincronizando). Menú: Abrir · Sincronizar ahora · Salir.
- **Sincronización** automática por usuario (cada 15 min … 1 día) y al arrancar. Marca como entregadas las tareas y cuestionarios que Moodle diga.
- **Notificaciones de Windows** con las entregas nuevas y las marcadas como entregadas.
- Diálogos nativos (Examinar…), abrir documentos (Word…) y enlaces en tu navegador.
- **Apuntes** con copia opcional en tu bóveda de Obsidian.
- Si la API de Moodle está desactivada en tu centro, usa el modo navegador con el **Edge** que ya trae Windows.

## Desarrollo

```powershell
npm install
npm run dev        # versión web en http://localhost:3100 (datos en ./dev-app.db y ./data)
npm run app:dev    # compila y abre la app de Electron sin instalar
npm run dist       # compila y genera el instalador en dist\
```

| Carpeta / archivo | Qué es |
|---|---|
| `electron/main.cjs` | Proceso principal: arranca el servidor dentro, ventana, bandeja, puente nativo (`globalThis.__panelHost`) |
| `lib/host.ts` | Tipos del puente con Electron (cifrado, diálogos, notificaciones…) |
| `lib/auth.ts` · `lib/settings.ts` · `lib/secret.ts` | Usuarios y sesiones · ajustes por usuario · cifrado de secretos |
| `lib/migrate.ts` · `prisma/migrations/` | La base de datos se crea/actualiza sola al arrancar |
| `lib/sync.ts` · `lib/moodle.ts` · `lib/ical.ts` | Sincronización por usuario |
| `app/setup` · `app/login` · `components/settings/` | Asistente, pantalla de entrada y Ajustes |
| `scripts/prepare-standalone.cjs` | Deja el servidor autónomo listo para meterlo en la app (y comprueba que no falte nada) |

### Cambiar la base de datos en una versión nueva

1. Edita `prisma/schema.prisma`.
2. Crea `prisma/migrations/0002_<nombre>/migration.sql` con el SQL del cambio (`npx prisma migrate diff …`, ver `scripts/build-migrations.cjs`).
3. `npm run dist`. Al abrir la app actualizada, la migración se aplica sola y los datos se conservan.

Sube `"version"` en `package.json` para que el instalador tenga otro número.
