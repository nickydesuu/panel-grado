; Panel Grado: preguntas extra del desinstalador (lo incluye electron-builder).
; Desde la app (Ajustes → Desinstalar) ya se pasa --delete-app-data o --keep-app-data.
; Desde Windows (Configuración → Aplicaciones) no llega ninguna: se pregunta aquí.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ${IfNot} ${Silent}
      ClearErrors
      ${GetParameters} $R0
      ${GetOptions} $R0 "--delete-app-data" $R1
      ${if} ${Errors}
        ClearErrors
        ${GetOptions} $R0 "--keep-app-data" $R1
        ${if} ${Errors}
          MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "¿Quieres borrar también tus datos de Panel Grado?$\r$\n$\r$\nSí = desinstalación completa: se borran cuentas, tareas, apuntes y ajustes de este PC (no se puede deshacer).$\r$\nNo = se conservan por si vuelves a instalarlo." IDNO keepData
            SetShellVarContext current
            RMDir /r "$APPDATA\Panel Grado"
          keepData:
        ${endIf}
      ${endIf}
    ${endIf}
  ${endIf}
!macroend
